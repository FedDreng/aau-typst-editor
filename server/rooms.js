/*
 * Live editing: every open project is a "room" holding its Yjs document.
 * Everyone editing it is connected to the room, which passes edits and
 * cursors between them. Rooms nobody uses for ten minutes leave memory.
 */

const fs = require('fs');
const path = require('path');
const Y = require('../vendor/libs.js').yjs;
const sync = require('../vendor/libs.js').yProtocolsSync;
const aw = require('../vendor/libs.js').yProtocolsAwareness;
const enc = require('../vendor/libs.js').lib0Encoding;
const dec = require('../vendor/libs.js').lib0Decoding;

const { BACKUPS_DIR } = require('./config.js');
const { logErr } = require('./util.js');
const { bkDirs, docFile, rooms, save, schedule, writeQueue } = require('./store.js');
const { record, recordReading } = require('./activity.js');

// derived data that is dropped whenever a project changes: the calendar feed and the survey
// definitions
const calCache = new Map(),
  svDefCache = new Map();

// reads a project's saved state without changing anything on disk (falls back to the newest backup
// that has it)
function readDocFile(id) {
  let buf = null,
    damaged = false;
  try {
    buf = fs.readFileSync(docFile(id));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (buf) {
    try {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(buf));
      return { doc, restored: false, damaged: false };
    } catch (e) {
      damaged = true;
      logErr('project ' + id + ' is damaged', e);
    }
  }
  for (const day of bkDirs().reverse()) {
    try {
      const doc = new Y.Doc();
      Y.applyUpdate(
        doc,
        new Uint8Array(fs.readFileSync(path.join(BACKUPS_DIR, day, 'docs', id + '.ystate'))),
      );
      return { doc, restored: day, damaged };
    } catch {}
  }
  return { doc: new Y.Doc(), restored: false, damaged };
}
function loadDoc(id) {
  const r = readDocFile(id);
  if (r.damaged) {
    try {
      fs.renameSync(docFile(id), docFile(id) + '.damaged-' + Date.now());
    } catch {}
  }
  if (r.restored)
    console.error(
      'Project ' +
        id +
        ': the saved file was missing or damaged, restored from the backup of ' +
        r.restored +
        '.',
    );
  return r;
}
// run fn on a project's content without keeping it in memory afterwards (used by search)
function withDoc(d, fn) {
  const r = rooms.get(d.id);
  if (r) {
    r.touch = Date.now();
    return fn(r.doc);
  }
  const x = readDocFile(d.id);
  try {
    return fn(x.doc);
  } finally {
    x.doc.destroy();
  }
}
function room(d) {
  let r = rooms.get(d.id);
  if (r) {
    r.touch = Date.now();
    return r;
  }
  const x = loadDoc(d.id),
    doc = x.doc;
  r = {
    doc,
    awareness: new aw.Awareness(doc),
    conns: new Map(),
    dirty: !!(x.restored || x.damaged),
    touch: Date.now(),
    metaAt: 0,
    frozen: false,
  };
  r.awareness.setLocalState(null);
  doc.on('update', (u, origin) => {
    r.dirty = true;
    r.unkept = true; // (not in an automatic version yet: versions.js)
    const now = (r.touch = Date.now());
    if (d.calToken) calCache.delete(d.calToken);
    if (d.svTokens) for (const k in d.svTokens) svDefCache.delete(d.id + '/' + k);
    if (now - r.metaAt > 15000) {
      r.metaAt = now;
      d.updated = now;
      if (origin && origin.email) {
        d.edits = d.edits || {};
        d.edits[origin.email] = now;
      }
      save();
    } else schedule();
    const e = enc.createEncoder();
    enc.writeVarUint(e, 0);
    sync.writeUpdate(e, u);
    const m = enc.toUint8Array(e);
    r.conns.forEach((_, c) => c !== origin && wsend(c, m));
  });
  r.awareness.on('update', ({ added, updated, removed }, origin) => {
    const ch = added.concat(updated, removed);
    if (origin && r.conns.has(origin)) {
      const s = r.conns.get(origin);
      added.forEach((i) => s.add(i));
      removed.forEach((i) => s.delete(i));
    }
    const e = enc.createEncoder();
    enc.writeVarUint(e, 1);
    enc.writeVarUint8Array(e, aw.encodeAwarenessUpdate(r.awareness, ch));
    const m = enc.toUint8Array(e);
    r.conns.forEach((_, c) => wsend(c, m));
  });
  doc.getMap('files').observeDeep((events, tr) => {
    const o = tr.origin;
    if (!o || !o.email) return;
    let n = 0;
    for (const ev of events)
      if (ev.target instanceof Y.Text && ev.delta)
        for (const op of ev.delta) if (typeof op.insert === 'string') n += op.insert.length;
    if (n) record(o.email, d.id, n);
  });
  rooms.set(d.id, r);
  return r;
}
// projects nobody has open for ten minutes leave memory (their file on disk is the source of truth)
setInterval(() => {
  const now = Date.now();
  for (const [id, r] of rooms) {
    if (r.conns.size || now - r.touch < 10 * 60000) continue;
    if (r.dirty || writeQueue.has(docFile(id))) {
      schedule();
      continue;
    }
    rooms.delete(id);
    try {
      r.awareness.destroy();
      r.doc.destroy();
    } catch {}
  }
}, 60000).unref();
const wsend = (ws, m) => {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 16e6) {
    try {
      ws.terminate();
    } catch {}
    return;
  }
  ws.send(m, () => {});
};
function notifyComments(d, t) {
  const r = rooms.get(d.id);
  if (!r) return;
  const e = enc.createEncoder();
  enc.writeVarUint(e, t || 4);
  const m = enc.toUint8Array(e);
  r.conns.forEach((_, c) => wsend(c, m));
}
// After a project got new codes: whoever is connected with one that no longer works is
// disconnected (4403 tells their page why, and not to try again), and the others' pages fetch the
// new codes.
function codesChanged(d, stillOk) {
  const r = rooms.get(d.id);
  if (!r) return;
  for (const c of r.conns.keys())
    if (!stillOk(c)) {
      c.dropped = true;
      try {
        c.close(4403, 'The link to this project was changed');
      } catch {}
    }
  notifyComments(d, 6);
}
function connect(ws, d, canEdit) {
  const r = room(d);
  ws.canEdit = canEdit;
  r.conns.set(ws, new Set());
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.on('error', () => {});
  let win = Date.now(),
    wn = 0,
    wb = 0;
  ws.on('message', (raw, isBinary) => {
    try {
      if (isBinary === false || ws.dropped) return;
      const now = Date.now();
      if (now - win > 10000) {
        win = now;
        wn = 0;
        wb = 0;
      }
      wn++;
      wb += raw.length;
      if (wn > 3000 || wb > 48e6) {
        ws.close(1008, 'Too many messages');
        return;
      }
      r.touch = now;
      const u8 = new Uint8Array(raw);
      const dd = dec.createDecoder(u8);
      const type = dec.readVarUint(dd);
      if (type === 0) {
        const pk = dec.createDecoder(u8);
        dec.readVarUint(pk);
        if ((!canEdit || r.frozen) && dec.readVarUint(pk) !== 0) return; // view-only: ignore writes
        const e = enc.createEncoder();
        enc.writeVarUint(e, 0);
        sync.readSyncMessage(dd, e, r.doc, ws);
        if (enc.length(e) > 1) wsend(ws, enc.toUint8Array(e));
      } else if (type === 1) aw.applyAwarenessUpdate(r.awareness, dec.readVarUint8Array(dd), ws);
      // "I am reading this" (page/js/editor/reading-time.js)
      else if (type === 7 && canEdit) recordReading(ws.email, d.id);
    } catch (e) {}
  });
  ws.on('close', () => {
    const ids = r.conns.get(ws);
    r.conns.delete(ws);
    aw.removeAwarenessStates(r.awareness, Array.from(ids || []), null);
    r.touch = Date.now();
  });
  let e = enc.createEncoder();
  enc.writeVarUint(e, 0);
  sync.writeSyncStep1(e, r.doc);
  wsend(ws, enc.toUint8Array(e));
  const st = r.awareness.getStates();
  if (st.size) {
    e = enc.createEncoder();
    enc.writeVarUint(e, 1);
    enc.writeVarUint8Array(e, aw.encodeAwarenessUpdate(r.awareness, Array.from(st.keys())));
    wsend(ws, enc.toUint8Array(e));
  }
}

module.exports = { calCache, codesChanged, connect, notifyComments, room, svDefCache, withDoc };
