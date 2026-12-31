/*
 * Saving data: data.json (accounts, teams, projects, sessions) lives in
 * memory as `db` and is written to disk shortly after it changes (save /
 * flush). Open projects (`rooms`) are written to docs/<id>.ystate.
 * Also reads data.json at start, falling back to the newest backup if it is
 * damaged, and upgrades data from older versions.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Y = require('../vendor/libs.js').yjs;

const { BACKUPS_DIR, DATA_FILE, DOCS_DIR } = require('./config.js');
const { logErr } = require('./util.js');

let db = { users: {}, sessions: {}, teams: {}, docs: {}, folders: {}, invites: [], trash: {} };
const docFile = (id) => path.join(DOCS_DIR, id + '.ystate');
const bkDirs = () => {
  try {
    return fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => /^\d{4}-\d\d-\d\d$/.test(f))
      .sort();
  } catch {
    return [];
  }
};
const bkLegacy = () => {
  try {
    return fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => /^data-\d{4}-\d\d-\d\d\.json$/.test(f))
      .sort();
  } catch {
    return [];
  }
};
const bkList = () => bkDirs().concat(bkLegacy());
// atomic, serialised file writes (write a temp file, fsync it, rename it over the target)
const writeQueue = new Map();
function writeAtomic(file, data, mode = 0o600) {
  const prev = writeQueue.get(file) || Promise.resolve();
  const p = prev
    .catch(() => {})
    .then(async () => {
      const tmp = file + '.' + process.pid + '.tmp',
        fh = await fs.promises.open(tmp, 'w', mode);
      try {
        await fh.writeFile(data);
        await fh.sync();
      } finally {
        await fh.close();
      }
      await fs.promises.rename(tmp, file);
    });
  writeQueue.set(file, p);
  p.catch(() => {}).finally(() => {
    if (writeQueue.get(file) === p) writeQueue.delete(file);
  });
  return p;
}
function readDb() {
  if (!fs.existsSync(DATA_FILE)) return;
  try {
    Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
    return;
  } catch (e) {
    const bad = DATA_FILE + '.corrupt-' + Date.now();
    const cands = bkDirs()
      .reverse()
      .map((d) => ({
        name: d,
        file: path.join(BACKUPS_DIR, d, 'data.json'),
        docs: path.join(BACKUPS_DIR, d, 'docs'),
      }))
      .concat(
        bkLegacy()
          .reverse()
          .map((f) => ({ name: f, file: path.join(BACKUPS_DIR, f) })),
      );
    let from = null;
    for (const c of cands) {
      try {
        Object.assign(db, JSON.parse(fs.readFileSync(c.file, 'utf8')));
        from = c.name;
        if (c.docs)
          try {
            for (const f of fs.readdirSync(c.docs))
              if (!fs.existsSync(path.join(DOCS_DIR, f)))
                fs.copyFileSync(path.join(c.docs, f), path.join(DOCS_DIR, f));
          } catch {}
        break;
      } catch {}
    }
    if (!from) {
      console.error(
        'data.json could not be read (' +
          e.message +
          ') and there is no backup to restore from. The file was left exactly as it ' +
          'is. Stopping so nothing gets overwritten. Fix or restore data.json, then ' +
          'start again.',
      );
      process.exit(1);
    }
    try {
      fs.renameSync(DATA_FILE, bad);
    } catch {}
    console.error(
      'data.json was damaged. Restored from backups/' +
        from +
        ' (the damaged file was kept as ' +
        bad +
        ').',
    );
  }
}
readDb();
// older versions kept every project's content inside data.json: move it to docs/<id>.ystate
{
  let moved = 0;
  for (const d of Object.values(db.docs))
    if (typeof d.state === 'string') {
      if (!moved && fs.existsSync(DATA_FILE))
        try {
          fs.copyFileSync(DATA_FILE, DATA_FILE + '.before-split-' + Date.now());
        } catch {}
      if (!fs.existsSync(docFile(d.id)))
        fs.writeFileSync(docFile(d.id), Buffer.from(d.state, 'base64'), { mode: 0o600 });
      delete d.state;
      moved++;
    }
  if (moved) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(db), { mode: 0o600 });
    console.log(
      'Moved ' +
        moved +
        ' project(s) into the docs/ folder (a copy of the old data.json was kept as data.json.before-split-*).',
    );
  }
  // sessions used to be stored as the raw token: keep only a hash of it, with an expiry
  let ses = 0;
  for (const [k, v] of Object.entries(db.sessions)) {
    if (typeof v === 'string') {
      delete db.sessions[k];
      db.sessions[crypto.createHash('sha256').update(k).digest('hex')] = {
        e: v,
        c: Date.now(),
        l: Date.now(),
      };
      ses++;
    }
  }
  if (ses) console.log('Upgraded ' + ses + ' login session(s) to hashed tokens.');
}
// plain dictionaries without a prototype: a key such as "__proto__" or "constructor" can never
// reach anything built in
for (const k of ['users', 'sessions', 'teams', 'docs', 'folders', 'trash'])
  db[k] = Object.assign(Object.create(null), db[k]);
if (!Array.isArray(db.invites)) db.invites = [];
if (!db.act || typeof db.act !== 'object' || Array.isArray(db.act)) db.act = {};
// each project's length per day (characters, words), for the Stats tab: project id → day → [c, w]
if (!db.sizes || typeof db.sizes !== 'object' || Array.isArray(db.sizes)) db.sizes = {};
// the language of a project and the packages it uses, found by reading its files (done when the
// project is saved)
const DA_WORDS = new Set(
    (
      'og det at en til af for på med som er der ikke har den de jeg vi om fra ' +
      'et var kan til denne også eller været skal blev'
    ).split(' '),
  ),
  EN_WORDS = new Set(
    'the and of to is in that it for with as are this be on was by from or an which have has not can will were'.split(
      ' ',
    ),
  );
function analyse(d, doc) {
  try {
    const pk = new Set();
    let lang = null,
      sample = '';
    doc.getMap('files').forEach((t, name) => {
      if (!(t instanceof Y.Text) || !/\.typ$/i.test(name)) return;
      const x = t.toString();
      for (const m of x.matchAll(/@preview\/([a-z0-9][a-z0-9_-]{0,60})/g)) {
        if (pk.size < 60) pk.add(m[1]);
      }
      if (!lang) {
        const m = /#set\s+text\s*\([^)]*?\blang\s*:\s*"([a-z]{2,3})(?:-[A-Za-z]+)?"/.exec(x);
        if (m) lang = m[1];
      }
      if (sample.length < 40000) sample += ' ' + x.slice(0, 20000);
    });
    if (!lang) {
      let da = 0,
        en = 0;
      for (const w of sample.toLowerCase().match(/[a-zæøå]+/g) || []) {
        if (DA_WORDS.has(w)) da++;
        if (EN_WORDS.has(w)) en++;
      }
      if (da + en >= 20) lang = da > en * 1.15 ? 'da' : en > da * 1.15 ? 'en' : null;
    }
    const list = [...pk].sort();
    if (d.lang !== (lang || undefined) || (d.pk || []).join() !== list.join()) {
      if (lang) d.lang = lang;
      else delete d.lang;
      d.pk = list;
      metaDirty = true;
    }
  } catch (e) {
    logErr('reading project languages and packages', e);
  }
}
const rooms = new Map();
let timer,
  maxTimer = null,
  metaDirty = false;
const DOC_LIMIT = 64e6;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
  if (!maxTimer) maxTimer = setTimeout(flush, 5000);
};
const save = () => {
  metaDirty = true;
  schedule();
};
// Writes everything that changed. If it is already doing that, the promise is for the next round,
// so whoever waits for it always has their own changes on the disk.
let flushing = null,
  flushNext = null;
function flush() {
  if (flushing) {
    flushNext ||= flushing.then(() => {
      flushNext = null;
      return flush();
    });
    return flushNext;
  }
  clearTimeout(timer);
  clearTimeout(maxTimer);
  maxTimer = null;
  flushing = writeChanges().finally(() => (flushing = null));
  return flushing;
}
async function writeChanges() {
  const data = metaDirty && writeData();
  // One project at a time: with many people writing in many projects, preparing them all at once
  // would hold everybody up for a moment, and take memory for all of them together.
  for (const [id, r] of [...rooms])
    if (r.dirty && db.docs[id] && rooms.get(id) === r) await writeProject(id, r);
  await data;
  if (metaDirty) await writeData(); // (writeProject can find a new language or package)
}
async function writeData() {
  metaDirty = false;
  try {
    await writeAtomic(DATA_FILE, JSON.stringify(db));
  } catch (e) {
    metaDirty = true;
    logErr('saving data.json', e);
    setTimeout(save, 3000);
  }
}
async function writeProject(id, r) {
  r.dirty = false;
  try {
    const buf = Buffer.from(Y.encodeStateAsUpdate(r.doc));
    if (Date.now() - (r.anAt || 0) > 6e4) {
      r.anAt = Date.now();
      analyse(db.docs[id], r.doc);
    }
    if (buf.length > DOC_LIMIT && !r.frozen) {
      r.frozen = true;
      logErr(
        'project ' + id,
        'content is over ' + DOC_LIMIT / 1e6 + ' MB, so further edits to it are refused',
      );
    }
    await writeAtomic(docFile(id), buf);
  } catch (e) {
    r.dirty = true;
    logErr('saving project ' + id, e);
    setTimeout(schedule, 3000);
  }
}

module.exports = {
  bkDirs,
  bkLegacy,
  bkList,
  db,
  docFile,
  flush,
  rooms,
  save,
  schedule,
  writeAtomic,
  writeQueue,
};
