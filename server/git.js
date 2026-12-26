/*
 * Version history: every project has a real git repository (isomorphic-git)
 * in DATA_DIR/repos/<id>. Saving a version, reading one, and restoring it.
 */

const fs = require('fs');
const path = require('path');
const Y = require('../vendor/libs.js').yjs;
const git = require('../vendor/libs.js').isomorphicGit;

const { DATA_DIR, UPLOADS_DIR } = require('./config.js');
const { room } = require('./rooms.js');
const { ASSET_RE, RESTORE_MAX, safeJoin, safeRel, TEXT_RE, walk } = require('./projects.js');

// ---- git (real repositories via isomorphic-git, one per project, stored in DATA_DIR/repos/<id>)
const repoDir = (id) => path.join(DATA_DIR, 'repos', id),
  MANIFEST = '.aau-manifest.json',
  OID = /^[0-9a-f]{40}$/,
  queue = new Map();
const locked = (id, fn) => {
  const p = (queue.get(id) || Promise.resolve()).then(fn),
    t = p.catch(() => {});
  queue.set(id, t);
  t.then(() => {
    if (queue.get(id) === t) queue.delete(id);
  });
  return p;
};
async function snapshot(d, me, message) {
  const dir = repoDir(d.id);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  await git.init({ fs, dir, defaultBranch: 'main' });
  // clear the project's own files, but leave anything else in the repository alone (README,
  // LICENSE, .gitignore, ...)
  for (const f of walk(dir))
    if (TEXT_RE.test(f) || ASSET_RE.test(f) || f === MANIFEST)
      fs.rmSync(path.join(dir, f), { force: true });
  const r = room(d);
  // file names come from the shared document, so every one is checked before it is allowed to touch
  // the disk
  r.doc.getMap('files').forEach((t, n) => {
    const f = safeJoin(dir, n);
    if (!f) return;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, String(t && t.toString ? t.toString() : ''));
  });
  r.doc.getMap('assets').forEach((_, n) => {
    const src = safeJoin(path.join(UPLOADS_DIR, d.id), n),
      f = safeJoin(dir, n);
    if (src && f && fs.existsSync(src)) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.copyFileSync(src, f);
    }
  });
  for (const [f, , w] of await git.statusMatrix({ fs, dir })) {
    if (w === 0) await git.remove({ fs, dir, filepath: f });
    else await git.add({ fs, dir, filepath: f });
  }
  const changed = (await git.statusMatrix({ fs, dir })).some(
    ([, h, w, st]) => !(h === 1 && w === 1 && st === 1),
  );
  if (!changed) throw new Error('Nothing to commit: no changes since the last commit');
  return git.commit({ fs, dir, message, author: { name: me.name, email: me.email } });
}
async function readCommit(dir, oid) {
  if (!OID.test(String(oid))) throw new Error('Bad commit id');
  const all = (await git.listFiles({ fs, dir, ref: oid })).filter(
    (f) => f !== MANIFEST && safeRel(f),
  );
  if (all.length > 600)
    throw new Error('This repository has too many files for the editor (more than 600)');
  const rd = async (f) => Buffer.from((await git.readBlob({ fs, dir, oid, filepath: f })).blob);
  return {
    man: { files: all.filter((f) => TEXT_RE.test(f)), assets: all.filter((f) => ASSET_RE.test(f)) },
    rd,
  };
}
// changes only the part of a text that differs, so cursors and comments elsewhere stay in place
function setText(t, to) {
  const was = t.toString(),
    max = Math.min(was.length, to.length);
  if (was === to) return;
  let a = 0,
    b = 0;
  while (a < max && was[a] === to[a]) a++;
  while (b < max - a && was[was.length - 1 - b] === to[to.length - 1 - b]) b++;
  // (never between the two halves of an emoji)
  if (a && /[\uD800-\uDBFF]/.test(was[a - 1])) a--;
  if (b && /[\uDC00-\uDFFF]/.test(was[was.length - b])) b--;
  if (was.length - a - b) t.delete(a, was.length - a - b);
  if (to.length - a - b) t.insert(a, to.slice(a, to.length - b));
}
/* Makes the project (or only the file `only`) what it was. `man` names the files and pictures it
   had, `texts` has the files, and `place(name, path)` puts a picture on the disk: it answers with
   { size, same: it was there already }, or null if it does not have it. */
function putBack(d, man, texts, place, only) {
  const r = room(d),
    files = r.doc.getMap('files'),
    assets = r.doc.getMap('assets'),
    has = new Set([...man.files, ...man.assets]),
    wanted = (n) => !only || n === only;
  const ud = path.join(UPLOADS_DIR, d.id),
    uf = (n) => safeJoin(ud, n);
  const gone = (only ? [only] : [...files.keys(), ...assets.keys()]).filter((n) => !has.has(n));
  fs.mkdirSync(ud, { recursive: true, mode: 0o700 });
  r.doc.transact(() => {
    for (const n of man.files.filter(wanted)) {
      if (assets.has(n)) {
        assets.delete(n);
        const p = uf(n);
        if (p) fs.rmSync(p, { force: true });
      }
      const t = files.get(n);
      if (t) setText(t, texts[n]);
      else files.set(n, new Y.Text(texts[n]));
    }
    for (const n of man.assets.filter(wanted)) {
      const p = uf(n);
      if (!p) continue;
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const got = place(n, p);
      if (!got) continue;
      if (files.has(n) && n !== 'main.typ') files.delete(n);
      if (!got.same || !assets.has(n)) assets.set(n, { size: got.size, v: Date.now() });
    }
    for (const n of gone) {
      if (files.has(n) && n !== 'main.typ') files.delete(n);
      if (assets.has(n)) {
        assets.delete(n);
        const p = uf(n);
        if (p) fs.rmSync(p, { force: true });
      }
    }
  });
}
async function restore(d, oid, only) {
  const { man, rd } = await readCommit(repoDir(d.id), oid),
    texts = {},
    blobs = {};
  let total = 0;
  const tooBig = () =>
    new Error(
      'This version is too large to restore here (more than ' + RESTORE_MAX / 1e6 + ' MB of files)',
    );
  for (const n of man.files) {
    if (only && n !== only) continue;
    texts[n] = (await rd(n)).toString();
    total += texts[n].length;
    if (total > RESTORE_MAX) throw tooBig();
  }
  for (const n of man.assets) {
    if (only && n !== only) continue;
    blobs[n] = await rd(n);
    total += blobs[n].length;
    if (total > RESTORE_MAX) throw tooBig();
  }
  putBack(
    d,
    man,
    texts,
    (n, to) => {
      // (a new file, never written into the old one: automatic versions may still link to that)
      fs.rmSync(to, { force: true });
      fs.writeFileSync(to, blobs[n]);
      return { size: blobs[n].length };
    },
    only,
  );
}

module.exports = { locked, putBack, readCommit, repoDir, restore, setText, snapshot };
