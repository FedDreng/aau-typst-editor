/*
 * /api/admin/...: the admin tools (only for addresses in ADMIN_EMAILS).
 */

const fs = require('fs');

const { ADMINS, ALLOWED_DOMAIN, ALLOWED_EMAILS, DATA_FILE } = require('../config.js');
const { code, decUri, logErr, send } = require('../util.js');
const { bkList, db, flush, save } = require('../store.js');
const { MAILCFG } = require('../email.js');
const { ADMIN_BLOCKED, isAdmin, killSessions, setPw, usersChanged } = require('../accounts.js');
const { streamBackup } = require('../backup.js');

// ---- full backup as one .tar.gz (data, every project, uploads, pictures, version history).
// Secrets such as smtp.json are never included.
let backupBusy = false;
async function backup({ res }) {
  if (backupBusy)
    return send(res, 429, {
      error: 'A backup is already being prepared. Try again in a minute.',
    });
  backupBusy = true;
  try {
    await flush();
    res.writeHead(200, {
      'Content-Type': 'application/gzip',
      'Content-Disposition':
        'attachment; filename="aau-typst-backup-' +
        new Date().toISOString().slice(0, 10) +
        '.tar.gz"',
      'Cache-Control': 'no-store',
    });
    await streamBackup(res);
  } catch (e) {
    logErr('backup', e);
    try {
      res.destroy();
    } catch {}
  } finally {
    backupBusy = false;
  }
}

function dataSize() {
  try {
    return fs.statSync(DATA_FILE).size;
  } catch {
    return 0;
  }
}
function users({ res }) {
  const docs = Object.values(db.docs);
  return send(res, 200, {
    users: Object.values(db.users).map((u) => ({
      email: u.email,
      name: u.name,
      projects: docs.filter((d) => d.owner === u.email).length,
      gh: !!(u.gh && typeof u.gh === 'object'),
    })),
    projects: docs.length,
    teams: Object.keys(db.teams).length,
    size: dataSize(),
    backups: bkList().length,
    mail: !!MAILCFG,
  });
}

// ---- the addresses that may sign up: ALLOWED_EMAILS (env) and those added in the admin tools
const allowed = ({ res }) =>
  send(res, 200, { env: [...ALLOWED_EMAILS], list: db.allowed || [], domain: ALLOWED_DOMAIN });
function allowEmail({ res, j }) {
  const em = String(j.email || '')
    .trim()
    .toLowerCase()
    .slice(0, 120);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))
    return send(res, 400, { error: 'That does not look like an email address' });
  db.allowed = db.allowed || [];
  if (!db.allowed.includes(em)) db.allowed.push(em);
  save();
  return allowed({ res });
}
function disallowEmail({ res, email }) {
  db.allowed = (db.allowed || []).filter((x) => x !== email);
  save();
  return allowed({ res });
}

async function resetPassword({ res, email }) {
  const u = db.users[email];
  if (!u) return send(res, 404, { error: 'No such user' });
  const password = code(12);
  await setPw(u, password);
  killSessions(email);
  save();
  return send(res, 200, { password });
}
function deleteUser({ res, email, me }) {
  if (email === me.email) return send(res, 400, { error: 'You cannot delete yourself' });
  if (!db.users[email]) return send(res, 404, { error: 'No such user' });
  delete db.users[email];
  delete db.act[email];
  usersChanged();
  killSessions(email);
  save();
  return send(res, 200, { ok: true });
}

// who has an account, the teams and the projects, as one file (no passwords, no texts)
function overview({ res }) {
  flush();
  const file = {
    users: Object.values(db.users).map((u) => ({ email: u.email, name: u.name })),
    teams: db.teams,
    docs: Object.values(db.docs).map((d) => ({
      id: d.id,
      title: d.title,
      owner: d.owner,
      team: d.team,
      updated: d.updated,
    })),
  };
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Content-Disposition': 'attachment; filename="aau-typst-overview.json"',
  });
  return res.end(JSON.stringify(file, null, 1));
}

const ROUTES = new Map([
  ['GET users', users],
  ['GET allowed', allowed],
  ['POST allowed', allowEmail],
  ['DELETE allowed', disallowEmail], // allowed/<email>
  ['POST resetpw', resetPassword], // resetpw/<email>
  ['DELETE user', deleteUser], // user/<email>
  ['GET backup', backup],
  ['GET export', overview],
]);
async function adminRoute({ res, parts, key, m, j, me }) {
  if (!isAdmin(me))
    return send(res, 403, {
      error:
        ADMINS.includes(me.email) && ADMIN_BLOCKED()
          ? 'The admin tools are switched off while email verification is not set up ' +
            '(anyone could have registered your address first). Set up SMTP, see the ' +
            'README.'
          : 'Admin only. Set ADMIN_EMAILS on the server to enable this.',
    });
  const run = ROUTES.get(m + ' ' + key);
  if (!run) return send(res, 404, { error: 'Not found' });
  return run({ res, j, me, email: parts[4] ? decUri(parts[4]).toLowerCase() : '' });
}

module.exports = { adminRoute };
