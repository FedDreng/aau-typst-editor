/*
 * Automatic versions: while somebody writes, a copy of the project is kept
 * every ten minutes, in DATA_DIR/versions/<id>. They are apart from the git
 * history (git.js), so they never end up on GitHub.
 *
 * One version is one small compressed file, <time>-<hash>.json.gz, holding
 * the texts and the names of the pictures. The pictures themselves are hard
 * links to the uploaded files: they take no space until a picture is deleted
 * from the project, and then the link is what keeps it.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const zlib = require('zlib');

const { DATA_DIR, UPLOADS_DIR } = require('./config.js');
const { logErr } = require('./util.js');
const { db, docFile, rooms, writeAtomic } = require('./store.js');
const { room } = require('./rooms.js');
const { safeJoin } = require('./projects.js');
const { putBack } = require('./git.js');

const HOUR = 36e5,
  DAY = 24 * HOUR;
const GAP = 10 * 6e4, // at most one version in this time
  KEEP = 60 * DAY,
  TEXT_MAX = 10e6, // bigger projects get no automatic versions: the server has little memory
  SPACE_TEXT = 60e6, // the most room one project's versions may take
  SPACE_PICS = 200e6; // and its deleted pictures
const NAME = /^(\d{13})-([0-9a-f]{16})\.json\.gz$/;
const gzip = promisify(zlib.gzip),
  gunzip = promisify(zlib.gunzip);

const versionsDir = (id) => path.join(DATA_DIR, 'versions', id);
const picsDir = (id) => path.join(versionsDir(id), 'pictures');
const infoFile = (id) => path.join(versionsDir(id), 'info.json');

/* the versions of a project, oldest first: [{ t: time, h: hash, f: file name }] */
function listVersions(id) {
  let names = [];
  try {
    names = fs.readdirSync(versionsDir(id));
  } catch {}
  return names
    .map((f) => NAME.exec(f))
    .filter(Boolean)
    .map((m) => ({ t: +m[1], h: m[2], f: m[0] }))
    .sort((a, b) => a.t - b.t);
}
/* who wrote since the version before, and why it was made: { <time>: { by: [emails], why } } */
function readInfo(id) {
  try {
    return JSON.parse(fs.readFileSync(infoFile(id), 'utf8')) || {};
  } catch {
    return {};
  }
}
// names one state of an uploaded file (uploads are replaced, never written into, so a changed
// picture is another file on the disk)
function picKey(file) {
  try {
    const s = fs.statSync(file);
    return s.isFile() ? [s.ino, Math.floor(s.mtimeMs), s.size].join('-') : null;
  } catch {
    return null;
  }
}
function keepPicture(id, file) {
  const key = picKey(file);
  if (!key) return null;
  try {
    fs.linkSync(file, path.join(picsDir(id), key));
  } catch (e) {
    // (a disk without hard links: the texts are still kept)
    if (e.code !== 'EEXIST') return null;
  }
  return key;
}

/* Keeps the project as it is now, unless the newest version is the same. The content is read
   before the first await, so the caller can change the project right after calling this. */
async function keepVersion(d, why) {
  if (d.ws) return false;
  const { doc } = room(d),
    files = {},
    pics = {};
  let size = 0;
  const texts = doc.getMap('files');
  for (const n of [...texts.keys()].sort()) {
    size += texts.get(n).length;
    if (size > TEXT_MAX) return false;
    files[n] = String(texts.get(n));
  }
  if (!size) return false;
  fs.mkdirSync(picsDir(d.id), { recursive: true, mode: 0o700 });
  for (const n of [...doc.getMap('assets').keys()].sort()) {
    const f = safeJoin(path.join(UPLOADS_DIR, d.id), n);
    pics[n] = (f && keepPicture(d.id, f)) || '';
  }
  const text = JSON.stringify({ files, pics }),
    hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16),
    before = listVersions(d.id).pop();
  if (before && before.h === hash) return false;
  const t = Math.max(Date.now(), before ? before.t + 1 : 0),
    by = before ? Object.keys(d.edits || {}).filter((e) => d.edits[e] > before.t) : [];
  await writeAtomic(path.join(versionsDir(d.id), `${t}-${hash}.json.gz`), await gzip(text));
  const info = readInfo(d.id);
  info[t] = { by, why };
  thin(d.id, info);
  await writeAtomic(infoFile(d.id), JSON.stringify(info));
  return true;
}

/* Which versions to drop: all are kept for a day, then one an hour for a week, then one a day. */
function tooMany(list, now) {
  const drop = [],
    seen = new Set();
  // (newest first, so the last one of each hour or day stays)
  for (const v of [...list].reverse().slice(1)) {
    const age = now - v.t;
    if (age < DAY) continue;
    const step = age < 7 * DAY ? HOUR : DAY,
      slot = step + ':' + Math.floor(v.t / step);
    if (age > KEEP || seen.has(slot)) drop.push(v);
    seen.add(slot);
  }
  return drop;
}
function thin(id, info) {
  const dir = versionsDir(id),
    list = listVersions(id),
    drop = new Set(tooMany(list, Date.now()));
  let left = SPACE_TEXT;
  for (const v of [...list].reverse()) {
    if (drop.has(v)) continue;
    left -= fs.statSync(path.join(dir, v.f)).size;
    if (left < 0 && v !== list[list.length - 1]) drop.add(v);
  }
  for (const v of drop) fs.rmSync(path.join(dir, v.f), { force: true });
  const still = new Set(list.filter((v) => !drop.has(v)).map((v) => String(v.t)));
  for (const t of Object.keys(info)) if (!still.has(t)) delete info[t];
  // A picture whose only link is ours is no longer in the project, and its ctime says since when.
  // Versions that show it are older than that, so they are gone when it is.
  const gone = fs
    .readdirSync(picsDir(id))
    .map((n) => ({ f: path.join(picsDir(id), n), s: fs.statSync(path.join(picsDir(id), n)) }))
    .filter((x) => x.s.nlink === 1)
    .sort((a, b) => b.s.ctimeMs - a.s.ctimeMs);
  let picRoom = SPACE_PICS;
  for (const x of gone) {
    picRoom -= x.s.size;
    if (picRoom < 0 || Date.now() - x.s.ctimeMs > KEEP) fs.rmSync(x.f, { force: true });
  }
}

async function readVersion(id, t) {
  const v = listVersions(id).find((x) => x.t === +t);
  if (!v) throw new Error('This version is no longer kept');
  const buf = await fs.promises.readFile(path.join(versionsDir(id), v.f));
  return JSON.parse(await gunzip(buf, { maxOutputLength: 8 * TEXT_MAX }));
}

/* Puts a version back (or one file of it). What was there is kept first, so this can be undone.
   Answers with the pictures that could not be brought back. */
async function restoreVersion(d, t, only) {
  const v = await readVersion(d.id, t),
    missing = [];
  await keepVersion(d, 'restore');
  putBack(
    d,
    { files: Object.keys(v.files), assets: Object.keys(v.pics) },
    v.files,
    (n, to) => {
      const key = v.pics[n],
        now = picKey(to),
        from = path.join(picsDir(d.id), String(key || '-'));
      if (now && now === key) return { same: true, size: fs.statSync(to).size };
      if (!key || !fs.existsSync(from)) {
        missing.push(n);
        return null;
      }
      fs.rmSync(to, { force: true });
      fs.linkSync(from, to);
      return { size: fs.statSync(to).size };
    },
    only,
  );
  return missing;
}

/* Called when somebody opens a project, before they can change anything: keeps what is there, if
   it changed after the newest version (the server was restarted, or there is no version yet). */
function keepOnOpen(d) {
  if (d.ws) return;
  try {
    const r = rooms.get(d.id);
    if (r && r.conns.size) return;
    const newest = listVersions(d.id).pop();
    if (newest && !(r && r.unkept) && newest.t >= fs.statSync(docFile(d.id)).mtimeMs) return;
    keepVersion(d).catch((e) => logErr('keeping a version of ' + d.id, e));
  } catch (e) {
    logErr('keeping a version of ' + d.id, e);
  }
}

// every minute: the open projects that changed and whose newest version is ten minutes old, one
// after the other. When everybody left, the last changes are kept without waiting.
let busy = false;
async function sweep() {
  if (busy) return;
  busy = true;
  try {
    for (const [id, r] of [...rooms]) {
      const d = db.docs[id];
      if (!d || d.ws || !r.unkept) continue;
      const newest = r.conns.size ? listVersions(id).pop() : null;
      if (newest && Date.now() - newest.t < GAP) continue;
      r.unkept = false;
      try {
        await keepVersion(d);
      } catch (e) {
        r.unkept = true;
        logErr('keeping a version of ' + id, e);
      }
    }
  } finally {
    busy = false;
  }
}
setInterval(sweep, 60000).unref();

module.exports = {
  keepOnOpen,
  keepVersion,
  listVersions,
  readInfo,
  readVersion,
  restoreVersion,
  sweep,
  tooMany,
  versionsDir,
};
