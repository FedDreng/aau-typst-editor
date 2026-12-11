'use strict';
/* Shared by the browser (included into the page by page/js/workspace/wslib.js) and the server (the
   calendar feed):
   dates as 'YYYY-MM-DD' / 'YYYY-MM-DDTHH:mm' strings in "wall clock" time, recurrence, and the .ics
   builder. */
const p2 = (n) => String(n).padStart(2, '0');
const num = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : NaN;
};
const str = (n) => {
  const d = new Date(n * 864e5);
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
};
const fromDate = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const today = () => fromDate(new Date());
const add = (s, n) => str(num(s) + n);
const diff = (a, b) => num(b) - num(a);
const dow = (s) => (new Date(num(s) * 864e5).getUTCDay() + 6) % 7; // Monday = 0
const weekStart = (s) => add(s, -dow(s));
const day = (s) => String(s || '').slice(0, 10);
const time = (s) => (String(s || '').length > 10 ? s.slice(11, 16) : '');
const mins = (s) => {
  const t = time(s);
  return t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0;
};
const mk = (d, m) => d + 'T' + p2(Math.floor(m / 60)) + ':' + p2(m % 60);
const addMonths = (s, n) => {
  const y = +s.slice(0, 4),
    m = +s.slice(5, 7) - 1,
    d = +s.slice(8, 10),
    t = m + n,
    yy = y + Math.floor(t / 12),
    mm = ((t % 12) + 12) % 12,
    dim = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return yy + '-' + p2(mm + 1) + '-' + p2(Math.min(d, dim));
};
const isoWeek = (s) => {
  const th = num(s) - dow(s) + 3,
    ty = new Date(th * 864e5).getUTCFullYear(),
    j4 = Date.UTC(ty, 0, 4) / 864e5,
    w1 = j4 - ((new Date(j4 * 864e5).getUTCDay() + 6) % 7);
  return Math.floor((th - w1) / 7) + 1;
};
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(num(s)) && str(num(s)) === s;
const WD = {
  p2,
  num,
  str,
  fromDate,
  today,
  add,
  diff,
  dow,
  weekStart,
  day,
  time,
  mins,
  mk,
  addMonths,
  isoWeek,
  validDay,
};

/* the days an item covers: tasks run from start to due, milestones sit on one day */
function spanOf(it) {
  if (!it) return null;
  let s = it.k === 'ms' ? it.due || it.start : it.start || it.due,
    e = it.k === 'ms' ? s : it.due || it.start;
  if (!validDay(s) || !validDay(e)) return null;
  if (num(e) < num(s)) {
    const x = s;
    s = e;
    e = x;
  }
  return { s, e };
}

/* events can repeat; this lists the occurrences that touch the days f..t (day numbers) */
function expandEvent(ev, f, t, out) {
  if (!ev || !ev.start) return;
  const sd = day(ev.start),
    sn = num(sd);
  if (isNaN(sn)) return;
  const allday = !!ev.allday || ev.start.length <= 10;
  let en = num(day(ev.end || ev.start));
  if (isNaN(en) || en < sn) en = sn;
  const sm = allday ? 0 : mins(ev.start),
    em = allday ? 0 : mins(ev.end && ev.end.length > 10 ? ev.end : ev.start);
  let durMin = allday ? 0 : (en - sn) * 1440 + em - sm;
  if (durMin < 0) durMin = 0;
  const durDays = en - sn,
    rec = !!(ev.rr && ev.rr.f);
  const place = (dn) => {
    const ds = str(dn);
    let s, e, last;
    if (allday) {
      s = ds;
      last = dn + durDays;
      e = str(last);
    } else {
      const tot = dn * 1440 + sm + durMin;
      last = Math.floor(tot / 1440);
      e = mk(str(last), tot - last * 1440);
      s = mk(ds, sm);
    }
    if (last < f || dn > t) return;
    out.push({
      key: ev.id + (rec ? '@' + ds : ''),
      id: ev.id,
      rid: rec ? ds : null,
      k: 'ev',
      s,
      e,
      allday,
      title: ev.title || '',
      item: ev,
    });
  };
  if (!rec) {
    place(sn);
    return;
  }
  const rr = ev.rr,
    until = validDay(rr.u) ? num(rr.u) : Infinity,
    ex = new Set(rr.x || []),
    lim = f - durDays,
    ok = (dn) => dn >= sn && dn <= until && !ex.has(str(dn));
  let guard = 0;
  if (rr.f === 'd') {
    for (let dn = Math.max(sn, lim); dn <= t && dn <= until && guard++ < 4000; dn++)
      if (ok(dn)) place(dn);
  } else if (rr.f === 'w' || rr.f === '2w') {
    const step = rr.f === 'w' ? 7 : 14,
      wds = (rr.d && rr.d.length ? [...rr.d] : [dow(sd)])
        .map(Number)
        .filter((x) => x >= 0 && x <= 6)
        .sort((a, b) => a - b),
      w0 = sn - dow(sd);
    for (let k = Math.max(0, Math.floor((lim - w0) / step) - 1); guard++ < 4000; k++) {
      const ws = w0 + k * step;
      if (ws > t || ws > until) break;
      for (const w of wds) {
        const dn = ws + w;
        if (ok(dn) && dn + durDays >= f && dn <= t) place(dn);
      }
    }
  } else if (rr.f === 'm' || rr.f === 'y') {
    const mul = rr.f === 'y' ? 12 : 1;
    for (let k = 0; guard++ < 1500; k++) {
      const dn = num(addMonths(sd, k * mul));
      if (dn > t || dn > until) break;
      if (dn + durDays >= f && ok(dn)) place(dn);
    }
  }
}

/* everything that shows up on a calendar between two days (inclusive) */
function occurrences(items, from, to) {
  const f = num(from),
    t = num(to),
    out = [];
  for (const it of items) {
    if (!it) continue;
    if (it.k === 'ev') {
      expandEvent(it, f, t, out);
      continue;
    }
    if (it.k !== 'task' && it.k !== 'ms') continue;
    const sp = spanOf(it);
    if (!sp) continue;
    if (num(sp.e) < f || num(sp.s) > t) continue;
    out.push({
      key: it.id,
      id: it.id,
      rid: null,
      k: it.k,
      s: sp.s,
      e: sp.e,
      allday: true,
      title: it.title || '',
      item: it,
      done: !!it.done,
    });
  }
  out.sort((a, b) =>
    a.s < b.s ? -1 : a.s > b.s ? 1 : (a.title || '').localeCompare(b.title || ''),
  );
  return out;
}

/* ---- time zones: a wall clock time in a zone -> a UTC instant ---- */
function zoneOffset(ms, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const o = {};
    for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
    return (
      Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour === 24 ? 0 : +o.hour, +o.minute, +o.second) -
      Math.floor(ms / 1000) * 1000
    );
  } catch {
    return 0;
  }
}
function localToUtc(s, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  let t = guess - zoneOffset(guess, tz);
  const o2 = zoneOffset(t, tz);
  t = guess - o2;
  return t;
}
const validZone = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/* ---- iCalendar (.ics) ---- */
const icsText = (s) =>
  String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
function fold(line) {
  const enc = new TextEncoder();
  let out = '',
    cur = 0,
    first = true;
  for (const ch of line) {
    const n = enc.encode(ch).length,
      lim = first ? 75 : 74;
    if (cur + n > lim) {
      out += '\r\n ';
      cur = 0;
      first = false;
    }
    out += ch;
    cur += n;
  }
  return out;
}
const utcStamp = (ms) => {
  const d = new Date(ms);
  return (
    d.getUTCFullYear() +
    p2(d.getUTCMonth() + 1) +
    p2(d.getUTCDate()) +
    'T' +
    p2(d.getUTCHours()) +
    p2(d.getUTCMinutes()) +
    p2(d.getUTCSeconds()) +
    'Z'
  );
};
const dateOnly = (s) => s.replace(/-/g, '');
const PRI = ['', 'Low', 'Medium', 'High', 'Urgent'],
  EVK = { lecture: 'Lecture', exam: 'Exam', meeting: 'Meeting', other: 'Event' };
function buildIcs(o) {
  const L = [],
    push = (s) => L.push(fold(s)),
    now = o.now || Date.now(),
    tz = validZone(o.tz) ? o.tz : 'UTC',
    host = o.host || 'aau-typst-editor';
  const from = add(fromDate(new Date(now)), -120),
    to = add(fromDate(new Date(now)), 540);
  const cols = new Map((o.cols || []).map((c) => [c.id, c.n]));
  push('BEGIN:VCALENDAR');
  push('VERSION:2.0');
  push('PRODID:-//AAU Typst Editor//Workspace//EN');
  push('CALSCALE:GREGORIAN');
  push('METHOD:PUBLISH');
  push('X-WR-CALNAME:' + icsText(o.name || 'Workspace'));
  push('X-WR-CALDESC:' + icsText('Deadlines, milestones and events from the workspace'));
  push('X-WR-TIMEZONE:' + tz);
  push('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
  push('X-PUBLISHED-TTL:PT1H');
  let n = 0;
  for (const e of occurrences(o.items || [], from, to)) {
    if (n++ > 6000) break;
    const it = e.item || {},
      desc = [];
    let sum = e.title || '(untitled)',
      cat = '';
    if (e.k === 'task') {
      cat = 'Task';
      if (e.done) sum = '\u2713 ' + sum;
      desc.push(
        'Task' +
          (cols.get(it.col) ? ' \u00b7 ' + cols.get(it.col) : '') +
          (PRI[it.pri | 0] ? ' \u00b7 ' + PRI[it.pri | 0] + ' priority' : '') +
          ((it.prog | 0) > 0 && !e.done ? ' \u00b7 ' + (it.prog | 0) + '% done' : ''),
      );
    } else if (e.k === 'ms') {
      cat = 'Milestone';
      sum = '\u25c6 ' + sum;
      desc.push('Milestone');
    } else {
      cat = EVK[it.ek] || 'Event';
    }
    if (it.loc) desc.push('Where: ' + it.loc);
    if (it.desc) desc.push(String(it.desc).slice(0, 600));
    if (o.link) desc.push('Open in the workspace: ' + o.link);
    push('BEGIN:VEVENT');
    push('UID:' + e.key + '@' + host);
    push('DTSTAMP:' + utcStamp(now));
    if (e.allday) {
      push('DTSTART;VALUE=DATE:' + dateOnly(e.s));
      push('DTEND;VALUE=DATE:' + dateOnly(add(e.e.slice(0, 10), 1)));
    } else {
      const a = localToUtc(e.s, tz);
      let b = localToUtc(e.e, tz);
      if (!(b > a)) b = a + 36e5;
      push('DTSTART:' + utcStamp(a));
      push('DTEND:' + utcStamp(b));
    }
    push('SUMMARY:' + icsText(sum));
    if (desc.length) push('DESCRIPTION:' + icsText(desc.join('\n')));
    if (it.loc) push('LOCATION:' + icsText(it.loc));
    if (cat) push('CATEGORIES:' + icsText(cat));
    if (o.link) push('URL:' + o.link);
    push('TRANSP:' + (e.k === 'ev' ? 'OPAQUE' : 'TRANSPARENT'));
    push('STATUS:CONFIRMED');
    push('END:VEVENT');
  }
  push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}

/* How long a text is, the way the editor's word count and the Stats tab count it: comments, set and
   show rules and markup are left out. chars counts spaces too (one between words), as AAU's normal
   page of 2400 characters does. */
function countText(src) {
  const t = String(src || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(
      /^\s*#(import|set|show|let|include|pagebreak|bibliography|outline|counter|context)\b.*$/gm,
      ' ',
    )
    .replace(/#[A-Za-z_][\w.-]*/g, ' ')
    .replace(/[=*_`$#\\\[\]]/g, ' ');
  const words = (t.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length,
    flat = t.replace(/\s+/g, ' ').trim();
  return { words, chars: flat.length, nospace: flat.replace(/\s/g, '').length };
}

module.exports = {
  countText,
  WD,
  spanOf,
  expandEvent,
  occurrences,
  localToUtc,
  validZone,
  buildIcs,
  PRI,
  EVK,
};
