/*
 * @names in comments and chat: who can be named in a project, and who a text names. The server
 * reads them from the text itself, so a name typed by hand counts as much as one picked from the
 * list on the page.
 */

const { db } = require('./store.js');

// Everyone who can be named: the owner, the team, and people from outside who wrote here before (a
// supervisor, say).
function peopleOf(d) {
  const t = d.team && db.teams[d.team],
    all = new Set([d.owner, ...((t && t.members) || [])]);
  for (const c of d.comments || []) {
    all.add(c.by);
    for (const r of c.replies || []) all.add(r.by);
  }
  for (const c of d.chat || []) all.add(c.by);
  return [...all].map((e) => db.users[e]).filter((u) => u && u.name);
}

const wordChar = /[\p{L}\p{N}_]/u;
/* The people named in `text`, as [{ e: their email, t: the name as it was written }]. The whole name
   counts, and the first name when only one person here has it. */
function namedIn(d, text) {
  if (!text.includes('@')) return [];
  const names = new Map(), // lower case name → emails
    put = (n, e) => names.set(n, (names.get(n) || new Set()).add(e));
  const people = peopleOf(d),
    firsts = new Map();
  for (const u of people) {
    const full = u.name.trim().toLowerCase(),
      first = full.split(/\s+/)[0];
    put(full, u.email);
    firsts.set(first, [...(firsts.get(first) || []), u.email]);
  }
  for (const [n, es] of firsts) if (es.length === 1 && !names.has(n)) put(n, es[0]);
  const byLength = [...names.keys()].filter(Boolean).sort((a, b) => b.length - a.length),
    out = [];
  for (let i = text.indexOf('@'); i >= 0; i = text.indexOf('@', i + 1)) {
    if (i && wordChar.test(text[i - 1])) continue; // an email address
    const hit = byLength.find((n) => {
      const after = text.slice(i + 1 + n.length, i + 3 + n.length);
      return (
        text.slice(i + 1, i + 1 + n.length).toLowerCase() === n && !/^[\p{L}\p{N}_]/u.test(after)
      );
    });
    if (!hit) continue;
    const t = text.slice(i + 1, i + 1 + hit.length);
    for (const e of names.get(hit))
      if (!out.some((x) => x.e === e && x.t === t)) out.push({ e, t });
  }
  return out;
}

const names = (c, email) => (c.at || []).some((x) => x.e === email);
// what the page gets: the written names, and which of them are the reader
const atOut = (c, me) => (c.at || []).map((x) => ({ t: x.t, me: x.e === me.email }));

module.exports = { atOut, namedIn, names, peopleOf };
