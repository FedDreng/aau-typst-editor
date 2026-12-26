/*
 * /api/comments, chat, poke and wrapped: talking to each other, and your
 * half year in numbers.
 */

const { code, limited, send } = require('../util.js');
const { db, save } = require('../store.js');
const { dayOf } = require('../activity.js');
const { notifyComments } = require('../rooms.js');
const { belongsTo, findDoc } = require('../projects.js');
const { notify, present } = require('../updates.js');
const { emailHash, pubUser } = require('../accounts.js');
const { atOut, namedIn, names, peopleOf } = require('../mentions.js');
const { decide, readSug, undecide } = require('../suggestions.js');

// The code a notification links to. Only the owner and the team members get the edit code; anyone
// else in a comment thread (a supervisor, say) gets the comment code, so a notification never
// hands out more access than that person already has.
const codeFor = (email, d) => (belongsTo(d, email) ? d.editCode : d.supCode || d.viewCode);
// Whether someone in a comment thread may still be told about it. After the project got new codes,
// anyone from outside must have opened it again first: the notification would give them a new code,
// and they may be the one it was changed for.
const mayNotify = (email, d) =>
  !d.codesAt ||
  belongsTo(d, email) ||
  (((db.users[email] || {}).seenDoc || {})[d.id] || 0) > d.codesAt;

// Tells everyone `c` names, also when they have the project open (they may be looking elsewhere).
// `before`: who was named already, when a comment is changed.
function tellNamed(d, me, c, before = []) {
  for (const e of new Set((c.at || []).map((x) => x.e)))
    if (e !== me.email && !before.includes(e) && mayNotify(e, d))
      notify(e, {
        kind: 'mention',
        title: me.name + ' mentioned you in ' + d.title,
        text: c.text.slice(0, 120),
        doc: codeFor(e, d),
      });
}

async function commentsRoute({ req, res, parts, kind, key, m, j, me }) {
  const [d, edit, role] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (role === 'view')
    return send(res, 403, { error: 'Comments are not available with the view-only code' });
  d.comments = d.comments || [];
  const out = (c) => {
    const u = db.users[c.by] || { email: c.by };
    const w = (x) => {
      const v = db.users[x.by] || { email: x.by };
      return {
        id: x.id,
        by: x.by,
        name: v.name || x.by,
        ...pubUser(v),
        time: x.time,
        text: x.text,
        at: atOut(x, me),
        mine: x.by === me.email,
        canDelete: x.by === me.email || edit,
      };
    };
    return {
      id: c.id,
      by: c.by,
      name: u.name || c.by,
      ...pubUser(u),
      time: c.time,
      file: c.file,
      from: c.from,
      to: c.to,
      quote: c.quote,
      text: c.text,
      at: atOut(c, me),
      resolved: !!c.resolved,
      sug: c.sug && {
        was: c.sug.was,
        to: c.sug.to,
        done: c.sug.done,
        by: c.sug.by && ((db.users[c.sug.by] || {}).name || c.sug.by),
      },
      mine: c.by === me.email,
      canDelete: c.by === me.email || edit,
      canResolve: c.by === me.email || edit,
      replies: (c.replies || []).map(w),
    };
  };
  const clean = (v, n) =>
    String(v == null ? '' : v)
      .trim()
      .slice(0, n);
  const cid = parts[4],
    act = parts[5];
  if (!cid && m === 'GET') return send(res, 200, d.comments.map(out));
  // who can be named with @ (never their emails)
  if (cid === 'people' && m === 'GET')
    return send(
      res,
      200,
      peopleOf(d)
        .filter((u) => u.email !== me.email)
        .map((u) => ({ name: u.name, ...pubUser(u) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  if (!cid && m === 'POST') {
    const text = clean(j.text, 2000),
      file = clean(j.file, 120),
      from = clean(j.from, 300),
      to = clean(j.to, 300),
      sug = readSug(j.sug); // a suggested edit (then the comment itself may be empty)
    if (j.sug && !sug) return send(res, 400, { error: 'Change something in the text first' });
    if (!text && !sug) return send(res, 400, { error: 'Write a comment first' });
    if (!file || !from || !to) return send(res, 400, { error: 'Select some text to comment on' });
    const c = {
      id: code(10),
      by: me.email,
      time: Date.now(),
      file,
      from,
      to,
      quote: clean(j.quote, 300),
      text,
      at: namedIn(d, text),
      resolved: false,
      replies: [],
    };
    if (sug) c.sug = sug;
    d.comments.push(c);
    if (d.comments.length > 2000) d.comments.shift();
    notify(
      d.owner,
      me.email !== d.owner && !present(d.owner, d) && !names(c, d.owner)
        ? {
            kind: 'comment',
            title: me.name + (sug ? ' suggested a change in ' : ' commented on ') + d.title,
            text: (text || sug.to || 'Remove: ' + sug.was).slice(0, 120),
            doc: d.editCode,
          }
        : null,
    ) || 0;
    tellNamed(d, me, c);
    save();
    notifyComments(d);
    return send(res, 200, out(c));
  }
  const c = d.comments.find((x) => x.id === cid);
  if (!c) return send(res, 404, { error: 'Comment not found' });
  if (m === 'POST' && ['accept', 'reject', 'reopen'].includes(act)) {
    if (!c.sug) return send(res, 400, { error: 'This is not a suggestion' });
    if (!edit) return send(res, 403, { error: 'Only editors can decide on a suggestion' });
    if (act === 'reopen') undecide(d, c);
    else {
      decide(d, c, me, act === 'accept');
      if (c.by !== me.email && !present(c.by, d) && mayNotify(c.by, d))
        notify(c.by, {
          kind: 'comment',
          title: `${me.name} ${act}ed your suggestion in ${d.title}`,
          text: (c.sug.to || 'Remove: ' + c.sug.was).slice(0, 120),
          doc: codeFor(c.by, d),
        });
    }
    save();
    notifyComments(d);
    return send(res, 200, out(c));
  }
  if (m === 'POST' && act === 'reply') {
    const text = clean(j.text, 2000);
    if (!text) return send(res, 400, { error: 'Write a reply first' });
    c.replies = c.replies || [];
    const r = { id: code(10), by: me.email, time: Date.now(), text, at: namedIn(d, text) };
    c.replies.push(r);
    tellNamed(d, me, r);
    new Set([c.by, d.owner, ...c.replies.map((x) => x.by)]).forEach((e) => {
      if (e !== me.email && !names(r, e) && !present(e, d) && mayNotify(e, d))
        notify(e, {
          kind: 'reply',
          title: me.name + ' replied in ' + d.title,
          text: text.slice(0, 120),
          doc: codeFor(e, d),
        });
    });
    save();
    notifyComments(d);
    return send(res, 200, out(c));
  }
  if (m === 'PUT') {
    // the file it is on moved or was renamed: the page sends the new name and positions
    if (typeof j.file === 'string') {
      if (!edit) return send(res, 403, { error: 'Only editors can move files' });
      const file = clean(j.file, 120),
        from = clean(j.from, 300),
        to = clean(j.to, 300);
      if (!file || !from || !to) return send(res, 400, { error: 'Missing file or position' });
      Object.assign(c, { file, from, to });
    }
    if (typeof j.resolved === 'boolean') {
      if (c.sug) return send(res, 400, { error: 'Accept or reject the suggestion instead' });
      if (!(edit || c.by === me.email))
        return send(res, 403, { error: 'Only the author or an editor can resolve this' });
      c.resolved = j.resolved;
    }
    if (typeof j.text === 'string') {
      if (c.by !== me.email)
        return send(res, 403, { error: 'You can only edit your own comments' });
      const t = clean(j.text, 2000);
      if (!t) return send(res, 400, { error: 'The comment cannot be empty' });
      const before = (c.at || []).map((x) => x.e);
      c.text = t;
      c.at = namedIn(d, t);
      tellNamed(d, me, c, before);
    }
    save();
    notifyComments(d);
    return send(res, 200, out(c));
  }
  if (m === 'DELETE') {
    const rid = new URL(req.url, 'http://x').searchParams.get('reply');
    if (rid) {
      const r = (c.replies || []).find((x) => x.id === rid);
      if (!r) return send(res, 404, { error: 'Reply not found' });
      if (!(edit || r.by === me.email)) return send(res, 403, { error: 'Not allowed' });
      c.replies = c.replies.filter((x) => x !== r);
    } else {
      if (!(edit || c.by === me.email)) return send(res, 403, { error: 'Not allowed' });
      d.comments = d.comments.filter((x) => x !== c);
    }
    save();
    notifyComments(d);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}
// ---- poke: a friendly nudge between people who share a team
async function pokeRoute({ res, kind, j, me }) {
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
// ---- Wrapped: your half year (January-June or July-December) in numbers
const halfNow = () => {
  const d = dayOf(Date.now());
  return d.slice(0, 4) + 'H' + (+d.slice(5, 7) <= 6 ? 1 : 2);
};

const halfInfo = (id) => {
  const x = /^(\d{4})H([12])$/.exec(id);
  if (!x) return null;
  const y = x[1],
    h = x[2];
  return {
    id,
    start: y + (h === '1' ? '-01-01' : '-07-01'),
    end: y + (h === '1' ? '-06-30' : '-12-31'),
    label: (h === '1' ? 'January-June ' : 'July-December ') + y,
  };
};

async function wrappedRoute({ res, p, key, m, me }) {
  const cur = halfNow(),
    info = halfInfo(String(key || cur));
  if (!info) return send(res, 400, { error: 'Unknown period' });
  const per = (email) => {
    // everything one person did in the period
    const a = db.act[email] || {},
      out = { docs: {}, days: {}, chars: 0, mins: 0 };
    for (const [id, dd] of Object.entries(a))
      for (const [day, v] of Object.entries(dd)) {
        if (day < info.start || day > info.end) continue;
        const p = out.docs[id] || (out.docs[id] = { c: 0, m: 0 });
        p.c += v[0];
        p.m += v[1];
        const q = out.days[day] || (out.days[day] = [0, 0]);
        q[0] += v[0];
        q[1] += v[1];
        out.chars += v[0];
        out.mins += v[1];
      }
    return out;
  };
  const mine = per(me.email),
    everyone = Object.keys(db.act)
      .filter((e) => db.users[e])
      .map((e) => [e, per(e)])
      .filter(([, p]) => p.chars > 0);
  // packages: how many of the projects you worked on use it; the ranking is among everybody who
  // used it
  const pkScore = (p) => {
    const o = {};
    for (const [id, v] of Object.entries(p.docs)) {
      for (const n of (db.docs[id] || {}).pk || []) {
        const x = o[n] || (o[n] = { docs: 0, c: 0 });
        x.docs++;
        x.c += v.c;
      }
    }
    return o;
  };
  const mineP = pkScore(mine),
    all = {};
  for (const [e, p] of everyone) {
    for (const [n, x] of Object.entries(pkScore(p)))
      (all[n] || (all[n] = [])).push(x.docs * 1e9 + x.c);
  }
  const packages = Object.entries(mineP)
    .map(([name, x]) => {
      const sc = x.docs * 1e9 + x.c,
        list = all[name] || [sc];
      return { name, docs: x.docs, rank: 1 + list.filter((v) => v > sc).length, of: list.length };
    })
    .sort((a, b) => a.rank - b.rank || b.docs - a.docs || a.name.localeCompare(b.name))
    .slice(0, 5);
  const projects = Object.entries(mine.docs)
    .map(([id, v]) => ({
      title: (db.docs[id] || {}).title || 'A deleted project',
      minutes: v.m,
      chars: v.c,
    }))
    .sort((a, b) => b.minutes - a.minutes || b.chars - a.chars)
    .slice(0, 5);
  const langs = {};
  for (const [id, v] of Object.entries(mine.docs)) {
    const l = (db.docs[id] || {}).lang;
    if (l) langs[l] = (langs[l] || 0) + v.c;
  }
  const lt = Object.values(langs).reduce((x, y) => x + y, 0),
    languages = Object.entries(langs)
      .map(([lang, chars]) => ({ lang, chars, pct: Math.round((100 * chars) / lt) }))
      .sort((a, b) => b.chars - a.chars)
      .slice(0, 4);
  const dayList = Object.keys(mine.days).sort();
  let streak = 0,
    run = 0,
    prev = null;
  for (const d of dayList) {
    const t = Date.parse(d + 'T12:00:00Z');
    run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    prev = t;
    if (run > streak) streak = run;
  }
  let busiest = null;
  for (const d of dayList) {
    const v = mine.days[d];
    if (!busiest || v[0] > busiest.chars) busiest = { day: d, chars: v[0], minutes: v[1] };
  }
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dayList) weekday[new Date(d + 'T12:00:00Z').getUTCDay()] += mine.days[d][1];
  const fewer = everyone.filter(([, p]) => p.chars < mine.chars).length;
  const halves = new Set([cur]);
  for (const dd of Object.values(db.act[me.email] || {}))
    for (const day of Object.keys(dd))
      halves.add(day.slice(0, 4) + 'H' + (+day.slice(5, 7) <= 6 ? 1 : 2));
  return send(res, 200, {
    half: info.id,
    label: info.label,
    start: info.start,
    end: info.end,
    final: dayOf(Date.now()) > info.end,
    halves: [...halves].sort().reverse(),
    total: {
      chars: mine.chars,
      words: Math.round(mine.chars / 6),
      minutes: mine.mins,
      days: dayList.length,
    },
    busiest,
    streak,
    weekday,
    projects,
    languages,
    packages,
    users: everyone.length,
    percentile:
      everyone.length >= 5 && mine.chars > 0 ? Math.round((100 * fewer) / everyone.length) : null,
  });
}
async function chatRoute({ req, res, parts, key, m, j, me }) {
  const [d, edit, role] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (role === 'view')
    return send(res, 403, { error: 'Chat is not available with the view-only code' });
  d.chat = d.chat || [];
  const out = (c) => {
    const u = db.users[c.by] || { email: c.by };
    return {
      id: c.id,
      by: c.by,
      name: u.name || c.by,
      ...pubUser(u),
      time: c.time,
      text: c.text,
      at: atOut(c, me),
      mine: c.by === me.email,
    };
  };
  if (m === 'GET') return send(res, 200, d.chat.slice(-200).map(out));
  if (m === 'POST') {
    const text = String(j.text == null ? '' : j.text)
      .trim()
      .slice(0, 1500);
    if (!text) return send(res, 400, { error: 'Write a message first' });
    const c = { id: code(10), by: me.email, time: Date.now(), text, at: namedIn(d, text) };
    d.chat.push(c);
    tellNamed(d, me, c);
    if (d.chat.length > 1000) d.chat.shift();
    save();
    notifyComments(d, 5);
    return send(res, 200, out(c));
  }
  if (m === 'DELETE' && parts[4]) {
    const c = d.chat.find((x) => x.id === parts[4]);
    if (!c) return send(res, 404, { error: 'Not found' });
    if (!(c.by === me.email || edit)) return send(res, 403, { error: 'Not allowed' });
    d.chat = d.chat.filter((x) => x !== c);
    save();
    notifyComments(d, 5);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

module.exports = { chatRoute, commentsRoute, pokeRoute, wrappedRoute };
