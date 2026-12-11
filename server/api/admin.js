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
  if (m === 'GET' && key === 'users')
    return send(res, 200, {
      users: Object.values(db.users).map((u) => ({
        email: u.email,
        name: u.name,
        projects: Object.values(db.docs).filter((d) => d.owner === u.email).length,
        gh: !!(u.gh && typeof u.gh === 'object'),
      })),
      projects: Object.keys(db.docs).length,
      teams: Object.keys(db.teams).length,
      size: (() => {
        try {
          return fs.statSync(DATA_FILE).size;
        } catch {
          return 0;
        }
      })(),
      backups: bkList().length,
      mail: !!MAILCFG,
    });
  if (m === 'GET' && key === 'allowed')
    return send(res, 200, {
      env: [...ALLOWED_EMAILS],
      list: db.allowed || [],
      domain: ALLOWED_DOMAIN,
    });
  if (m === 'POST' && key === 'allowed') {
    const em = String(j.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 120);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))
      return send(res, 400, { error: 'That does not look like an email address' });
    db.allowed = db.allowed || [];
    if (!db.allowed.includes(em)) db.allowed.push(em);
    save();
    return send(res, 200, { env: [...ALLOWED_EMAILS], list: db.allowed, domain: ALLOWED_DOMAIN });
  }
  if (m === 'DELETE' && key === 'allowed') {
    const em = decUri(parts[4]).toLowerCase();
    db.allowed = (db.allowed || []).filter((x) => x !== em);
    save();
    return send(res, 200, { env: [...ALLOWED_EMAILS], list: db.allowed, domain: ALLOWED_DOMAIN });
  }
  if (m === 'POST' && key === 'resetpw') {
    const em = decUri(parts[4]).toLowerCase(),
      u = db.users[em];
    if (!u) return send(res, 404, { error: 'No such user' });
    const tmp = code(12);
    await setPw(u, tmp);
    killSessions(em);
    save();
    return send(res, 200, { password: tmp });
  }
  if (m === 'GET' && key === 'backup') {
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
    return;
  }
  if (m === 'GET' && key === 'export') {
    flush();
    const safe = JSON.stringify(
      {
        users: Object.values(db.users).map((u) => ({ email: u.email, name: u.name })),
        teams: db.teams,
        docs: Object.values(db.docs).map((d) => ({
          id: d.id,
          title: d.title,
          owner: d.owner,
          team: d.team,
          updated: d.updated,
        })),
      },
      null,
      1,
    );
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="aau-typst-overview.json"',
    });
    return res.end(safe);
  }
  if (m === 'DELETE' && key === 'user') {
    const em = decUri(parts[4]).toLowerCase();
    if (em === me.email) return send(res, 400, { error: 'You cannot delete yourself' });
    if (!db.users[em]) return send(res, 404, { error: 'No such user' });
    delete db.users[em];
    delete db.act[em];
    usersChanged();
    killSessions(em);
    save();
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

module.exports = { adminRoute };
