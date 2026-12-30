/*
 * /api/wrapped: your half year (January-June or July-December) in numbers.
 * The page makes the slides out of it (page/js/app/wrapped.js).
 */

const { send } = require('../util.js');
const { db } = require('../store.js');
const { dayOf } = require('../activity.js');

// A half year is written as '2026H1' (January-June) or '2026H2'.
const halfOf = (day) => day.slice(0, 4) + 'H' + (+day.slice(5, 7) <= 6 ? 1 : 2);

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

// Everything one person did in the period: per project ({ c, m }: characters and minutes), per day
// ([characters, minutes]), and in total. Minutes are typing and reading together; `read` is the
// reading alone. `db.act` is explained in activity.js.
function activityOf(email, { start, end }) {
  const out = { docs: {}, days: {}, chars: 0, mins: 0, read: 0 };
  for (const [id, perDay] of Object.entries(db.act[email] || {}))
    for (const [day, [chars, typed, read = 0]] of Object.entries(perDay)) {
      if (day < start || day > end) continue;
      const mins = typed + read;
      const doc = out.docs[id] || (out.docs[id] = { c: 0, m: 0 });
      doc.c += chars;
      doc.m += mins;
      const sum = out.days[day] || (out.days[day] = [0, 0]);
      sum[0] += chars;
      sum[1] += mins;
      out.chars += chars;
      out.mins += mins;
      out.read += read;
    }
  return out;
}

// The packages in the projects somebody wrote in: { name: { docs, score } }. The number of
// projects decides the ranking; how much was typed in them only breaks a tie.
function packagesOf(act) {
  const out = {};
  for (const [id, v] of Object.entries(act.docs).filter(([, x]) => x.c))
    for (const name of (db.docs[id] || {}).pk || []) {
      const x = out[name] || (out[name] = { docs: 0, score: 0 });
      x.docs++;
      x.score += 1e9 + v.c;
    }
  return out;
}
// your top five, each with your place among everybody who used that package
function topPackages(mine, everyone) {
  const scores = {};
  for (const act of everyone)
    for (const [name, x] of Object.entries(packagesOf(act)))
      (scores[name] || (scores[name] = [])).push(x.score);
  return Object.entries(packagesOf(mine))
    .map(([name, { docs, score }]) => {
      const list = scores[name] || [score];
      return { name, docs, rank: 1 + list.filter((v) => v > score).length, of: list.length };
    })
    .sort((a, b) => a.rank - b.rank || b.docs - a.docs || a.name.localeCompare(b.name))
    .slice(0, 5);
}

const topProjects = (mine) =>
  Object.entries(mine.docs)
    .map(([id, v]) => ({
      title: (db.docs[id] || {}).title || 'A deleted project',
      minutes: v.m,
      chars: v.c,
    }))
    .sort((a, b) => b.minutes - a.minutes || b.chars - a.chars)
    .slice(0, 5);

function topLanguages(mine) {
  const chars = {};
  for (const [id, v] of Object.entries(mine.docs)) {
    const lang = (db.docs[id] || {}).lang;
    if (lang && v.c) chars[lang] = (chars[lang] || 0) + v.c;
  }
  const total = Object.values(chars).reduce((a, b) => a + b, 0);
  return Object.entries(chars)
    .map(([lang, n]) => ({ lang, chars: n, pct: Math.round((100 * n) / total) }))
    .sort((a, b) => b.chars - a.chars)
    .slice(0, 4);
}

const noon = (day) => new Date(day + 'T12:00:00Z');

// the most days in a row (`days` in order)
function longestStreak(days) {
  let best = 0,
    run = 0,
    prev = null;
  for (const day of days) {
    const t = noon(day).getTime();
    run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    prev = t;
    best = Math.max(best, run);
  }
  return best;
}
function busiestDay(days, mine) {
  let best = null;
  for (const day of days) {
    const [chars, minutes] = mine.days[day];
    if (chars > (best ? best.chars : 0)) best = { day, chars, minutes };
  }
  return best;
}
// minutes per day of the week, Sunday first
function perWeekday(days, mine) {
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const day of days) out[noon(day).getUTCDay()] += mine.days[day][1];
  return out;
}

async function wrappedRoute({ res, key, me }) {
  const today = dayOf(Date.now()),
    now = halfOf(today),
    info = halfInfo(String(key || now));
  if (!info) return send(res, 400, { error: 'Unknown period' });
  const mine = activityOf(me.email, info),
    days = Object.keys(mine.days).sort(),
    everyone = Object.keys(db.act)
      .filter((e) => db.users[e])
      .map((e) => activityOf(e, info))
      .filter((act) => act.mins > 0);
  // the periods you can choose: this one, and every one you did something in
  const halves = new Set([now]);
  for (const perDay of Object.values(db.act[me.email] || {}))
    for (const day of Object.keys(perDay)) halves.add(halfOf(day));
  const fewer = everyone.filter((act) => act.mins < mine.mins).length;
  return send(res, 200, {
    half: info.id,
    label: info.label,
    start: info.start,
    end: info.end,
    final: today > info.end,
    halves: [...halves].sort().reverse(),
    total: {
      chars: mine.chars,
      words: Math.round(mine.chars / 6),
      minutes: mine.mins,
      reading: mine.read,
      days: days.length,
    },
    busiest: busiestDay(days, mine),
    streak: longestStreak(days),
    weekday: perWeekday(days, mine),
    projects: topProjects(mine),
    languages: topLanguages(mine),
    packages: topPackages(mine, everyone),
    users: everyone.length,
    // how many percent of the others you spent more time than (with only a few people it says
    // nothing)
    percentile:
      everyone.length >= 5 && mine.mins > 0 ? Math.round((100 * fewer) / everyone.length) : null,
  });
}

module.exports = { wrappedRoute };
