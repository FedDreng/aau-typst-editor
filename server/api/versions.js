/*
 * /api/versions/<code>: the automatic versions of a project. The list, what
 * is in one, and putting one back. Only for people who can edit: a version
 * can hold things that were taken out before the project was shared.
 */

const { limited, send } = require('../util.js');
const { db } = require('../store.js');
const { findDoc } = require('../projects.js');
const { locked } = require('../git.js');
const { listVersions, readInfo, readVersion, restoreVersion } = require('../versions.js');

async function versionsRoute({ req, res, parts, key, m, j, me }) {
  const [d, edit] = findDoc(key, req, me),
    t = parts[4];
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (!edit) return send(res, 403, { error: 'View-only code' });
  if (m === 'GET' && !t) {
    const info = readInfo(d.id),
      nameOf = (e) => (db.users[e] || {}).name;
    return send(
      res,
      200,
      listVersions(d.id)
        .reverse()
        .map((v) => {
          const { by = [], why } = info[v.t] || {};
          return { t: v.t, by: by.map(nameOf).filter(Boolean), why };
        }),
    );
  }
  if (limited('versions:' + me.email, 60, 60000))
    return send(res, 429, { error: 'Slow down a little and try again in a minute.' });
  try {
    if (m === 'GET') {
      const v = await readVersion(d.id, t);
      return send(res, 200, { files: v.files, assets: Object.keys(v.pics) });
    }
    if (m === 'POST' && parts[5] === 'restore') {
      const only = j.file ? String(j.file) : null;
      const missing = await locked(d.id, () => restoreVersion(d, t, only));
      return send(res, 200, { ok: true, missing });
    }
  } catch (e) {
    if (/no longer kept|too large/.test(e.message)) return send(res, 400, { error: e.message });
    throw e;
  }
  return send(res, 404, { error: 'Not found' });
}

module.exports = { versionsRoute };
