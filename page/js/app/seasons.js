/*
 * A little decoration on your own picture at the top right: a Santa hat in
 * December, a party hat at New Year, bunny ears at Easter and a pumpkin at
 * Halloween. One small drawing that never
 * moves, and nothing at all the rest of the year. (The places are in
 * css/finishing-touches.css.)
 */

// Easter Sunday of a year, as [month, day] (the usual Gregorian rule)
function easterOf(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30,
    e = (32 + 2 * (b % 4) + 2 * (c >> 2) - d - (c % 4)) % 7,
    m = Math.floor((a + 11 * d + 22 * e) / 451),
    n = d + e - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}
// 'christmas', 'newyear', 'easter', 'halloween' or '' on a day
function seasonOf(day) {
  const m = day.getMonth() + 1,
    d = day.getDate();
  if ((m === 12 && d === 31) || (m === 1 && d <= 6)) return 'newyear';
  if (m === 12) return 'christmas';
  if (m === 10 && d >= 24) return 'halloween';
  // from Palm Sunday to Easter Monday
  const y = day.getFullYear(),
    [em, ed] = easterOf(y),
    away = Math.round((new Date(y, m - 1, d) - new Date(y, em - 1, ed)) / 864e5);
  return away >= -7 && away <= 1 ? 'easter' : '';
}
const SEASON_ART = {
  christmas:
    '<svg viewBox="0 0 28 24"><path fill="#d42b35" d="M4 18C5 9 10 3 17 3c4 0 7 4 8 9h-4c1 2 1 4 ' +
    '1 6z"/><path fill="#a81d27" d="M18 9c2 1 3 2 3 3 1 2 1 4 1 6h-3c0-4 0-6-1-9z"/>' +
    '<g fill="#fff" stroke="#c3c9d6" stroke-width=".8"><rect x="2" y="16.5" width="22" ' +
    'height="5.5" rx="2.75"/><circle cx="24" cy="12.5" r="3"/></g></svg>',
  newyear:
    '<svg viewBox="0 0 24 26"><path fill="#6c5cf0" stroke="#4a3cc4" stroke-width=".8" ' +
    'd="M12 5l8 17c-4 2.5-12 2.5-16 0z"/><path fill="none" stroke="#ffd447" stroke-width="2.2" ' +
    'd="M9.3 11c2 1 4 .8 5.8-.6M6.8 16.5c3 1.5 7.5 1.3 10.7-.4"/><g fill="#ff6fa5">' +
    '<circle cx="9" cy="20.5" r="1.2"/><circle cx="14.5" cy="20" r="1.2"/></g>' +
    '<circle cx="12" cy="4.5" r="3" fill="#ffd447" stroke="#d9a514" stroke-width=".8"/></svg>',
  halloween:
    '<svg viewBox="0 0 24 22"><path fill="none" stroke="#4d7c2a" stroke-width="2.4" ' +
    'stroke-linecap="round" d="M12 6c0-2 1-3 2.5-4"/><g fill="#f07f13" stroke="#b9570a" ' +
    'stroke-width=".9"><ellipse cx="7" cy="13.5" rx="5.5" ry="7"/><ellipse cx="17" cy="13.5" ' +
    'rx="5.5" ry="7"/><ellipse cx="12" cy="13.5" rx="5.5" ry="7.5"/></g><path fill="#3b1d05" ' +
    'd="m6.5 12.5 2-3 2 3zM13.5 12.5l2-3 2 3zM6 15h12c-1 3-3 4-6 4s-5-1-6-4z"/></svg>',
  easter:
    '<svg viewBox="0 0 30 22"><g stroke="#b9a7ab" stroke-width=".9"><path fill="#fff" ' +
    'd="M12 21C6 17 3 9 5 3c1-3 4-2 5 0 3 5 4 11 4 18zM18 21c6-4 9-12 7-18-1-3-4-2-5 0-3 5-4 ' +
    '11-4 18z"/>' +
    '</g><path fill="#f7aebd" d="M12 18C8 14 6 8 7 5c.4-1 1.3-.8 1.8 0 2 4 3 8 3.2 13zM18 ' +
    '18c4-4 6-10 ' +
    '5-13-.4-1-1.3-.8-1.8 0-2 4-3 8-3.2 13z"/></svg>',
};
// for the account button; `day` is today
function seasonHtml(day) {
  const s = seasonOf(day);
  return s ? `<span class="season ${s}" aria-hidden="true">${SEASON_ART[s]}</span>` : '';
}
