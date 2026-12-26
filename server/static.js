/*
 * Sending files: security headers, content types, caching, compressed
 * copies (.br / gzip) of big files, and pictures (avatars, thumbnails).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { pipeline } = require('stream');

const { DATA_DIR, GITHUB, TRUST_PROXY } = require('./config.js');
const { isLoopback, logErr, send } = require('./util.js');
const { writeAtomic } = require('./store.js');

// ---- pictures (avatars, team pictures, thumbnails): only real PNG or JPEG files are accepted and
// served
const imgKind = (b) =>
  b &&
  b.length > 8 &&
  b[0] === 0x89 &&
  b[1] === 0x50 &&
  b[2] === 0x4e &&
  b[3] === 0x47 &&
  b[4] === 0x0d &&
  b[5] === 0x0a &&
  b[6] === 0x1a &&
  b[7] === 0x0a
    ? 'png'
    : b && b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
      ? 'jpg'
      : null;
const IMG_LONG = 'private, max-age=31536000, immutable',
  IMG_SHORT = 'private, max-age=60, must-revalidate';
function sendImage(req, res, file, cc) {
  fs.readFile(file, (e, b) => {
    const k = e ? null : imgKind(b);
    if (!k) return send(res, 404, { error: 'No picture' });
    res.writeHead(200, {
      'Content-Type': k === 'png' ? 'image/png' : 'image/jpeg',
      'Content-Length': b.length,
      'Cache-Control': cc,
    });
    res.end(b);
  });
}
// ---- http
// security headers on every response
const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), ' +
    'bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()',
  'X-Robots-Tag': 'noindex, nofollow',
};
const proxyTrusted = (req) =>
  TRUST_PROXY !== '0' && (TRUST_PROXY === '1' || isLoopback(req.socket.remoteAddress));
const isHttps = (req) =>
  !!req.socket.encrypted ||
  /^https:/i.test(GITHUB.publicUrl) ||
  (proxyTrusted(req) &&
    String(req.headers['x-forwarded-proto'] || '')
      .split(',')
      .pop()
      .trim()
      .toLowerCase() === 'https');
const IMMUTABLE = 'public, max-age=31536000, immutable';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.aff': 'text/plain; charset=utf-8',
  '.dic': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.gz': 'application/octet-stream',
};
const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.css',
  '.wasm',
  '.ttf',
  '.otf',
  '.svg',
  '.json',
  '.txt',
  '.aff',
  '.dic',
  '.md',
]);
const CACHE = path.join(DATA_DIR, 'cache');
try {
  fs.mkdirSync(CACHE, { recursive: true, mode: 0o700 });
  for (const f of fs.readdirSync(CACHE)) {
    const x = path.join(CACHE, f);
    try {
      if (Date.now() - fs.statSync(x).mtimeMs > 30 * 864e5) fs.rmSync(x, { force: true });
    } catch {}
  }
} catch {}

// fingerprint of a file's content (used in ?v= so browsers can keep it forever until it changes)
const verCache = new Map();
function fileVer(file) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return '0';
  }
  const k = st.size + '-' + st.mtimeMs,
    c = verCache.get(file);
  if (c && c.k === k) return c.v;
  const v = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
  verCache.set(file, { k, v });
  return v;
}
const notModified = (req, etag) => {
  const inm = req.headers['if-none-match'];
  if (!inm) return false;
  const strip = (t) => t.trim().replace(/^W\//, '');
  return inm.split(',').some((t) => t.trim() === '*' || strip(t) === strip(etag));
};
// ---- compressed copies of big files: shipped as file.br next to the original, or made once on
// first use and kept in DATA_DIR/cache
const inflight = new Set();
function pickVariant(file, st, kind) {
  const sib = file + '.' + kind;
  try {
    const s = fs.statSync(sib);
    if (s.isFile() && s.mtimeMs + 3000 >= st.mtimeMs) return { file: sib, size: s.size };
  } catch {}
  const key = crypto
      .createHash('sha1')
      .update(file + '|' + st.size + '|' + st.mtimeMs + '|' + kind)
      .digest('hex'),
    out = path.join(CACHE, key + '.' + kind);
  try {
    const s = fs.statSync(out);
    return { file: out, size: s.size };
  } catch {}
  if (!inflight.has(key) && inflight.size < 3) {
    inflight.add(key);
    (async () => {
      try {
        const buf = await fs.promises.readFile(file),
          big = buf.length > 4e6;
        const z = await new Promise((ok, no) => {
          const cb = (e, r) => (e ? no(e) : ok(r));
          if (kind === 'br')
            zlib.brotliCompress(
              buf,
              {
                params: {
                  [zlib.constants.BROTLI_PARAM_QUALITY]: big ? 7 : 11,
                  [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
                },
              },
              cb,
            );
          else zlib.gzip(buf, { level: big ? 6 : 9 }, cb);
        });
        await writeAtomic(out, z, 0o644);
      } catch (e) {
        logErr('compressing ' + path.basename(file), e);
      } finally {
        inflight.delete(key);
      }
    })();
  }
  return null;
}
function sendStaticFile(req, res, file, cc) {
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(file).toLowerCase(),
      type = MIME[ext] || 'application/octet-stream',
      ae = String(req.headers['accept-encoding'] || '');
    let enc = null,
      vf = file,
      size = st.size;
    if (COMPRESSIBLE.has(ext) && st.size >= 1024) {
      for (const [want, kind] of [
        ['br', 'br'],
        ['gzip', 'gz'],
      ]) {
        if (!new RegExp('\\b' + want + '\\b').test(ae)) continue;
        const v = pickVariant(file, st, kind);
        if (v) {
          enc = want;
          vf = v.file;
          size = v.size;
          break;
        }
      }
    }
    const etag =
      'W/"' +
      st.size.toString(36) +
      '-' +
      Math.floor(st.mtimeMs).toString(36) +
      (enc ? '-' + enc : '') +
      '"';
    if (notModified(req, etag)) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cc, Vary: 'Accept-Encoding' });
      return res.end();
    }
    const hd = {
      'Content-Type': type,
      'Content-Length': size,
      'Cache-Control': cc,
      ETag: etag,
      Vary: 'Accept-Encoding',
    };
    if (enc) hd['Content-Encoding'] = enc;
    res.writeHead(200, hd);
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(vf), res, () => {});
  });
}
// a user's own file (project uploads): streamed, with an ETag so unchanged files are not sent again
function streamPlain(req, res, file, type, cc) {
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return send(res, 404, { error: 'No such file' });
    const etag = 'W/"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '"';
    if (notModified(req, etag)) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cc });
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': st.size,
      'Cache-Control': cc,
      ETag: etag,
    });
    pipeline(fs.createReadStream(file), res, () => {});
  });
}

module.exports = {
  fileVer,
  IMG_LONG,
  IMG_SHORT,
  imgKind,
  IMMUTABLE,
  isHttps,
  MIME,
  notModified,
  SEC,
  sendImage,
  sendStaticFile,
  streamPlain,
};
