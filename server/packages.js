/*
 * Typst packages that are not bundled in pkg/: downloaded once from the
 * official registry when a signed-in person needs one, then kept.
 */

const fs = require('fs');
const path = require('path');

const { DATA_DIR } = require('./config.js');
const { clientIp, limited, logErr } = require('./util.js');
const { writeAtomic } = require('./store.js');
const { sendStaticFile } = require('./static.js');
const { bearer, userOf } = require('./accounts.js');

// ---- Typst packages that are not bundled in pkg/: signed-in users trigger one download from the
// official registry, then everybody gets the kept copy
const PKG_REGISTRY = String(
  process.env.PACKAGE_REGISTRY_URL || 'https://packages.typst.org/preview',
).replace(/\/+$/, '');
const PKGCACHE = path.join(DATA_DIR, 'pkgcache'),
  PKG_MAX_FILE = 60e6,
  PKG_MAX_TOTAL = 500e6;
const PKG_RE = /^(?=.{1,64}-\d)[a-z0-9]+(?:[-_][a-z0-9]+)*-\d{1,5}\.\d{1,5}\.\d{1,5}\.tar\.gz$/;
const pkgBusy = new Map(),
  pkgGone = new Map();
try {
  fs.mkdirSync(PKGCACHE, { recursive: true, mode: 0o700 });
} catch {}
async function pkgDownload(name) {
  const r = await fetch(PKG_REGISTRY + '/' + name, {
    signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'aau-typst-editor' },
  });
  if (r.status === 404 || r.status === 403 || r.status === 410) {
    const e = new Error('no such package');
    e.gone = true;
    throw e;
  }
  if (!r.ok) throw new Error('the registry answered ' + r.status);
  if (+r.headers.get('content-length') > PKG_MAX_FILE) throw new Error('package too large');
  const chunks = [];
  let n = 0;
  for await (const c of r.body) {
    n += c.length;
    if (n > PKG_MAX_FILE) throw new Error('package too large');
    chunks.push(c);
  }
  const buf = Buffer.concat(chunks);
  if (buf.length < 20 || buf[0] !== 0x1f || buf[1] !== 0x8b) throw new Error('not a package file');
  // keep the folder below its limit: the files written longest ago go first
  let files = [];
  try {
    files = fs
      .readdirSync(PKGCACHE)
      .map((f) => {
        try {
          const st = fs.statSync(path.join(PKGCACHE, f));
          return { f, size: st.size, t: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {}
  let total = files.reduce((a, x) => a + x.size, 0) + buf.length;
  files.sort((a, b) => a.t - b.t);
  while (total > PKG_MAX_TOTAL && files.length) {
    const x = files.shift();
    try {
      fs.rmSync(path.join(PKGCACHE, x.f), { force: true });
    } catch {}
    total -= x.size;
  }
  await writeAtomic(path.join(PKGCACHE, name), buf, 0o644);
}
async function servePkg(req, res, name) {
  const nf = (code, msg) => {
    res.writeHead(code, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(msg);
  };
  if (name.length > 110 || !PKG_RE.test(name)) return nf(404, 'Not found');
  const cached = path.join(PKGCACHE, name);
  if (fs.existsSync(cached)) return sendStaticFile(req, res, cached, 'public, max-age=86400');
  if (!userOf(bearer(req))) return nf(401, 'Sign in first');
  if (limited('pkg:' + clientIp(req), 30, 60000)) return nf(429, 'Too many requests');
  const gone = pkgGone.get(name);
  if (gone && gone > Date.now()) return nf(404, 'No such package');
  let job = pkgBusy.get(name);
  if (!job) {
    if (pkgBusy.size >= 4) return nf(503, 'Busy, try again in a moment');
    job = pkgDownload(name).finally(() => pkgBusy.delete(name));
    pkgBusy.set(name, job);
  }
  try {
    await job;
  } catch (e) {
    if (pkgGone.size > 500) pkgGone.clear();
    if (e && e.gone) {
      pkgGone.set(name, Date.now() + 5 * 60000);
      return nf(404, 'No such package');
    }
    logErr('package ' + name, e);
    pkgGone.set(name, Date.now() + 30000);
    return nf(502, 'The package registry could not be reached');
  }
  return sendStaticFile(req, res, cached, 'public, max-age=86400');
}

module.exports = { servePkg };
