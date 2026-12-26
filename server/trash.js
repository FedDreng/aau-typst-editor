/*
 * The trash: a deleted project leaves `db.docs` for `db.trash`, so nothing
 * else on the server sees it, but its files stay. It can be put back for 30
 * days, with the same codes. After that everything of it is deleted.
 */

const fs = require('fs');
const path = require('path');
const Y = require('../vendor/libs.js').yjs;

const { THUMBS_DIR, UPLOADS_DIR } = require('./config.js');
const { logErr } = require('./util.js');
const { db, docFile, rooms, save, writeAtomic, writeQueue } = require('./store.js');
const { calCache } = require('./rooms.js');
const { idxAdd } = require('./projects.js');
const { actCache } = require('./updates.js');
const { svForget } = require('./surveys.js');
const { calIdx } = require('./calendar.js');
const { repoDir } = require('./git.js');
const { versionsDir } = require('./versions.js');

const TRASH_DAYS = 30;

// sends everybody out of the project (4404 tells their page why, and not to try again)
function closeRoom(id) {
  const r = rooms.get(id);
  if (!r) return;
  rooms.delete(id);
  for (const c of r.conns.keys()) {
    c.dropped = true;
    try {
      c.close(4404, 'This project was deleted');
    } catch {}
  }
  try {
    r.awareness.destroy();
    r.doc.destroy();
  } catch {}
}
async function trashDoc(d, email) {
  // The last seconds of writing may not be on the disk yet, and flush() skips projects that are
  // not in db.docs. If this fails, nothing was deleted.
  for (;;) {
    await writeQueue.get(docFile(d.id));
    const r = rooms.get(d.id);
    if (!r || !r.dirty) break;
    r.dirty = false;
    try {
      await writeAtomic(docFile(d.id), Buffer.from(Y.encodeStateAsUpdate(r.doc)));
    } catch (e) {
      r.dirty = true;
      throw e;
    }
  }
  if (!db.docs[d.id]) return; // (somebody else deleted it in the meantime)
  delete db.docs[d.id];
  d.gone = { at: Date.now(), by: email };
  db.trash[d.id] = d;
  closeRoom(d.id);
  actCache.clear();
  save();
}
function untrashDoc(d) {
  delete db.trash[d.id];
  delete d.gone;
  if (d.team && !db.teams[d.team]) delete d.team;
  const f = db.folders[d.folder];
  if (!f || (f.team || null) !== (d.team || null)) delete d.folder;
  db.docs[d.id] = d;
  idxAdd(d);
  actCache.clear();
  save();
}
// deletes a project for good: its files, pictures, survey answers, git copy, versions, thumbnail
function removeDoc(d) {
  if (d.calToken) {
    calIdx.delete(d.calToken);
    calCache.delete(d.calToken);
  }
  svForget(d);
  delete db.docs[d.id];
  delete db.trash[d.id];
  delete db.sizes[d.id];
  closeRoom(d.id);
  for (const x of [path.join(UPLOADS_DIR, d.id), repoDir(d.id), versionsDir(d.id)])
    fs.rm(x, { recursive: true, force: true }, () => {});
  for (const x of [path.join(THUMBS_DIR, d.id + '.png'), docFile(d.id)])
    fs.rm(x, { force: true }, () => {});
  save();
}
const daysLeft = (d) => Math.ceil((d.gone.at + TRASH_DAYS * 864e5 - Date.now()) / 864e5);
function emptyOld() {
  for (const d of Object.values(db.trash)) {
    if (daysLeft(d) > 0) continue;
    try {
      removeDoc(d);
    } catch (e) {
      logErr('emptying the trash', e);
    }
  }
}
setTimeout(emptyOld, 60000).unref();
setInterval(emptyOld, 6 * 36e5).unref();

module.exports = { daysLeft, emptyOld, removeDoc, trashDoc, untrashDoc };
