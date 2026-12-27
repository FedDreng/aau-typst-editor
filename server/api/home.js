/*
 * GET /api/home?day=YYYY-MM-DD: what the dashboard shows, over all your teams:
 * the projects and teams you used last, what is planned, what is new, your
 * invitations, and a few numbers.
 * `day` is today where you are; the server may be in another time zone.
 *
 * (How much and when you write is kept for Wrapped, so it is not shown here.)
 */

const { WD, occurrences } = require('../../src/wslib.js');
const { send } = require('../util.js');
const { db, rooms } = require('../store.js');
const { calSource } = require('../calendar.js');
const { newsFor } = require('../updates.js');
const { invitesOf } = require('./account.js');

const DOCS = 15, // projects you used last
  SOON = 5, // things coming up
  AHEAD = 14, // days
  MONTHS = 6, // how far ahead the small calendar goes (and one month back)
  PLAN = 500, // things in it
  LATE = 70; // tasks later than this many days are forgotten (more than the month back needs)

// The deadline a team has set on its Stats page: a milestone's day, or a date ('': none).
function deadlineOf({ items, cfg }) {
  const s = cfg.stats || {},
    ms = s.dlMs && items.find((o) => o.k === 'ms' && o.id === s.dlMs && o.due),
    day = ms ? WD.day(ms.due) : s.deadline;
  return WD.validDay(day) ? day : '';
}

// The tasks, events and milestones of a workspace, and its deadline, kept until it changes.
const seen = new Map(); // project id → { at: its `updated` time, v }
function plansIn(d) {
  // (somebody has it open: its `updated` time is only written down now and then)
  const open = rooms.has(d.id),
    c = seen.get(d.id);
  if (!open && c && c.at === d.updated) return c.v;
  const all = calSource(d);
  const items = all.items
    .filter((o) => ['task', 'ev', 'ms'].includes(o.k))
    .map(({ id, k, title, start, end, due, allday, rr, who, done }) => ({
      ...{ id, k, title, start, end, due, allday, rr, done },
      who: Array.isArray(who) ? who : [],
    }));
  const v = { items, deadline: deadlineOf(all) };
  seen.delete(d.id);
  if (!open) seen.set(d.id, { at: d.updated, v });
  if (seen.size > 200) seen.delete(seen.keys().next().value);
  return v;
}

// in a team: your own tasks, and the ones nobody has taken
const forMe = (o, me) => o.k !== 'task' || !o.who.length || o.who.includes(me.email);

// The last day something is on. Ending at midnight is still the day before.
function lastDay({ s, e, allday }) {
  const d = WD.day(e);
  return !allday && d > WD.day(s) && e.slice(11, 16) === '00:00' ? WD.add(d, -1) : d;
}

// What is planned between two days, for the small calendar and the list next to it.
function planIn(d, me, from, to, today) {
  const open = plansIn(d).items.filter((o) => !o.done && forMe(o, me));
  return occurrences(open, from, to).map((o) => ({
    ...{ k: o.k, title: String(o.title).slice(0, 200), allday: o.allday, team: d.team || '' },
    // a task is about the day it is due, not the day it starts
    at: o.k === 'task' ? o.e : o.s,
    end: lastDay(o),
    late: o.k === 'task' && WD.day(o.e) < today,
  }));
}

async function homeRoute({ req, res, me, isMember, liveFavs }) {
  const day = new URL(req.url, 'http://x').searchParams.get('day') || '',
    today = WD.validDay(day) ? day : WD.today(),
    favs = liveFavs(),
    teams = new Map(),
    docs = [],
    comments = new Map(), // team code ('': your own) → open comments in its projects
    plan = [],
    first = today.slice(0, 8) + '01',
    from = WD.add(today, -LATE),
    to = WD.add(WD.addMonths(first, MONTHS + 1), 6), // (the last week can end in the next month)
    week = WD.add(today, 7),
    over = new Set(), // the teams whose deadline has passed
    n = { open: 0, late: 0, week: 0, done: 0, comments: 0 };
  for (const [code, t] of Object.entries(db.teams))
    if (isMember(t)) teams.set(code, { code, members: t.members.length, docs: 0, used: 0 });
  for (const d of Object.values(db.docs)) {
    if (d.team ? !teams.has(d.team) : d.owner !== me.email) continue;
    // when you last opened or changed it
    const used = Math.max((me.seenDoc || {})[d.id] || 0, (d.edits || {})[me.email] || 0),
      t = teams.get(d.team);
    if (t) t.used = Math.max(t.used, used);
    if (!d.ws) {
      if (t) t.docs++;
      docs.push({ d, used });
      const left = (d.comments || []).filter((c) => !c.resolved).length;
      comments.set(d.team || '', (comments.get(d.team || '') || 0) + left);
      continue;
    }
    try {
      plan.push(...planIn(d, me, from, to, today));
      const { items, deadline } = plansIn(d);
      if (deadline && deadline < today) over.add(d.team || '');
      for (const o of items) {
        if (o.k !== 'task' || !forMe(o, me)) continue;
        if (o.done) n.done += o.done > Date.now() - 7 * 864e5;
        else n.open++;
      }
    } catch {}
    await new Promise(setImmediate); // let other requests through in between
  }
  // after the deadline nobody is going to do anything about the comments that are left
  for (const [code, left] of comments) if (!over.has(code)) n.comments += left;
  docs.sort((a, b) => b.used - a.used || b.d.updated - a.d.updated);
  plan.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  for (const o of plan) {
    if (o.late) n.late++;
    else if (o.k === 'task' && o.at <= week) n.week++;
  }
  // late tasks first; an event of several days that has begun is still going on
  const ahead = WD.add(today, AHEAD),
    soon = [
      ...plan.filter((o) => o.late),
      ...plan.filter((o) => o.end >= today && WD.day(o.at) <= ahead),
    ];
  return send(res, 200, {
    docs: docs
      .filter(({ d }, i) => i < DOCS || favs.includes(d.id))
      .map(({ d }) => ({
        id: d.id,
        title: d.title,
        code: d.editCode,
        updated: d.updated,
        thumb: d.thumb || 0,
        team: d.team || '',
      })),
    teams: [...teams.values()].sort((a, b) => b.used - a.used),
    soon: soon.slice(0, SOON),
    invites: invitesOf(me.email),
    news: newsFor(me).slice(0, 60),
    more: Math.max(0, soon.length - SOON),
    plan: plan.slice(0, PLAN),
    n,
  });
}

module.exports = { homeRoute };
