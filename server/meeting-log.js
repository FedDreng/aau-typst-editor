/*
 * The meeting log as a Typst file: every meeting in a workspace that has
 * something written down, oldest first, ready to include in a report.
 *
 * A meeting is an event in the workspace's calendar. What was said is in its
 * `log` and the agenda in its `desc`. A meeting that repeats has them for each
 * day instead: `log:2026-01-12` and `ag:2026-01-12`; a day without an agenda of
 * its own has the one in `desc`. (The page's side is js/workspace/meetings.js.)
 */

const FILE = 'meeting-log.typ',
  MARK = '// Made by the meeting log (Calendar, Meetings).',
  HEAD =
    MARK +
    '\n// It is written again when a meeting changes, so change the text there, not here.\n' +
    '#let t(en, da) = context if text.lang == "da" { da } else { en }\n';

const has = (s) => !!String(s || '').trim();

/* ---- the little Markdown of the workspace (wsMd in js/workspace/ui.js) as Typst ---- */
const plain = (s) => s.replace(/[\\#$*_`<>@[\]~/]/g, '\\$&').replace(/^([=+-]|\d+\.)/, dot);
// ("1." becomes "1\.", "=" becomes "\=")
const dot = (m) => (m.length > 1 ? m.slice(0, -1) + '\\.' : '\\' + m);
const str = (s) => JSON.stringify(s);
const INLINE = new RegExp(
  [
    '`([^`\\n]+)`',
    '\\*\\*([^*\\n]+)\\*\\*',
    '\\*([^*\\n]+)\\*',
    '(?<![^\\s(])_([^_\\n]+)_(?=[\\s).,;:!?]|$)',
    '(https?:\\/\\/[^\\s<]+[^\\s<.,;:!?)\\]])',
  ].join('|'),
  'g',
);
// (the ; ends the command, so that a dot or bracket after it stays text)
function inline(s) {
  let out = '',
    at = 0;
  for (const m of s.matchAll(INLINE)) {
    out += plain(s.slice(at, m.index));
    at = m.index + m[0].length;
    const [, code, bold, it1, it2, url] = m;
    if (code) out += `#raw(${str(code)});`;
    else if (url) out += `#link(${str(url)});`;
    else out += bold ? `#strong[${plain(bold)}];` : `#emph[${plain(it1 || it2)}];`;
  }
  return out + (at ? plain(' ' + s.slice(at)).slice(1) : plain(s));
}
function toTypst(md) {
  const out = [],
    levels = []; // how far each open list is indented
  let was = ''; // what the line before was: 'li', 'p' or ''
  // (control characters would end up in the report as boxes)
  const src = String(md || '').replace(/\r\n?/g, '\n');
  for (const raw of src.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').split('\n')) {
    const ln = raw.replace(/\t/g, '  ').trimEnd(),
      li = /^(\s*)([-*]|\d{1,3}[.)])\s+(.*)$/.exec(ln),
      h = /^#{1,3}\s+(.*)$/.exec(ln);
    if (li) {
      const ind = li[1].length;
      if (was !== 'li') levels.length = 0;
      while (levels.length && levels[levels.length - 1] > ind) levels.pop();
      if (!levels.length || levels[levels.length - 1] < ind) levels.push(ind);
      if (was === 'p') out.push('');
      const mark = /\d/.test(li[2]) ? parseInt(li[2], 10) + '.' : '-';
      // (four spaces, as a numbered item's text starts further in)
      out.push('    '.repeat(levels.length - 1) + mark + ' ' + inline(li[3]));
      was = 'li';
    } else if (!ln.trim()) {
      out.push('');
      was = '';
    } else if (h) {
      out.push('', `#strong[${inline(h[1])}]`, '');
      was = '';
    } else {
      if (was === 'li') out.push('');
      if (was === 'p') out[out.length - 1] += ' \\';
      out.push(inline(ln.trim()));
      was = 'p';
    }
  }
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ---- the meetings ---- */
// [{ day, time, title, loc, agenda, log }], oldest first; `today`: 'YYYY-MM-DD'
function meetings(items, today) {
  const out = [];
  for (const it of items) {
    if (it.k !== 'ev') continue;
    const start = String(it.start || ''),
      clock = (s) => (/T(\d\d:\d\d)/.exec(String(s || '')) || [, ''])[1],
      from = it.allday ? '' : clock(start),
      to = it.allday ? '' : clock(it.end),
      add = (day, agenda, log) => {
        if (!/^\d{4}-\d\d-\d\d$/.test(day)) return;
        // an agenda alone counts once the day has come, and only for a meeting
        if (!has(log) && !(it.ek === 'meeting' && has(agenda) && day <= today)) return;
        const time = from + (to && to !== from ? '–' + to : '');
        out.push({ day, time, title: it.title || '', loc: it.loc || '', agenda, log });
      };
    if (!(it.rr && it.rr.f)) add(start.slice(0, 10), it.desc, it.log);
    const days = new Set();
    for (const k in it) if (/^(log|ag):/.test(k) && has(it[k])) days.add(k.replace(/^\w+:/, ''));
    for (const d of days) {
      const own = it['ag:' + d];
      add(d, own == null ? it.desc : own, it['log:' + d]);
    }
  }
  const key = (m) => m.day + m.time + m.title;
  return out.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

const longDay = (day, lang) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString(lang, {
    ...{ day: 'numeric', month: 'long', year: 'numeric' },
    timeZone: 'UTC',
  });
const line = (s) => plain(' ' + String(s).replace(/\s+/g, ' ').trim()).slice(1);
function logFile(items, today) {
  const both = (en, da) => `#t[${en}][${da}]`,
    part = (en, da, md) => (has(md) ? `\n${both(`*${en}*`, `*${da}*`)}\n\n${toTypst(md)}\n` : '');
  return (
    HEAD +
    meetings(items, today)
      .map(
        (m) =>
          `\n== ${line(m.title) || both('Meeting', 'Møde')}, ` +
          `${both(longDay(m.day, 'en-GB'), longDay(m.day, 'da-DK').replace('.', '\\.'))}\n` +
          (m.time || has(m.loc) ? `\n${[m.time, line(m.loc)].filter(Boolean).join(', ')}\n` : '') +
          part('Agenda', 'Dagsorden', m.agenda) +
          part('What was said', 'Referat', m.log),
      )
      .join('')
  );
}

module.exports = { FILE, logFile, MARK, meetings, toTypst };
