/*
 * /api/poke: a friendly nudge between people who share a team.
 */

const { limited, send } = require('../util.js');
const { db, save } = require('../store.js');
const { notify } = require('../updates.js');
const { emailHash } = require('../accounts.js');

async function pokeRoute({ res, j, me }) {
  let to = String(j.to || '')
    .trim()
    .toLowerCase();
  if (!to && j.ah) to = Object.keys(db.users).find((e) => emailHash(e) === String(j.ah)) || '';
  const u = db.users[to];
  if (!u || to === me.email) return send(res, 400, { error: 'Pick somebody else to poke' });
  if (
    !Object.values(db.teams).some(
      (t) => (t.members || []).includes(me.email) && (t.members || []).includes(to),
    )
  )
    return send(res, 403, { error: 'You can poke people you share a team with' });
  if (limited('poke:' + me.email, 30, 3600e3))
    return send(res, 429, { error: 'That is a lot of pokes. Try again later.' });
  if (limited('pokep:' + me.email + '>' + to, 1, 6e5))
    return send(res, 429, { error: 'You poked them a moment ago. Give them a few minutes.' });
  if (!u.noPoke) {
    u.notes = u.notes || [];
    const old = u.notes.find((n) => n.kind === 'poke' && n.from === me.email && !n.read);
    if (old) {
      old.n = (old.n || 1) + 1;
      old.time = Date.now();
      old.title = me.name + ' poked you (' + old.n + ' times)';
    } else
      notify(to, {
        kind: 'poke',
        from: me.email,
        title: me.name + ' poked you',
        text: 'Poke them back?',
      });
    save();
  }
  return send(res, 200, { ok: true, name: u.name });
}

module.exports = { pokeRoute };
