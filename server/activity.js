/*
 * Activity statistics for Wrapped and the team heatmap: per person, per
 * project and per day, how many characters were typed and for how many
 * minutes.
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
const lastMin = new Map();
let actDirty = false;
function record(email, docId, chars) {
  if (!email || !db.users[email] || !(chars > 0)) return;
  const now = Date.now(),
    day = dayOf(now),
    a = db.act[email] || (db.act[email] = {}),
    dd = a[docId] || (a[docId] = {}),
    e = dd[day] || (dd[day] = [0, 0]);
  e[0] += Math.min(chars, 2000);
  const k = email + '|' + docId,
    b = Math.floor(now / 6e4);
  if (lastMin.get(k) !== b) {
    lastMin.set(k, b);
    e[1]++;
  }
  actDirty = true;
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
  lastMin.clear();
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

module.exports = { dayOf, record, saveActivityNow };
