/*
 * AAU Typst Editor server: start here.
 *
 * Starts the web server, and saves everything before it stops. The work is
 * done by the files in server/ (see server/README.md for a map):
 *   node server.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const {
  ADMINS,
  ALLOWED_DOMAIN,
  APP_DIR,
  DATA_DIR,
  GITHUB,
  GITHUB_APP_NOTE,
  HOST,
  PORT,
  PROD,
} = require('./server/config.js');
const { code, logErr } = require('./server/util.js');
const { db, flush, save } = require('./server/store.js');
const { saveActivityNow } = require('./server/activity.js');
const { MAILCFG, MAILNOTE } = require('./server/email.js');
const { ADMIN_BLOCKED } = require('./server/accounts.js');
const { server } = require('./server/router.js');
const { closeSockets } = require('./server/sockets.js');

let stopping = false;
async function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  console.log('Stopping (' + sig + ')...');
  try {
    server.close();
    closeSockets();
  } catch {}
  saveActivityNow();
  try {
    await Promise.race([flush(), new Promise((r) => setTimeout(r, 8000))]);
  } catch {}
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (e) => {
  logErr('uncaught exception', e);
  flush()
    .catch(() => {})
    .finally(() => process.exit(1));
});
process.on('unhandledRejection', (e) => logErr('unhandled rejection', e));

// ---- start
for (const u of Object.values(db.users)) if (typeof u.gh === 'string') delete u.gh;
for (const d of Object.values(db.docs)) {
  if (!d.supCode) d.supCode = code(8);
  if (!d.comments) d.comments = [];
}
save();
function startupNotes() {
  const out = [],
    pub = /^https:/i.test(GITHUB.publicUrl);
  if ((PROD || pub) && !MAILCFG)
    out.push(
      'WARNING: email verification is not set up. Anybody can create an account with any ' +
        (ALLOWED_DOMAIN ? '@' + ALLOWED_DOMAIN + ' ' : '') +
        'address, even one that is not theirs, and the admin tools stay switched ' +
        'off. Set up SMTP before sharing the site widely (README, "Email verification").',
    );
  if (ADMINS.length && ADMIN_BLOCKED())
    out.push('Admin tools are OFF because email verification is not set up (see above).');
  if (process.platform !== 'win32') {
    const HC = path.join(os.homedir(), '.aau-typst-editor');
    for (const f of [
      path.join(DATA_DIR, 'smtp.json'),
      path.join(APP_DIR, 'smtp.json'),
      path.join(HC, 'smtp.json'),
      path.join(DATA_DIR, 'github-app.json'),
      path.join(APP_DIR, 'github-app.json'),
      path.join(HC, 'github-app.json'),
    ]) {
      try {
        if (fs.statSync(f).mode & 0o077)
          out.push(
            'WARNING: ' +
              f +
              ' can be read by other users of this machine. Run: chmod 600 "' +
              f +
              '"',
          );
      } catch {}
    }
  }
  if (pub && process.env.HOST === undefined && process.env.BIND === undefined)
    out.push(
      'Note: the server listens on every network interface. With a reverse proxy ' +
        '(Caddy, nginx) set HOST=127.0.0.1 so that only the proxy can reach it.',
    );
  return out;
}
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(
      'Port ' +
        PORT +
        ' is already in use. Is the editor already running? Close the other one, or start with a different PORT.',
    );
    process.exit(1);
  }
  logErr('server', e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(
    MAILNOTE +
      '\n' +
      `AAU Typst Editor running at http://` +
      (HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST) +
      `:${PORT}  (allowed email domain: ${ALLOWED_DOMAIN || 'any'})` +
      (HOST === '127.0.0.1' || HOST === 'localhost' ? '  [only reachable from this machine]' : '') +
      (GITHUB.configured
        ? `\nGitHub App "${GITHUB.slug}` +
          `" is set up. Callback URL to put in the app settings: ` +
          `${GITHUB.publicUrl}/api/github/callback`
        : `\nGitHub App not set up yet. ${GITHUB_APP_NOTE}\n` +
          `(See DEPLOY.md, "GitHub (optional)". Git history still works without it.)`),
  );
  for (const n of startupNotes()) console.log(n);
});
