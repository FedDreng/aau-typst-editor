/*
 * /api/trash: the deleted projects of a team (?team=<code>) or your own,
 * putting one back, and deleting one (/api/trash/<id>) or several ({ ids })
 * for good. Whoever may delete a project may do this too.
 */

const { limited, send } = require('../util.js');
const { db } = require('../store.js');
const { daysLeft, removeDoc, untrashDoc } = require('../trash.js');

async function trashRoute({ req, res, parts, key, m, j, me, isMember, scopeOk }) {
  if (m === 'GET' && !key) {
    const team = String(new URL(req.url, 'http://x').searchParams.get('team') || '').toUpperCase();
    if (team && !isMember(db.teams[team]))
      return send(res, 403, { error: 'You are not a member of this team' });
    const list = Object.values(db.trash)
      .filter((d) => (team ? d.team === team : !d.team && d.owner === me.email))
      .sort((a, b) => b.gone.at - a.gone.at)
      .map((d) => ({
        id: d.id,
        title: d.title,
        at: d.gone.at,
        by: (db.users[d.gone.by] || {}).name || '',
        days: Math.max(1, daysLeft(d)),
      }));
    return send(res, 200, list);
  }
  if (m === 'DELETE' && !key) {
    // the ones the person saw, so not what somebody else has put in the trash since
    const ids = new Set(Array.isArray(j.ids) ? j.ids : []),
      gone = Object.values(db.trash).filter((d) => ids.has(d.id) && scopeOk(d));
    gone.forEach(removeDoc);
    return send(res, 200, { deleted: gone.length });
  }
  const d = db.trash[key];
  if (!d || !scopeOk(d)) return send(res, 404, { error: 'This project is not in the trash' });
  if (limited('trash:' + me.email, 200, 3600e3))
    return send(res, 429, { error: 'Slow down a little and try again.' });
  if (m === 'POST' && parts[4] === 'restore') {
    untrashDoc(d);
    return send(res, 200, { code: d.editCode, title: d.title });
  }
  if (m === 'DELETE' && !parts[4]) {
    removeDoc(d);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

module.exports = { trashRoute };
