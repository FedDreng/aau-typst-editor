/*
 * Small helpers used everywhere: logging, answering a request with JSON,
 * errors with an HTTP status, cleaning text from users, the caller's IP
 * address, and a tiny in-memory rate limiter.
 */

const crypto = require('crypto');
const zlib = require('zlib');

const { APP_DIR, DATA_DIR, TRUST_PROXY } = require('./config.js');

const logErr = (w, e) =>
  console.error(
    new Date().toISOString(),
    w + ':',
    e && e.stack ? String(e.stack).split('\n').slice(0, 4).join(' | ') : String(e),
  );
const AL = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = (n) => Array.from({ length: n }, () => AL[crypto.randomInt(AL.length)]).join('');
const send = (r, s, o) => {
  const b = Buffer.from(JSON.stringify(o)),
    h = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Vary: 'Accept-Encoding',
    };
  if (b.length > 1400 && /\bgzip\b/.test((r.req && r.req.headers['accept-encoding']) || '')) {
    return zlib.gzip(b, { level: 5 }, (e, z) => {
      if (e || r.headersSent || r.destroyed) {
        if (!r.headersSent && !r.destroyed) {
          r.writeHead(s, { ...h, 'Content-Length': b.length });
          r.end(b);
        }
        return;
      }
      r.writeHead(s, { ...h, 'Content-Encoding': 'gzip', 'Content-Length': z.length });
      r.end(z);
    });
  }
  r.writeHead(s, { ...h, 'Content-Length': b.length });
  r.end(b);
};
const httpErr = (status, message) => Object.assign(new Error(message), { http: status });
const scrub = (m) =>
  String(m == null ? '' : m)
    .split(DATA_DIR)
    .join('...')
    .split(APP_DIR)
    .join('...');
const isLoopback = (a) => /^(::1$|127\.|::ffff:127\.)/i.test(a || '');
const clientIp = (req) => {
  const a = req.socket.remoteAddress || '';
  if (TRUST_PROXY === '0') return a;
  if (TRUST_PROXY === '1' || isLoopback(a)) {
    const x = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .pop()
      .trim();
    if (x && x.length < 46) return x;
  }
  return a;
};
// ---- tiny in-memory rate limiter
const buckets = new Map();
function bump(key, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.t > b.w) {
    b = { n: 0, t: now, w: windowMs };
    buckets.set(key, b);
  }
  return ++b.n;
}
const count = (key) => {
  const b = buckets.get(key);
  return b && Date.now() - b.t <= b.w ? b.n : 0;
};
const limited = (key, max, windowMs) => bump(key, windowMs) > max;
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.t > b.w) buckets.delete(k);
}, 60000).unref();
const escHtml = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch],
  );
const sameCode = (a, b) => {
  a = Buffer.from(String(a));
  b = Buffer.from(String(b));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const cleanPw = (v) => String(v == null ? '' : v).slice(0, 256);
// short text from a user: no control characters, trimmed, length-limited
const cleanText = (v, n) =>
  String(v == null ? '' : v)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, n);
const decUri = (x) => {
  try {
    return decodeURIComponent(String(x || ''));
  } catch {
    return '';
  }
};

module.exports = {
  buckets,
  bump,
  cleanPw,
  cleanText,
  clientIp,
  code,
  count,
  decUri,
  escHtml,
  httpErr,
  isLoopback,
  limited,
  logErr,
  sameCode,
  scrub,
  send,
};
