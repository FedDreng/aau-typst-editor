/*
 * Updates and notifications: "while you were away" (what changed in your
 * projects since you last looked), who is in a project right now, and
 * notes sent to a person.
 */

const { code } = require('./util.js');
const { db, rooms } = require('./store.js');

// ---- "while you were away" updates
const actCache = new Map();
function activityFor(me) {
  const c = actCache.get(me.email);
  if (c && Date.now() - c.t < 4000) return c.v;
  const v = activityCompute(me);
  actCache.set(me.email, { t: Date.now(), v });
  if (actCache.size > 500) actCache.delete(actCache.keys().next().value);
  return v;
}
function activityCompute(me) {
  const since0 = me.seen || Date.now() - 7 * 864e5,
    items = [],
    nm = (e) => (db.users[e] || {}).name || e;
  const named = (c) => (c.at || []).some((x) => x.e === me.email);
  const isM = (t) => !!t && (t.members || []).includes(me.email);
  for (const d of Object.values(db.docs)) {
    if (d.ws || !(d.owner === me.email || (d.team && isM(db.teams[d.team])))) continue;
    const since = Math.max(since0, (me.seenDoc || {})[d.id] || 0),
      here = present(me.email, d);
    const add = (kind, by, time, text) => {
      if (!here && by !== me.email && time > since)
        items.push({ kind, who: nm(by), time, text, title: d.title, code: d.editCode });
    };
    Object.entries(d.edits || {}).forEach(([e, t]) => add('edit', e, t, 'edited the project'));
    (d.comments || []).forEach((c) => {
      add(
        'comment',
        c.by,
        c.time,
        (named(c) ? 'mentioned you: ' : c.sug ? 'suggested a change: ' : 'commented: ') +
          (c.text || c.sug.to || c.sug.was).slice(0, 80),
      );
      (c.replies || []).forEach((r) =>
        add(
          'reply',
          r.by,
          r.time,
          (named(r) ? 'mentioned you: ' : 'replied: ') + r.text.slice(0, 80),
        ),
      );
    });
    (d.chat || []).forEach((c) =>
      add(
        'chat',
        c.by,
        c.time,
        (named(c) ? 'mentioned you in chat: ' : 'in chat: ') + c.text.slice(0, 80),
      ),
    );
  }
  return items.sort((a, b) => b.time - a.time).slice(0, 60);
}
/* What the Dashboard lists: the unread notes to this person (a mention, a poke, …) and what others
   did in their projects, newest first. A comment on your own project is both: then only the note.
   Invitations are not in it, they have buttons of their own there. */
function newsFor(me) {
  const notes = (me.notes || []).filter((n) => !n.read && n.kind !== 'invite'),
    told = (x) => notes.some((n) => n.doc === x.code && Math.abs(n.time - x.time) < 1000);
  return [
    ...notes.map((n) => ({
      ...{ kind: n.kind, time: n.time, text: n.title, title: n.text || '', code: n.doc },
      from: n.kind === 'poke' ? n.from : undefined,
    })),
    ...activityFor(me).filter((x) => x.kind === 'edit' || !told(x)),
  ].sort((a, b) => b.time - a.time);
}
// is this person looking at the project right now? (an open editor connection)
const present = (email, d) => {
  const r = rooms.get(d.id);
  if (!r) return false;
  for (const c of r.conns.keys()) if (c.email === email) return true;
  return false;
};
// opening (or leaving) a project clears its updates: mark its notifications read and remember when
// they last saw it
function seenDoc(email, d) {
  const u = db.users[email];
  if (!u) return;
  u.seenDoc = u.seenDoc || {};
  u.seenDoc[d.id] = Date.now();
  const ks = Object.keys(u.seenDoc);
  if (ks.length > 300)
    for (const k of ks.sort((a, b) => u.seenDoc[a] - u.seenDoc[b]).slice(0, ks.length - 300))
      delete u.seenDoc[k];
  let ch = false;
  const codes = [d.editCode, d.supCode, d.viewCode, ...(d.oldCodes || [])];
  for (const n of u.notes || [])
    if (!n.read && n.doc && codes.includes(n.doc)) {
      n.read = true;
      ch = true;
    }
  actCache.delete(email);
  return ch;
}
const notify = (email, o) => {
  const u = db.users[email];
  if (!u || !o) return;
  u.notes = u.notes || [];
  u.notes.unshift({ id: code(8), time: Date.now(), read: false, ...o });
  if (u.notes.length > 60) u.notes.length = 60;
};

module.exports = { actCache, activityFor, newsFor, notify, present, seenDoc };
