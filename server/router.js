/*
 * Requests: reads the request, serves files, and sends /api/... requests
 * to the right handler in server/api/. Reading `route` top to bottom gives
 * the whole API at a glance.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const { APP_DIR } = require('./config.js');
const { clientIp, limited, logErr, send } = require('./util.js');
const { db, save } = require('./store.js');
const { fileVer, IMMUTABLE, isHttps, MIME, SEC, sendStaticFile } = require('./static.js');
const { listTemplates } = require('./projects.js');
const { bearer, sha, userOf } = require('./accounts.js');
const { serveSurveyPage, svConsentPublic, svPublic } = require('./surveys.js');
const { serveHelpPage, serveHtml } = require('./page.js');
const { serveCal } = require('./calendar.js');
const { servePkg } = require('./packages.js');
const { ghCallback, ghRoute, gitRoute } = require('./github.js');
const {
  activityRoute,
  avatarRoute,
  inboxRoute,
  loginRoute,
  meRoute,
  notesRoute,
  passwordRoute,
  registerRoute,
  resetRoute,
  verifyRoute,
} = require('./api/account.js');
const {
  bmRoute,
  dashRoute,
  codesRoute,
  docRoute,
  favRoute,
  folderRoute,
  importRoute,
  moveRoute,
  searchRoute,
  thumbRoute,
  wsRoute,
} = require('./api/projects.js');
const { teamavatarRoute, teamorderRoute, teamRoute } = require('./api/teams.js');
const { chatRoute, commentsRoute } = require('./api/comments.js');
const { pokeRoute } = require('./api/poke.js');
const { wrappedRoute } = require('./api/wrapped.js');
const { sourcesRoute } = require('./api/sources.js');
const { meetingsRoute } = require('./api/meetings.js');
const { homeRoute } = require('./api/home.js');
const { statsRoute } = require('./api/stats.js');
const { calRoute, citeRoute, packagesRoute } = require('./api/tools.js');
const { adminRoute } = require('./api/admin.js');
const { svConsentRoute, svEditor, svSyncRoute } = require('./survey-data.js');
const { trashRoute } = require('./api/trash.js');
const { versionsRoute } = require('./api/versions.js');
const { assetRoute } = require('./api/files.js');

function serveStatic(req, res, p, u) {
  if (p === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(req.method === 'HEAD' ? undefined : '{"ok":true}');
  }
  if (p === '/robots.txt') {
    // Bots may read only the front page and the icons, so apps like Slack and X can show a link
    // preview (see page/index.html). Search engines still leave the site out of their results,
    // because every page says noindex (the X-Robots-Tag header in static.js).
    res.writeHead(200, { 'Content-Type': MIME['.txt'], 'Cache-Control': 'public, max-age=86400' });
    return res.end(
      req.method === 'HEAD' ? undefined : 'User-agent: *\nAllow: /$\nAllow: /icons/\nDisallow: /\n',
    );
  }
  if (p === '/' || p === '/index.html' || /^\/aau-typst-editor(-v\d+)?\.html$/.test(p))
    return serveHtml(req, res);
  let m, file, cc;
  if ((m = /^\/cal\/([A-Za-z0-9_-]{20,64})\.ics$/.exec(p))) return serveCal(req, res, m[1]);
  if ((m = /^\/s\/([A-Za-z0-9_-]{16,64})$/.exec(p))) return serveSurveyPage(req, res);
  if (p === '/docs' || p === '/docs/' || p === '/docs/guide' || p === '/docs/hosting')
    return serveHelpPage(req, res);
  if (p === '/survey.js' || p === '/survey.css') {
    file = path.join(APP_DIR, 'page', 'survey', p.slice(1));
    cc = 'no-cache';
  } else if (p === '/docs.js' || p === '/docs.css') {
    file = path.join(APP_DIR, 'page', 'docs', p.slice(1));
    cc = 'no-cache';
  } else if (p === '/docs/features.md' || p === '/docs/guide.md' || p === '/docs/hosting.md') {
    file = path.join(
      APP_DIR,
      {
        '/docs/features.md': 'FEATURES.md',
        '/docs/guide.md': 'GUIDE.md',
        '/docs/hosting.md': 'DEPLOY.md',
      }[p],
    );
    cc = 'no-cache';
  } else if (p === '/spell-worker.js') {
    file = path.join(APP_DIR, 'spell-worker.js');
    cc = 'no-cache';
  } else if (p === '/app.webmanifest') {
    file = path.join(APP_DIR, 'page', 'app.webmanifest');
    cc = 'no-cache';
  } else if (p === '/typst-worker.js') {
    file = path.join(APP_DIR, 'page', 'typst-worker.js');
    cc = 'no-cache';
  } else if ((m = /^\/dict\/([a-z]{2}(?:-[a-z]{2})?\.(?:aff|dic))$/.exec(p))) {
    file = path.join(APP_DIR, 'dict', m[1]);
    cc = 'public, max-age=604800';
  } else if (p === '/collab.js' || p === '/typst-all-in-one.js') {
    file = path.join(APP_DIR, p.slice(1));
    const v = u.searchParams.get('v');
    cc = v && v === fileVer(file) ? IMMUTABLE : 'no-cache';
  } else if ((m = /^\/typst\/([\w.-]+\.wasm)$/.exec(p))) {
    file = path.join(APP_DIR, 'typst', m[1]);
    cc = IMMUTABLE;
  } else if ((m = /^\/fonts\/typst\/([\w.-]+\.(?:ttf|otf))$/.exec(p))) {
    file = path.join(APP_DIR, 'fonts', 'typst', m[1]);
    cc = IMMUTABLE;
  } else if ((m = /^\/fonts\/([\w.-]+\.(?:ttf|otf))$/.exec(p))) {
    file = path.join(APP_DIR, 'fonts', m[1]);
    cc = 'public, max-age=604800';
  } else if ((m = /^\/pkg\/([\w.+-]+\.tar\.gz)$/.exec(p))) {
    file = path.join(APP_DIR, 'pkg', m[1]);
    cc = 'public, max-age=86400';
    if (!fs.existsSync(file)) return servePkg(req, res, m[1]);
  } else if ((m = /^\/icons\/([\w.-]+\.(?:png|ico|svg))$/.exec(p))) {
    file = path.join(APP_DIR, 'icons', m[1]);
    cc = 'public, max-age=604800';
    // other sites may show the link-preview picture (some chat apps load it straight into their
    // page)
    if (m[1] === 'link-preview.png') res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  } else if (p === '/favicon.ico') {
    file = path.join(APP_DIR, 'icons', 'favicon.ico');
    cc = 'public, max-age=604800';
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  return sendStaticFile(req, res, file, cc);
}
// ---- request bodies: each kind of request has its own size limit
const BODY_LIMIT = {
  import: 60e6,
  asset: 12e6,
  avatar: 4e5,
  teamavatar: 4e5,
  thumb: 5e5,
  s: 12e6, // survey answers; a text file question can bring up to 2 MB of text
  sv: 2e5,
  svconsent: 12e6,
};
let importsActive = 0;
function readBody(req, res, limit) {
  return new Promise((resolve) => {
    const refuse = () => {
      if (!res.headersSent) {
        res.setHeader('Connection', 'close');
        send(res, 413, { error: 'That is too large to upload.' });
        res.once('finish', () => req.destroy());
      }
      resolve(null);
    };
    const cl = +req.headers['content-length'];
    if (cl > limit) return refuse();
    const chunks = [];
    let size = 0,
      done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        chunks.length = 0;
        refuse();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!done) {
        done = true;
        resolve(Buffer.concat(chunks));
      }
    });
    req.on('error', () => {
      if (!done) {
        done = true;
        resolve(null);
      }
    });
    req.on('close', () => {
      if (!done) {
        done = true;
        resolve(null);
      }
    });
  });
}
const server = http.createServer((req, res) => {
  for (const k in SEC) res.setHeader(k, SEC[k]);
  if (isHttps(req))
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  req.on('error', () => {});
  res.on('error', () => {});
  let u;
  try {
    u = new URL(req.url, 'http://x');
  } catch {
    res.writeHead(400, { Connection: 'close' });
    return res.end('Bad request');
  }
  const p = u.pathname;
  if (!p.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    return serveStatic(req, res, p, u);
  }
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, POST, PUT, DELETE' });
    return res.end();
  }
  const limit = BODY_LIMIT[p.split('/')[2]] || 1e6;
  const big = p === '/api/import';
  if (big) {
    if (!userOf(bearer(req))) {
      res.setHeader('Connection', 'close');
      return send(res, 401, { error: 'Not logged in' });
    }
    if (importsActive >= 2) {
      res.setHeader('Connection', 'close');
      return send(res, 503, {
        error: 'The server is busy importing other projects. Try again in a moment.',
      });
    }
    importsActive++;
  }
  readBody(req, res, req.method === 'GET' || req.method === 'DELETE' ? 1e5 : limit)
    .then((raw) => {
      if (raw === null) return;
      return route(req, res, p, raw);
    })
    .finally(() => {
      if (big) importsActive--;
    })
    .catch((e) => {
      if (res.headersSent || res.destroyed) {
        try {
          res.end();
        } catch {}
        return;
      }
      if (e && e.http) return send(res, e.http, { error: e.message });
      logErr(req.method + ' ' + p.replace(/\/[A-Z0-9]{8}(?=\/|$)/g, '/<code>'), e);
      send(res, 500, { error: 'Server error' });
    });
});
server.headersTimeout = 70000;
server.requestTimeout = 120000;
server.keepAliveTimeout = 65000;
server.maxConnections = 3000;
server.on('clientError', (e, sock) => {
  try {
    if (sock.writable)
      sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    else sock.destroy();
  } catch {}
});
async function route(req, res, p, raw) {
  const parts = p.split('/'),
    kind = parts[2],
    key = parts[3],
    m = req.method;
  const isAsset = kind === 'asset';
  const rawBody =
    isAsset ||
    kind === 'import' ||
    kind === 'thumb' ||
    kind === 'avatar' ||
    kind === 'teamavatar' ||
    kind === 'svconsent';
  let j = {};
  if (!rawBody && raw.length) {
    try {
      j = JSON.parse(raw.toString());
    } catch {
      return send(res, 400, { error: 'Bad JSON' });
    }
    if (!j || typeof j !== 'object' || Array.isArray(j)) j = {};
  }
  const ctx = { req, res, p, raw, parts, kind, key, m, j, isAsset, rawBody }; // what every handler below gets
  if (kind === 'github' && key === 'callback' && m === 'GET') return ghCallback(req, res);
  if (kind === 's' && key && parts[4] === 'consent' && m === 'GET')
    return svConsentPublic(req, res, key);
  if (kind === 's' && key && (m === 'GET' || m === 'POST')) return svPublic(req, res, key, j);
  if (
    (kind === 'register' || kind === 'reset' || kind === 'verify') &&
    m === 'POST' &&
    limited(
      'auth:' + kind + ':' + clientIp(req),
      kind === 'verify' ? 150 : kind === 'register' ? 60 : 30,
      36e5,
    )
  )
    return send(res, 429, { error: 'Too many tries from this network. Try again in an hour.' });
  if (kind === 'register' && m === 'POST') return registerRoute(ctx);
  if (kind === 'reset' && m === 'POST') return resetRoute(ctx);
  if (kind === 'verify' && m === 'POST') return verifyRoute(ctx);
  if (kind === 'login' && m === 'POST') return loginRoute(ctx);
  const me = userOf(bearer(req));
  if (!me) return send(res, 401, { error: 'Not logged in' });
  // helpers that depend on who is asking
  const isMember = (t) => !!t && (t.members || []).includes(me.email);
  const scopeOk = (x) => (x.team ? isMember(db.teams[x.team]) : x.owner === me.email);
  const liveFavs = () => (me.favs || []).filter((id) => db.docs[id] && scopeOk(db.docs[id]));
  Object.assign(ctx, { me, isMember, scopeOk, liveFavs });
  if (kind === 'logout' && m === 'POST') {
    delete db.sessions[sha(bearer(req))];
    save();
    return send(res, 200, { ok: true });
  }
  if (kind === 'github') return ghRoute(req, res, parts, me);
  if (kind === 'me') return meRoute(ctx);
  if (kind === 'password' && m === 'PUT') return passwordRoute(ctx);
  if (kind === 'avatar') return avatarRoute(ctx);
  if (kind === 'teamavatar') return teamavatarRoute(ctx);
  if (kind === 'comments') return commentsRoute(ctx);
  if (kind === 'mine')
    return send(
      res,
      200,
      Object.values(db.docs)
        .filter((d) => d.owner === me.email && !d.ws)
        .sort((a, b) => b.updated - a.updated)
        .map((d) => ({ id: d.id, title: d.title, code: d.editCode })),
    );
  if (kind === 'git') return gitRoute(req, res, parts, j, me);
  if (kind === 'versions') return versionsRoute(ctx);
  if (kind === 'trash') return trashRoute(ctx);
  if (kind === 'templates' && m === 'GET') return send(res, 200, listTemplates());
  if (kind === 'activity') return activityRoute(ctx);

  if (kind === 'poke' && m === 'POST') return pokeRoute(ctx);
  if (kind === 'wrapped' && m === 'GET') return wrappedRoute(ctx);
  if (kind === 'home' && m === 'GET') return homeRoute(ctx);
  if (kind === 'stats' && m === 'GET') return statsRoute(ctx);
  if (kind === 'sources') return sourcesRoute(ctx);
  if (kind === 'meetings') return meetingsRoute(ctx);
  if (kind === 'notes') return notesRoute(ctx);
  if (kind === 'chat') return chatRoute(ctx);
  if (kind === 'packages' && m === 'GET') return packagesRoute(ctx);
  if (kind === 'admin') return adminRoute(ctx);
  if (kind === 'inbox') return inboxRoute(ctx);
  if (kind === 'teamorder' && m === 'PUT') return teamorderRoute(ctx);
  if (kind === 'team') return teamRoute(ctx);
  if (kind === 'search' && m === 'GET') return searchRoute(ctx);
  if (kind === 'fav' && m === 'POST') return favRoute(ctx);
  if (kind === 'bm' && (m === 'GET' || m === 'PUT')) return bmRoute(ctx);
  if (kind === 'cite' && m === 'GET') return citeRoute(ctx);
  if (kind === 'dash' && m === 'GET') return dashRoute(ctx);
  if (kind === 'folder') return folderRoute(ctx);
  if (kind === 'thumb') return thumbRoute(ctx);
  if (kind === 'import' && m === 'POST') return importRoute(ctx);
  if (kind === 'sv') return svEditor(req, res, parts, j, me);
  if (kind === 'svconsent') return svConsentRoute(ctx);
  if (kind === 'svsync') return svSyncRoute(req, res, parts, j, me);
  if (kind === 'cal') return calRoute(ctx);
  if (kind === 'ws' && m === 'GET') return wsRoute(ctx);
  if (kind === 'doc' && parts[4] === 'move' && m === 'POST') return moveRoute(ctx);
  if (kind === 'doc' && parts[4] === 'codes' && m === 'POST') return codesRoute(ctx);
  if (kind === 'doc') return docRoute(ctx);
  if (isAsset) return assetRoute(ctx);
  send(res, 404, { error: 'Not found' });
}

module.exports = { server };
