/*
 * The WebSocket connections that carry live edits: who may connect to which
 * project, limits per person and per project, and dropping dead connections.
 */

const { WebSocketServer } = require('../vendor/libs.js').ws;

const { GITHUB } = require('./config.js');
const { clientIp, limited } = require('./util.js');
const { save } = require('./store.js');
const { connect } = require('./rooms.js');
const { findDoc } = require('./projects.js');
const { keepOnOpen } = require('./versions.js');
const { seenDoc } = require('./updates.js');
const { userOf } = require('./accounts.js');
const { server } = require('./router.js');

// ---- live editing sockets
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 16e6,
  perMessageDeflate: {
    threshold: 1024,
    zlibDeflateOptions: { level: 3 },
    serverNoContextTakeover: true,
    clientNoContextTakeover: true,
    concurrencyLimit: 8,
  },
  handleProtocols: (ps) => (ps.has('aau.v1') ? 'aau.v1' : false),
});
const wsPerUser = new Map(),
  wsPerDoc = new Map();
// set when the server stops, so no new connections are accepted
let closing = false;
function closeSockets() {
  closing = true;
  wss.clients.forEach((c) => {
    try {
      c.close(1001, 'Server restarting');
    } catch {}
  });
}
const countBy = (mp, k, n) => {
  const v = (mp.get(k) || 0) + n;
  if (v <= 0) mp.delete(k);
  else mp.set(k, v);
};
const EXTRA_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((x) => x.replace(/\/+$/, '').toLowerCase()),
);
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // not a browser (a script or tool)
  let ou;
  try {
    ou = new URL(o);
  } catch {
    return false;
  }
  if (ou.host.toLowerCase() === String(req.headers.host || '').toLowerCase()) return true;
  try {
    if (new URL(GITHUB.publicUrl).host.toLowerCase() === ou.host.toLowerCase()) return true;
  } catch {}
  return EXTRA_ORIGINS.has(ou.origin.toLowerCase());
}
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {});
  const bail = (status, text) => {
    try {
      sock.end(
        'HTTP/1.1 ' + status + ' ' + text + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      );
    } catch {
      try {
        sock.destroy();
      } catch {}
    }
  };
  if (closing) return bail(503, 'Service Unavailable');
  let u;
  try {
    u = new URL(req.url, 'http://x');
  } catch {
    return bail(400, 'Bad Request');
  }
  const m = /^\/ws\/([A-Za-z0-9]{4,16})$/.exec(u.pathname);
  if (!m) return bail(404, 'Not Found');
  if (!originOk(req)) return bail(403, 'Forbidden');
  // the login token travels in the WebSocket "subprotocol" header (never in the address, so it does
  // not end up in logs)
  const protos = String(req.headers['sec-websocket-protocol'] || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  const me = protos[0] === 'aau.v1' && protos[1] ? userOf(protos[1]) : null;
  // Counted per person: a whole campus can share one address, and after a restart everybody comes
  // back at the same time.
  if (limited('wsc:' + (me ? me.email : clientIp(req)), 300, 60000))
    return bail(429, 'Too Many Requests');
  if (!me) return bail(401, 'Unauthorized');
  let d, edit;
  try {
    [d, edit] = findDoc(m[1], req, me);
  } catch (e) {
    return bail(e.http || 400, 'Error');
  }
  if (!d) return bail(404, 'Not Found');
  if ((wsPerUser.get(me.email) || 0) >= 30 || (wsPerDoc.get(d.id) || 0) >= 80)
    return bail(429, 'Too Many Requests');
  wss.handleUpgrade(req, sock, head, (ws) => {
    ws.email = me.email;
    ws.code = m[1]; // (it may stop working later: codesChanged in rooms.js)
    countBy(wsPerUser, me.email, 1);
    countBy(wsPerDoc, d.id, 1);
    ws.on('close', () => {
      countBy(wsPerUser, me.email, -1);
      countBy(wsPerDoc, d.id, -1);
      if (ws.dropped) return;
      try {
        if (seenDoc(me.email, d)) save();
      } catch {}
    });
    keepOnOpen(d);
    connect(ws, d, edit);
    try {
      if (seenDoc(me.email, d)) save();
    } catch {}
  });
});
// drop connections that stopped answering (closed laptop lids, dead wifi)
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {}
  }
}, 30000).unref();

module.exports = { closeSockets };
