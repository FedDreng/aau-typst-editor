/*
 * The calendar feed: a secret, read-only .ics address per project that
 * Google Calendar, Apple Calendar and Outlook can subscribe to.
 */

const WSLIB = require('../src/wslib.js');

const { limited } = require('./util.js');
const { db } = require('./store.js');
const { calCache, withDoc } = require('./rooms.js');
const { probeBlocked, probeMiss } = require('./projects.js');

// only these places are ever served; nothing else in the server folder (data, settings, source) can
// be requested
// ---- calendar feed: every project can have one secret, read-only .ics address that Google
// Calendar, Apple Calendar or Outlook can subscribe to.
// The address contains a random token (192 bits); whoever has it can read titles and dates of the
// planned items, nothing else. It can be changed or switched off at any time.
const calIdx = new Map();
let calIdxAt = 0;
const calReindex = () => {
  calIdx.clear();
  for (const d of Object.values(db.docs)) if (d.calToken) calIdx.set(d.calToken, d.id);
  calIdxAt = Date.now();
};
function calSource(d) {
  return withDoc(d, (doc) => {
    const items = [];
    try {
      doc.getMap('wsItems').forEach((m, id) => {
        try {
          const o = m && typeof m.toJSON === 'function' ? m.toJSON() : null;
          if (o && typeof o === 'object') {
            o.id = String(id);
            items.push(o);
          }
        } catch {}
      });
    } catch {}
    let cfg = {};
    try {
      cfg = doc.getMap('wsCfg').toJSON() || {};
    } catch {}
    return { items, cfg };
  });
}
function serveCal(req, res, token) {
  const text = (c, b, h) => {
    res.writeHead(
      c,
      Object.assign(
        {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
        h || {},
      ),
    );
    res.end(req.method === 'HEAD' ? undefined : b);
  };
  if (probeBlocked(req)) return text(429, 'Too many requests');
  let id = calIdx.get(token),
    d = id && db.docs[id];
  if (!d || d.calToken !== token) {
    if (Date.now() - calIdxAt > 30000) {
      calReindex();
      id = calIdx.get(token);
      d = id && db.docs[id];
    }
  }
  if (!d || d.calToken !== token) {
    probeMiss(req);
    return text(404, 'Not found');
  }
  if (limited('cal:' + token, 720, 3600e3))
    return text(429, 'Too many requests', { 'Retry-After': '600' });
  let hit = calCache.get(token);
  if (!hit || Date.now() - hit.at > 60000) {
    let body;
    try {
      const { items, cfg } = calSource(d),
        base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
      body = WSLIB.buildIcs({
        name: d.title || 'Workspace',
        tz: cfg.tz || 'UTC',
        items,
        cols: Array.isArray(cfg.cols) ? cfg.cols : [],
        host: d.id + '.aau-typst-editor',
        link: base ? base + '/' : '',
      });
    } catch (e) {
      console.error('calendar feed:', e && e.message);
      return text(500, 'The calendar could not be built right now');
    }
    hit = { at: Date.now(), body };
    calCache.set(token, hit);
    if (calCache.size > 300) calCache.delete(calCache.keys().next().value);
  }
  res.writeHead(200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="workspace.ics"',
    'Cache-Control': 'private, max-age=60',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : hit.body);
}

module.exports = { calIdx, calSource, serveCal };
