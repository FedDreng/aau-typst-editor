/*
 * The pages themselves: the editor page (put together from page/ by
 * page-build.js, with a Content-Security-Policy that lists exactly its own
 * scripts) and the documentation page (/docs).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const { APP_DIR, GITHUB } = require('./config.js');
const { logErr } = require('./util.js');
const { fileVer, isHttps, MIME, notModified } = require('./static.js');
const { SV_CSP } = require('./surveys.js');
const { buildPage } = require('./page-build.js');

// ---- the web page itself: put together from page/ (see page/README.md); scripts get a
// fingerprint, and the Content-Security-Policy lists exactly the inline scripts it contains
const PAGE = path.join(APP_DIR, 'page', 'index.html');
let htmlRec = null,
  htmlChecked = 0,
  htmlErr = '';
// a fingerprint of the files the page is made of, and of the two scripts it loads
function pageKey(files) {
  const stamp = (f) => {
    try {
      const st = fs.statSync(f);
      return st.size + ':' + st.mtimeMs;
    } catch {
      return '-';
    }
  };
  const cj = path.join(APP_DIR, 'collab.js'),
    tj = path.join(APP_DIR, 'typst-all-in-one.js');
  return files
    .map((f) => f + '=' + stamp(f))
    .concat(fileVer(cj), fileVer(tj))
    .join('|');
}
function loadHtml() {
  const now = Date.now();
  if (htmlRec && now - htmlChecked < 2000) return htmlRec;
  htmlChecked = now;
  if (htmlRec && htmlRec.key === pageKey(htmlRec.files)) return htmlRec;
  let built;
  try {
    built = buildPage(PAGE, APP_DIR);
  } catch (e) {
    // keep serving the last page that worked (if any) until the files are fixed
    if (String(e) !== htmlErr) logErr('putting the editor page together', e);
    htmlErr = String(e);
    return htmlRec;
  }
  htmlErr = '';
  const key = pageKey(built.files);
  let html = built.html;
  html = html.replace(
    /(["'])\.\/(collab\.js|typst-all-in-one\.js)\1/g,
    (m0, q, f) => q + './' + f + '?v=' + fileVer(path.join(APP_DIR, f)) + q,
  );
  // The link-preview picture needs a full address (https://...), and ?v= makes apps that keep
  // previews fetch it again when the picture changes.
  html = html.replace(
    /(<meta property="og:image" content=")\.\/(icons\/link-preview\.png)"/,
    (m0, start, f) =>
      start + GITHUB.publicUrl + '/' + f + '?v=' + fileVer(path.join(APP_DIR, f)) + '"',
  );
  const hashes = [];
  html.replace(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi, (m0, body) => {
    if (body.trim()) hashes.push(crypto.createHash('sha256').update(body).digest('base64'));
    return m0;
  });
  const body = Buffer.from(html);
  htmlRec = {
    key,
    files: built.files,
    body,
    hashes,
    etag: '"' + crypto.createHash('sha1').update(body).digest('base64url').slice(0, 22),
    br: zlib.brotliCompressSync(body, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length,
      },
    }),
    gz: zlib.gzipSync(body, { level: 9 }),
  };
  return htmlRec;
}
const cspCache = new Map();
function cspFor(req, hashes) {
  const host = String(req.headers.host || '').toLowerCase(),
    ok = /^([a-z0-9.-]+|\[[0-9a-f:]+\])(:\d{1,5})?$/.test(host),
    https = isHttps(req);
  const k = (ok ? host : '') + '|' + https + '|' + hashes.join(',');
  let v = cspCache.get(k);
  if (v) return v;
  v = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'" + hashes.map((h) => " 'sha256-" + h + "'").join(''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'" + (ok ? ' ' + (https ? 'wss://' : 'ws://') + host : ''),
    "worker-src 'self' blob:",
    'frame-src blob:',
    "object-src 'self' blob:",
    "media-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  if (cspCache.size > 50) cspCache.clear();
  cspCache.set(k, v);
  return v;
}
function serveHtml(req, res) {
  const h = loadHtml();
  if (!h) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('The editor page is missing from the server folder.');
  }
  const ae = String(req.headers['accept-encoding'] || ''),
    enc = /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null,
    buf = enc === 'br' ? h.br : enc === 'gzip' ? h.gz : h.body;
  const etag = h.etag + (enc ? '-' + enc : '') + '"',
    csp = cspFor(req, h.hashes);
  if (notModified(req, etag)) {
    res.writeHead(304, {
      ETag: etag,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': csp,
      Vary: 'Accept-Encoding',
    });
    return res.end();
  }
  const hd = {
    'Content-Type': MIME['.html'],
    'Content-Length': buf.length,
    'Cache-Control': 'no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
    'Content-Security-Policy': csp,
  };
  if (enc) hd['Content-Encoding'] = enc;
  res.writeHead(200, hd);
  res.end(req.method === 'HEAD' ? undefined : buf);
}
// the documentation pages: page/docs/docs.js renders FEATURES.md, GUIDE.md and DEPLOY.md in the
// browser, so they always match the files here
const HELP_PAGE = Buffer.from(
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow">' +
    '<meta name="color-scheme" content="light dark">' +
    '<title>Docs · AAU Typst Editor</title>' +
    '<link rel="icon" href="/favicon.ico">' +
    '<link rel="stylesheet" href="/docs.css"></head><body><div id="app">' +
    '</div><script src="/docs.js"></script></body></html>',
);
function serveHelpPage(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': HELP_PAGE.length,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': SV_CSP,
    'Referrer-Policy': 'no-referrer',
  });
  res.end(req.method === 'HEAD' ? undefined : HELP_PAGE);
}

module.exports = { serveHelpPage, serveHtml };
