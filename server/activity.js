/*
 * Activity statistics for Wrapped and the team heatmap. `db.act` holds, per
 * person, per project and per day: [characters typed, minutes typed, minutes
 * read]. A minute counts as read when somebody was busy in the project without
 * typing (scrolling, clicking: page/js/editor/reading-time.js). The third
 * number is missing on days from before reading was counted. Only your own
 * Wrapped shows it: teammates see what was typed.
 */

const { STATS_TZ } = require('./config.js');
const { db, save } = require('./store.js');

let dayFmt;
try {
  dayFmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: STATS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  dayFmt.format(0);
} catch {
  dayFmt = { format: (t) => new Date(t).toISOString().slice(0, 10) };
}
let dayCache = [0, ''];
const dayOf = (t) => {
  const k = Math.floor(t / 6e4);
  if (dayCache[0] !== k) dayCache = [k, dayFmt.format(t)];
  return dayCache[1];
};
let actDirty = false;
// the numbers of today for one person in one project
function todayOf(email, docId) {
  const day = dayOf(Date.now()),
    a = db.act[email] || (db.act[email] = {}),
    dd = a[docId] || (a[docId] = {});
  return dd[day] || (dd[day] = [0, 0, 0]);
}

const TYPED = 1,
  READ = 2; // their places in the numbers of a day
const lastMin = new Map(); // person and project → the last minute counted: { min, as }
// Counts this minute once, as typed or as read. Typing wins: a minute that was already counted as
// read becomes a typed one.
function countMinute(email, docId, as) {
  const k = email + '|' + docId,
    min = Math.floor(Date.now() / 6e4),
    last = lastMin.get(k),
    counted = last && last.min === min;
  if (counted && (last.as === as || as === READ)) return;
  const e = todayOf(email, docId);
  if (counted) e[last.as]--;
  e[as] = (e[as] || 0) + 1;
  lastMin.set(k, { min, as });
  actDirty = true;
}
function record(email, docId, chars) {
  if (!email || !db.users[email] || !(chars > 0)) return;
  todayOf(email, docId)[0] += Math.min(chars, 2000);
  countMinute(email, docId, TYPED);
  actDirty = true;
}
function recordReading(email, docId) {
  if (email && db.users[email]) countMinute(email, docId, READ);
}
setInterval(() => {
  const cut = dayOf(Date.now() - 400 * 864e5);
  let ch = false;
  for (const a of Object.values(db.act))
    for (const [id, dd] of Object.entries(a)) {
      for (const day of Object.keys(dd))
        if (day < cut) {
          delete dd[day];
          ch = true;
        }
      if (!Object.keys(dd).length) delete a[id];
    }
  if (ch) save();
}, 36e5).unref();
setInterval(() => {
  // (not the minute that is still going on: it would be counted twice)
  const min = Math.floor(Date.now() / 6e4);
  for (const [k, last] of lastMin) if (last.min < min) lastMin.delete(k);
  if (actDirty) {
    actDirty = false;
    save();
  }
}, 6e4).unref();
// when the server stops: write the last minute of activity too
function saveActivityNow() {
  if (actDirty) {
    actDirty = false;
    save();
  }
}

module.exports = { dayOf, record, recordReading, saveActivityNow };
