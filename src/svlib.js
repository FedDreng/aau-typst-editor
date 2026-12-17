'use strict';
/* Shared by the browser (included into the page by page/js/surveys/svlib.js) and the server: survey
   questions, checking answers, summaries, CSV and the Typst data file.
   Everything that arrives from respondents is untrusted: it is checked against the questions here
   before anything is stored. */
const TYPES = ['short', 'long', 'choice', 'multi', 'drop', 'scale', 'number', 'date', 'section'];
const TYPE_NAMES = {
  short: 'Short answer',
  long: 'Paragraph',
  choice: 'Multiple choice',
  multi: 'Checkboxes',
  drop: 'Dropdown',
  scale: 'Scale',
  number: 'Number',
  date: 'Date',
  section: 'Heading',
};
const LIM = {
  q: 100,
  opts: 60,
  optLen: 150,
  title: 300,
  desc: 800,
  short: 500,
  long: 5000,
  other: 200,
  resp: 48000,
  svTitle: 120,
  svDesc: 3000,
  thanks: 600,
  maxResp: 10000,
  mins: 600, // the longest estimated time, in minutes
  perProject: 20,
};
const clip = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g, '')
    .slice(0, n);
const clip1 = (s, n) => clip(s, n).replace(/\s+/g, ' ').trim();
const numOrNull = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : null;
};
const isId = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s);

/* a question record (as stored in the project) -> a clean one, or null */
function cleanQ(o) {
  if (!o || typeof o !== 'object') return null;
  const type = TYPES.includes(o.type) ? o.type : 'short';
  const q = {
    id: String(o.id || ''),
    type,
    title: clip(o.title, LIM.title).trim(),
    desc: clip(o.desc, LIM.desc).trim(),
    req: !!o.req && type !== 'section',
    ord: Number.isFinite(+o.ord) ? +o.ord : 0,
    key: clip1(o.key, 40),
  };
  if (type === 'choice' || type === 'multi' || type === 'drop') {
    const seen = new Set();
    q.opts = [];
    for (const x of Array.isArray(o.opts) ? o.opts : []) {
      const t = clip1(x, LIM.optLen);
      if (t && !seen.has(t) && q.opts.length < LIM.opts) {
        seen.add(t);
        q.opts.push(t);
      }
    }
    q.other = !!o.other && type !== 'drop';
    q.shuffle = !!o.shuffle;
    if (type === 'multi') {
      const m = Math.floor(+o.maxsel);
      q.maxsel = m > 0 && m <= LIM.opts ? m : 0;
    }
  }
  if (type === 'scale') {
    const lo = Math.floor(+o.lo) === 0 ? 0 : 1;
    let hi = Math.floor(+o.hi);
    hi = hi >= 2 && hi <= 10 ? hi : 5;
    if (hi <= lo) hi = lo + 1;
    q.lo = lo;
    q.hi = hi;
    q.lmin = clip1(o.lmin, 60);
    q.lmax = clip1(o.lmax, 60);
  }
  if (type === 'number') {
    q.nmin = numOrNull(o.nmin);
    q.nmax = numOrNull(o.nmax);
    q.int = !!o.int;
  }
  return q;
}
/* every question record of a project -> the clean, ordered questions of one survey */
function questionsOf(sid, recs) {
  const out = [];
  for (const r of recs || []) {
    if (!r || r.sv !== sid) continue;
    const q = cleanQ(r);
    if (q && q.id) out.push(q);
  }
  out.sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out.slice(0, LIM.q);
}
const shortT = (q) => {
  const t = (q.title || 'This question').replace(/\s+/g, ' ');
  return t.length > 70 ? t.slice(0, 67) + '…' : t;
};
const validDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2100) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
/* one choice: a listed option (string) or, when the question has "Other", {o:'free text'} */
function oneOpt(q, v) {
  if (typeof v === 'string') return q.opts.includes(v) ? v : false;
  if (v && typeof v === 'object' && !Array.isArray(v) && q.other && typeof v.o === 'string') {
    const t = clip1(v.o, LIM.other);
    return t ? { o: t } : false;
  }
  return false;
}
/* check what a respondent sent against the questions. -> {ok:true,a:{qid:value}} or
   {ok:false,error,qid} */
function checkAnswers(qs, a) {
  const out = {};
  a = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  for (const q of qs) {
    if (q.type === 'section') continue;
    let v = a[q.id];
    const empty =
      v == null ||
      v === '' ||
      (Array.isArray(v) && !v.length) ||
      (typeof v === 'string' && !v.trim());
    const need = { ok: false, qid: q.id, error: 'Please answer “' + shortT(q) + '”.' };
    if (empty) {
      if (q.req) return need;
      continue;
    }
    const bad = (m) => ({ ok: false, qid: q.id, error: m + ' (“' + shortT(q) + '”).' });
    if (q.type === 'short' || q.type === 'long') {
      if (typeof v !== 'string') return bad('That answer is not text');
      v = clip(v, q.type === 'short' ? LIM.short : LIM.long).replace(/\r\n?/g, '\n');
      if (q.type === 'short') v = v.replace(/\s*\n+\s*/g, ' ');
      v = v.trim();
      if (!v) {
        if (q.req) return need;
        continue;
      }
      out[q.id] = v;
    } else if (q.type === 'choice' || q.type === 'drop') {
      const r = oneOpt(q, v);
      if (r === false) return bad('Choose one of the options');
      out[q.id] = r;
    } else if (q.type === 'multi') {
      if (!Array.isArray(v) || v.length > LIM.opts + 1) return bad('Choose from the options');
      const seen = new Set(),
        L = [];
      for (const x of v) {
        const r = oneOpt(q, x);
        if (r === false) return bad('Choose from the options');
        const k = typeof r === 'string' ? 's:' + r : 'o';
        if (seen.has(k)) continue;
        seen.add(k);
        L.push(r);
      }
      if (!L.length) {
        if (q.req) return need;
        continue;
      }
      if (q.maxsel && L.length > q.maxsel) return bad('Choose at most ' + q.maxsel);
      out[q.id] = L;
    } else if (q.type === 'scale') {
      const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
      if (!Number.isInteger(n) || n < q.lo || n > q.hi)
        return bad('Pick a value from ' + q.lo + ' to ' + q.hi);
      out[q.id] = n;
    } else if (q.type === 'number') {
      const n =
        typeof v === 'number'
          ? v
          : typeof v === 'string'
            ? Number(v.trim().replace(',', '.'))
            : NaN;
      if (!Number.isFinite(n) || Math.abs(n) > 1e12) return bad('Enter a number');
      if (q.int && !Number.isInteger(n)) return bad('Enter a whole number');
      if (q.nmin != null && n < q.nmin) return bad('The number must be at least ' + q.nmin);
      if (q.nmax != null && n > q.nmax) return bad('The number must be at most ' + q.nmax);
      out[q.id] = n;
    } else if (q.type === 'date') {
      if (!validDate(v)) return bad('Enter a date');
      out[q.id] = v;
    }
  }
  const size = JSON.stringify(out).length;
  if (size > LIM.resp) return { ok: false, error: 'That response is too long.' };
  return { ok: true, a: out };
}

/* ---------- summaries ---------- */
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sd = (a) => {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1));
};
const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
const niceNum = (n) => {
  const s = String(Math.round(n * 1000) / 1000);
  return s;
};
function histogram(vals, isInt) {
  if (!vals.length) return [];
  const lo = Math.min(...vals),
    hi = Math.max(...vals);
  if (lo === hi) return [{ from: lo, to: hi, n: vals.length, label: niceNum(lo) }];
  const distinct = new Set(vals).size;
  if (isInt && hi - lo <= 11) {
    const b = [];
    for (let v = lo; v <= hi; v++) b.push({ from: v, to: v, n: 0, label: String(v) });
    for (const x of vals) b[x - lo].n++;
    return b;
  }
  const k = Math.min(10, Math.max(3, Math.ceil(Math.log2(vals.length) + 1)), Math.max(2, distinct));
  const w = (hi - lo) / k,
    b = [];
  for (let i = 0; i < k; i++) {
    const f = lo + i * w,
      t = i === k - 1 ? hi : lo + (i + 1) * w;
    b.push({ from: f, to: t, n: 0, label: niceNum(f) + '–' + niceNum(t) });
  }
  for (const x of vals) {
    let i = Math.min(k - 1, Math.floor((x - lo) / w));
    if (i < 0) i = 0;
    b[i].n++;
  }
  return b;
}
/* qs: clean questions; rs: responses [{id,t,a:{qid:value}}]. -> one summary per question that takes
   an answer */
function summarize(qs, rs) {
  const out = [];
  for (const q of qs) {
    if (q.type === 'section') continue;
    const vals = [];
    for (const r of rs) {
      const v = r && r.a ? r.a[q.id] : undefined;
      if (v !== undefined && v !== null) vals.push(v);
    }
    const s = {
      id: q.id,
      type: q.type,
      title: q.title,
      n: vals.length,
      total: rs.length,
      req: q.req,
    };
    if (q.type === 'choice' || q.type === 'drop' || q.type === 'multi') {
      s.options = q.opts.slice();
      s.counts = q.opts.map(() => 0);
      s.other = [];
      const idx = new Map(q.opts.map((o, i) => [o, i]));
      for (const v of vals)
        for (const x of q.type === 'multi' ? (Array.isArray(v) ? v : []) : [v]) {
          if (typeof x === 'string') {
            let i = idx.get(x);
            if (i == null) {
              i = s.options.length;
              s.options.push(x);
              s.counts.push(0);
              idx.set(x, i);
              s.stray = (s.stray || 0) + 1;
            }
            s.counts[i]++;
          } else if (x && typeof x.o === 'string') s.other.push(x.o);
        }
    } else if (q.type === 'scale') {
      s.lo = q.lo;
      s.hi = q.hi;
      s.lmin = q.lmin;
      s.lmax = q.lmax;
      s.counts = new Array(q.hi - q.lo + 1).fill(0);
      const nums = [];
      for (const v of vals)
        if (Number.isInteger(v) && v >= q.lo && v <= q.hi) {
          s.counts[v - q.lo]++;
          nums.push(v);
        }
      s.mean = r2(mean(nums));
      s.median = median(nums);
      s.sd = r2(sd(nums));
    } else if (q.type === 'number') {
      const nums = vals.filter((v) => typeof v === 'number' && Number.isFinite(v));
      s.mean = r2(mean(nums));
      s.median = median(nums);
      s.sd = r2(sd(nums));
      s.min = nums.length ? Math.min(...nums) : null;
      s.max = nums.length ? Math.max(...nums) : null;
      s.sum = nums.length ? r2(nums.reduce((a, b) => a + b, 0)) : null;
      s.bins = histogram(nums, nums.every(Number.isInteger));
    } else if (q.type === 'date') {
      const m = new Map();
      for (const v of vals) if (typeof v === 'string') m.set(v, (m.get(v) || 0) + 1);
      s.dates = [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    } else {
      s.answers = vals.filter((v) => typeof v === 'string');
    }
    out.push(s);
  }
  return out;
}

/* ---------- CSV (comma or semicolon). Cells that start with = + - @ are neutralised so a
   spreadsheet never runs an answer as a formula. ---------- */
const csvCell = (v, sep) => {
  let s = v == null ? '' : typeof v === 'number' ? String(v) : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]|;/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
function plain(q, v) {
  if (v == null) return '';
  const one = (x) =>
    typeof x === 'string'
      ? x
      : x && typeof x === 'object' && typeof x.o === 'string'
        ? 'Other: ' + x.o
        : String(x);
  return Array.isArray(v) ? v.map(one).join('; ') : one(v);
}
function csvOf(qs, rs, o) {
  o = o || {};
  const sep = o.sep || ',',
    fmt = o.fmtTime || ((t) => new Date(t).toISOString().replace('T', ' ').slice(0, 19));
  const cols = qs.filter((q) => q.type !== 'section'),
    seen = new Map();
  const head = ['Submitted'].concat(
    cols.map((q) => {
      let t = q.title || 'Question';
      const n = (seen.get(t) || 0) + 1;
      seen.set(t, n);
      return n > 1 ? t + ' (' + n + ')' : t;
    }),
  );
  const lines = [head.map((h) => csvCell(h, sep)).join(sep)];
  for (const r of rs)
    lines.push(
      [fmt(r.t)]
        .concat(cols.map((q) => plain(q, r.a && r.a[q.id])))
        .map((c) => csvCell(c, sep))
        .join(sep),
    );
  return (o.bom === false ? '' : '﻿') + lines.join('\r\n') + '\r\n';
}

/* ---------- the Typst data file ---------- */
const FOLD = {
  æ: 'ae',
  Æ: 'ae',
  ø: 'oe',
  Ø: 'oe',
  å: 'aa',
  Å: 'aa',
  ß: 'ss',
  œ: 'oe',
  đ: 'd',
  ł: 'l',
};
function slug(s, max) {
  let t = String(s || '')
    .replace(/[æÆøØåÅßœđł]/g, (c) => FOLD[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  t = t.slice(0, max || 24).replace(/-+$/, '');
  return t;
}
const RESERVED = new Set([
  'let',
  'set',
  'show',
  'if',
  'else',
  'for',
  'while',
  'break',
  'continue',
  'return',
  'import',
  'include',
  'in',
  'not',
  'and',
  'or',
  'as',
  'context',
  'none',
  'auto',
  'true',
  'false',
]);
/* a short, typeable name for every question: the one the author chose, or the first words of the
   title; always unique */
function assignKeys(qs) {
  const used = new Set(),
    map = new Map();
  let n = 0;
  const mk = (q) => {
    n++;
    let k = slug(q.key, 30) || slug(q.title.split(/\s+/).slice(0, 3).join(' '), 24) || 'q' + n;
    if (/^[0-9]/.test(k)) k = 'q-' + k;
    if (RESERVED.has(k)) k += '-q';
    let u = k,
      i = 2;
    while (used.has(u)) u = k + '-' + i++;
    used.add(u);
    return u;
  };
  for (const q of qs) if (q.type !== 'section') map.set(q.id, mk(q));
  return map;
}
/* a Typst string literal */
function tq(s) {
  s = String(s == null ? '' : s);
  let o = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '\\') o += '\\\\';
    else if (ch === '"') o += '\\"';
    else if (ch === '\n') o += '\\n';
    else if (ch === '\r') o += '\\r';
    else if (ch === '\t') o += '\\t';
    else if (c < 32 || c === 127 || c === 0x2028 || c === 0x2029 || (c >= 0xd800 && c <= 0xdfff))
      o += '\\u{' + c.toString(16) + '}';
    else o += ch;
  }
  return o + '"';
}
const tarr = (a) =>
  a.length === 0 ? '()' : a.length === 1 ? '(' + a[0] + ',)' : '(' + a.join(', ') + ')';
const tnum = (n) => (n == null || !Number.isFinite(n) ? 'none' : String(Math.round(n * 1e6) / 1e6));
/* what the generated file is called */
const dataFileName = (sv) => 'survey-' + (slug(sv.slug || sv.title, 30) || 'data') + '.typ';
/* the name the report uses for the imported data file (an identifier: it cannot start with a digit
   or be a Typst keyword) */
const modName = (sv) => {
  let m = slug(sv.slug || sv.title, 20) || 'survey';
  if (/^[0-9]/.test(m)) m = 's-' + m;
  if (RESERVED.has(m)) m += '-data';
  return m;
};

const TYPST_LIB = `
// ───── Ready-made building blocks (they only read the data above) ─────
#let accent = rgb("#4c6ef5")
#let keys = questions.map(x => x.key)

// The question called \`key\` (you can also pass the question itself).
#let q(key) = {
  if type(key) == dictionary { return key }
  let found = questions.find(x => x.key == key)
  if found == none {
    panic("This survey has no question called “" + str(key) + "”. The questions are: " + if keys.len() > 0 { keys.join(", ") } else { "(none yet)" })
  }
  found
}

// (label, number of answers) for choices, scale values, number ranges and dates.
#let tally(key) = {
  let x = q(key)
  if x.kind in ("choice", "multi", "drop") {
    let rows = x.options.zip(x.counts)
    if x.other.len() > 0 { rows.push(("Other", x.other.len())) }
    rows
  } else if x.kind == "scale" {
    range(x.lo, x.hi + 1).map(v => (str(v), x.counts.at(v - x.lo)))
  } else if x.kind == "number" {
    x.bins.map(b => (b.label, b.n))
  } else if x.kind == "date" {
    x.dates
  } else {
    ()
  }
}

#let percent-of(n, total) = if total > 0 { int(calc.round(100 * n / total)) } else { 0 }

// A horizontal bar chart for one question.
#let bars(key, color: accent, percent: true, sort: false, width: 100%, bar-height: 1.05em, label-width: auto, show-n: true) = {
  let x = q(key)
  let rows = tally(x)
  if sort { rows = rows.sorted(key: r => -r.at(1)) }
  let top = calc.max(1, ..rows.map(r => r.at(1)))
  block(width: width, breakable: false)[
    #grid(
      columns: (label-width, 1fr, auto),
      column-gutter: 0.7em,
      row-gutter: 0.5em,
      align: (right + horizon, left + horizon, left + horizon),
      ..rows.map(r => (
        [#r.at(0)],
        box(width: 100%, height: bar-height, fill: color.lighten(88%), radius: 2pt, clip: true)[
          #rect(width: r.at(1) / top * 100%, height: 100%, fill: color, radius: 2pt)
        ],
        [#r.at(1)#if percent and x.n > 0 [ (#percent-of(r.at(1), x.n)%)]],
      )).flatten()
    )
    #if show-n { text(size: 0.85em, fill: luma(110))[n = #x.n] }
  ]
}

// A table with the answers of one question: option, count, share.
#let table-of(key, percent: true, ..args) = {
  let x = q(key)
  let head = if percent { ([*Answer*], [*Count*], [*Share*]) } else { ([*Answer*], [*Count*]) }
  let body = tally(x).map(r => if percent { ([#r.at(0)], [#r.at(1)], [#percent-of(r.at(1), x.n)%]) } else { ([#r.at(0)], [#r.at(1)]) }).flatten()
  table(
    columns: if percent { (1fr, auto, auto) } else { (1fr, auto) },
    align: (left, right, right),
    ..args,
    table.header(..head),
    ..body,
  )
}

// Mean, median, spread, smallest and largest value of a scale or number question (and how many answered).
#let stats(key) = {
  let x = q(key)
  (n: x.n, mean: x.at("mean", default: none), median: x.at("median", default: none), sd: x.at("sd", default: none), min: x.at("min", default: none), max: x.at("max", default: none), sum: x.at("sum", default: none))
}

// A number written with a fixed number of decimals, for example #survey.fmt(survey.stats("rating").mean).
#let fmt(v, digits: 1) = if v == none { "–" } else { str(calc.round(v, digits: digits)) }

// The written answers of a question as a list of quotes. limit: how many to show.
#let answers(key, limit: none, ..args) = {
  let x = q(key)
  let all = if x.kind in ("short", "long") { x.answers } else { x.other }
  let shown = if limit == none { all } else { all.slice(0, calc.min(limit, all.len())) }
  list(..args, ..shown.map(a => [“#a”]))
}

// One row per question: how many answered and a short summary.
#let overview(..args) = {
  let rows = questions.map(x => {
    let summary = if x.kind in ("choice", "drop", "multi") and x.n > 0 {
      let t = tally(x).sorted(key: r => -r.at(1)).first()
      [Most common: #t.at(0) (#percent-of(t.at(1), x.n)%)]
    } else if x.kind in ("scale", "number") and x.n > 0 {
      [Mean #fmt(x.mean, digits: 2)]
    } else if x.kind in ("short", "long") {
      [#x.answers.len() written answers]
    } else if x.kind == "date" and x.n > 0 {
      let days = x.dates.map(d => d.at(0)).sorted()
      [#days.first() to #days.last()]
    } else { [–] }
    ([#x.title], [#x.n], summary)
  })
  table(
    columns: (1fr, auto, 1.2fr),
    align: (left, right, left),
    ..args,
    table.header([*Question*], [*Answered*], [*Summary*]),
    ..rows.flatten(),
  )
}

// System Usability Scale: the score (0 to 100) of each person who answered all ten statements.
// keys: the ten question keys in order (the SUS template in the Surveys tab names them sus-1 to sus-10).
#let sus-scores(keys: auto) = {
  let ks = if keys == auto { range(1, 11).map(i => "sus-" + str(i)) } else { keys }
  responses.filter(r => ks.all(k => type(r.at(k, default: none)) == int)).map(r => ks.enumerate().map(((i, k)) => if calc.even(i) { r.at(k) - 1 } else { 5 - r.at(k) }).sum() * 2.5)
}
// The average SUS score, or none when nobody has answered all ten statements.
#let sus(keys: auto) = {
  let all = sus-scores(keys: keys)
  if all.len() == 0 { none } else { all.sum() / all.len() }
}

#let cell-text(v) = if v == none { "" } else if type(v) == array { v.map(cell-text).join(", ") } else { str(v) }

// Every response as a table (for an appendix). keys: which questions, in which order.
#let data-table(keys: auto, ..args) = {
  let qs = if keys == auto { questions } else { keys.map(q) }
  table(
    columns: qs.len() + 1,
    ..args,
    table.header([*\\#*], ..qs.map(x => [*#x.title*])),
    ..responses.enumerate().map(((i, r)) => ([#(i + 1)], ..qs.map(x => [#cell-text(r.at(x.key, default: none))]))).flatten(),
  )
}
`;

/* sv: {id,title,slug}; qs: clean questions; rs: responses. o: {at:ms, when:'2026-12-06 13:12',
   raw:true|false} */
function typstFile(sv, qs, rs, o) {
  o = o || {};
  const keys = assignKeys(qs),
    sums = summarize(qs, rs),
    by = new Map(sums.map((s) => [s.id, s]));
  const cols = qs.filter((q) => q.type !== 'section');
  const file = dataFileName(sv),
    mod = modName(sv);
  const first = cols[0] ? keys.get(cols[0].id) : 'question',
    kindOf = cols.map((q) => keys.get(q.id) + ' (' + q.type + ')').join(', ');
  const L = [];
  L.push('// aau-survey: ' + sv.id + ' | n=' + rs.length + ' | at=' + (o.at || 0));
  L.push(
    '// Survey data for “' +
      clip1(sv.title, 100).replace(/[\r\n]/g, ' ') +
      '”, written by the AAU Typst Editor' +
      (o.when ? ' on ' + o.when : '') +
      ' (' +
      rs.length +
      ' response' +
      (rs.length === 1 ? '' : 's') +
      ').',
  );
  L.push(
    '// Do not edit this file by hand: press Reload in the Surveys tab (or the ' +
      'survey button above the preview) and it is rewritten with the newest answers.',
  );
  L.push('//');
  L.push('// Use it in your report:');
  L.push('//   #import "/' + file + '" as ' + mod);
  L.push('//   #' + mod + '.bars("' + first + '")        // bar chart of one question');
  L.push('//   #' + mod + '.overview()            // a table with every question');
  L.push('//   #' + mod + '.count                 // the number of responses');
  L.push('// Questions: ' + (kindOf || '(none yet)'));
  L.push('');
  L.push('#let title = ' + tq(sv.title));
  L.push('#let count = ' + rs.length);
  L.push('#let updated = ' + tq(o.when || ''));
  L.push('#let questions = ' + (cols.length ? '(' : '()'));
  for (const q of cols) {
    const s = by.get(q.id),
      k = keys.get(q.id),
      f = [];
    f.push('key: ' + tq(k), 'kind: ' + tq(q.type), 'title: ' + tq(q.title), 'n: ' + s.n);
    if (q.desc) f.push('help: ' + tq(q.desc));
    if (s.options) {
      f.push(
        'options: ' + tarr(s.options.map(tq)),
        'counts: ' + tarr(s.counts.map(String)),
        'other: ' + tarr(s.other.map(tq)),
      );
    } else if (q.type === 'scale') {
      f.push(
        'lo: ' + s.lo,
        'hi: ' + s.hi,
        'counts: ' + tarr(s.counts.map(String)),
        'mean: ' + tnum(s.mean),
        'median: ' + tnum(s.median),
        'sd: ' + tnum(s.sd),
      );
      if (s.lmin) f.push('low-label: ' + tq(s.lmin));
      if (s.lmax) f.push('high-label: ' + tq(s.lmax));
    } else if (q.type === 'number') {
      f.push(
        'mean: ' + tnum(s.mean),
        'median: ' + tnum(s.median),
        'sd: ' + tnum(s.sd),
        'min: ' + tnum(s.min),
        'max: ' + tnum(s.max),
        'sum: ' + tnum(s.sum),
        'bins: ' +
          tarr(
            s.bins.map(
              (b) =>
                '(from: ' +
                tnum(b.from) +
                ', to: ' +
                tnum(b.to) +
                ', n: ' +
                b.n +
                ', label: ' +
                tq(b.label) +
                ')',
            ),
          ),
      );
    } else if (q.type === 'date')
      f.push('dates: ' + tarr(s.dates.map((d) => '(' + tq(d[0]) + ', ' + d[1] + ')')));
    else f.push('answers: ' + tarr(s.answers.map(tq)));
    L.push('  (' + f.join(', ') + '),');
  }
  if (cols.length) L.push(')');
  const lines = [];
  if (o.raw !== false)
    for (const r of rs) {
      const f = ['when: ' + tq((o.fmtTime || fmtWhen)(r.t))];
      for (const q of cols) {
        const v = r.a && r.a[q.id];
        if (v === undefined || v === null) continue;
        const one = (x) =>
          typeof x === 'string'
            ? tq(x)
            : x && typeof x === 'object' && typeof x.o === 'string'
              ? tq(x.o)
              : typeof x === 'number'
                ? tnum(x)
                : tq(String(x));
        f.push(tq(keys.get(q.id)) + ': ' + (Array.isArray(v) ? tarr(v.map(one)) : one(v)));
      }
      lines.push('  (' + f.join(', ') + '),');
    }
  L.push('#let responses = ' + (lines.length ? '(' : '()'));
  if (lines.length) {
    L.push(...lines);
    L.push(')');
  }
  L.push(TYPST_LIB);
  return L.join('\n');
}
const fmtWhen = (t) => {
  const d = new Date(t);
  return Number.isFinite(+d) ? d.toISOString().replace('T', ' ').slice(0, 16) : '';
};
/* the first line of a generated file -> {id,n,at} (or null for any other file) */
function readHeader(text) {
  const m = /^\/\/ aau-survey: ([A-Za-z0-9_-]{1,40}) \| n=(\d+) \| at=(\d+)/.exec(
    String(text || '').slice(0, 200),
  );
  return m ? { id: m[1], n: +m[2], at: +m[3] } : null;
}
/* an ordinary survey record (as stored in the project) -> a clean one */
function cleanSv(o, id) {
  o = o || {};
  return {
    id: String(id || o.id || ''),
    title: clip1(o.title, LIM.svTitle) || 'Untitled survey',
    desc: clip(o.desc, LIM.svDesc).trim(),
    thanks: clip(o.thanks, LIM.thanks).trim(),
    open: o.open !== false,
    login: !!o.login,
    once: !!o.once,
    again: o.again !== false,
    max: Math.max(0, Math.min(LIM.maxResp, Math.floor(+o.max) || 0)),
    until: validDate(o.until) ? o.until : '',
    // about how many minutes answering takes, shown at the top of the form (0: not shown)
    mins: Math.max(0, Math.min(LIM.mins, Math.floor(+o.mins) || 0)),
    hue: Number.isFinite(+o.hue) && +o.hue >= 0 && +o.hue < 360 ? Math.round(+o.hue) : -1,
    slug: clip1(o.slug, 40),
    raw: o.raw !== false,
    ord: Number.isFinite(+o.ord) ? +o.ord : 0,
  };
}
/* is a survey taking answers right now? (until: last day, as a date; the day ends at 23:59:59
   UTC+14 at the latest, so nobody is cut off early anywhere) */
function openState(sv, count, now) {
  if (!sv.open) return { open: false, why: 'This survey is not taking answers right now.' };
  if (sv.max && count >= sv.max)
    return { open: false, why: 'This survey has reached its limit of ' + sv.max + ' responses.' };
  if (sv.until) {
    const end = Date.parse(sv.until + 'T23:59:59Z') + 14 * 3600e3;
    if ((now || Date.now()) > end)
      return { open: false, why: 'This survey closed on ' + sv.until + '.' };
  }
  return { open: true };
}
module.exports = {
  modName,
  TYPES,
  TYPE_NAMES,
  LIM,
  clip,
  clip1,
  isId,
  cleanQ,
  questionsOf,
  checkAnswers,
  summarize,
  csvOf,
  csvCell,
  plain,
  slug,
  assignKeys,
  tq,
  typstFile,
  dataFileName,
  readHeader,
  cleanSv,
  openState,
  validDate,
  mean,
  median,
  sd,
  fmtWhen,
};
