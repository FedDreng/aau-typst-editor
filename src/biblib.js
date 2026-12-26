/*
 * BIBLIB: reading and writing BibTeX, and putting sources into a project's
 * .bib file without getting one twice. Used by the page (the Sources tab, the
 * Cite window) and by the server (server/api/sources.js).
 *
 * A source is { type: 'article', key: 'smith2024', f: { title: '…', … } }. The
 * values in `f` are as they stand in the .bib file, so {LaTeX} in them survives;
 * plain() turns one into text for people.
 */

const FIELD_MAX = 4000; // characters in one field; an abstract is the longest
// never kept: where the file is on somebody's computer (Zotero writes that down), and what only
// programs use
const DROP = /^(file|local-url|bdsk-.*|date-(added|modified)|timestamp|owner|keywords|abstract)$/;
const ORDER = (
  'author editor title journal booktitle date year month volume number pages edition ' +
  'publisher institution school address howpublished doi url urldate'
).split(' ');

const balanced = (s) => {
  let d = 0;
  for (const c of s) {
    if (c === '{') d++;
    else if (c === '}' && --d < 0) return false;
  }
  return !d;
};
// a value that is safe between { and }
const tidy = (v) => {
  const s = String(v == null ? '' : v)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FIELD_MAX);
  return balanced(s) && !s.endsWith('\\') ? s : s.replace(/[{}]/g, '').replace(/\\+$/, '');
};

/* ---- LaTeX in a value, as normal letters ---- */
const MARKS = {
  '`': '\u0300',
  "'": '\u0301',
  '^': '\u0302',
  '~': '\u0303',
  '"': '\u0308',
  '=': '\u0304',
  '.': '\u0307',
  c: '\u0327',
  v: '\u030c',
  u: '\u0306',
  r: '\u030a',
  H: '\u030b',
  k: '\u0328',
};
const LETTERS = {
  aa: 'å',
  AA: 'Å',
  ae: 'æ',
  AE: 'Æ',
  o: 'ø',
  O: 'Ø',
  oe: 'œ',
  OE: 'Œ',
  ss: 'ß',
  l: 'ł',
  L: 'Ł',
  i: 'i',
  j: 'j',
};
const plain = (v) =>
  String(v || '')
    .replace(/\\(aa|AA|ae|AE|oe|OE|ss|o|O|l|L|i|j)(?![A-Za-z])(\{\}|\s)?/g, (m, a) => LETTERS[a])
    .replace(
      /\\(?:([`'^~"=.])\s*|([cvurHk])(?=[\s{])\s*)\{?([A-Za-z])\}?/g,
      (m, a, b, c) => c + MARKS[a || b],
    )
    .replace(/\\(?:emph|textit|textbf|textsc|url|mkbibemph)(?=\s*\{)/g, '')
    .replace(/\\([&%$#_])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/(^|[^\\])~/g, '$1 ')
    .replace(/---?/g, '–')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');

/* ---- reading ---- */
// Every entry in `text`. It has to cope with a file somebody is typing in, so what makes no sense
// is stepped over.
function parse(text) {
  const out = [],
    macros = {},
    re = /@(\w+)\s*([{(])/g;
  let m;
  while ((m = re.exec(text))) {
    const type = m[1].toLowerCase();
    if (type === 'comment' || type === 'preamble') continue;
    let i = re.lastIndex,
      key = '';
    if (type !== 'string') {
      const k = /^\s*([^,\s{}]+)\s*,/.exec(text.slice(i, i + 300));
      if (!k) continue;
      key = k[1];
      i += k[0].length;
    }
    const f = {};
    for (;;) {
      while (i < text.length && /[\s,]/.test(text[i])) i++;
      if (i >= text.length || text[i] === '}' || text[i] === ')') break;
      const n = /^([\w:.-]+)\s*=\s*/.exec(text.slice(i, i + 200));
      if (!n) {
        i++;
        continue;
      }
      i += n[0].length;
      let v = '';
      for (;;) {
        const c = text[i];
        if (c === '{' || c === '"') {
          let d = c === '{' ? 1 : 0;
          const a = ++i;
          for (; i < text.length; i++) {
            if (text[i] === '{') d++;
            else if (text[i] === '}') {
              d--;
              if (c === '{' && !d) break;
            } else if (c === '"' && text[i] === '"' && d <= 0) break;
          }
          v += text.slice(a, i);
          i++;
        } else {
          const w = /^[^\s,#{}()"]+/.exec(text.slice(i, i + 200));
          if (!w) break;
          v += w[0].toLowerCase() in macros ? macros[w[0].toLowerCase()] : w[0];
          i += w[0].length;
        }
        const h = /^\s*#\s*/.exec(text.slice(i, i + 50));
        if (!h) break;
        i += h[0].length;
      }
      const name = n[1].toLowerCase();
      if (type === 'string') macros[name] = v;
      else if (!(name in f)) f[name] = v.replace(/\s+/g, ' ').trim();
    }
    if (type !== 'string') out.push({ key, type, f });
    re.lastIndex = Math.max(re.lastIndex, i);
  }
  return out;
}

const yearOf = (f) => (/\d{4}/.exec(f.year || f.date || '') || [plain(f.year)])[0];
const doiOf = (f) =>
  plain(f.doi || (/doi\.org\//i.test(f.url || '') ? f.url : ''))
    .replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .toLowerCase();
const fold = (s) =>
  plain(s)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
// What makes a source the one it is. Worked out once for each `f`, since a long list is compared
// with every project's; so an `f` is replaced when something in it changes, never changed itself.
const idents = new WeakMap();
function ident(f) {
  let i = idents.get(f);
  if (!i) idents.set(f, (i = { doi: doiOf(f), title: fold(f.title), year: yearOf(f) }));
  return i;
}
// whether two sources are the same work: the same DOI, or else the same title and year
function same(a, b) {
  const x = ident(a),
    y = ident(b);
  if (x.doi && y.doi) return x.doi === y.doi;
  return !!x.title && x.title === y.title && (!x.year || !y.year || x.year === y.year);
}

// a source as it is kept: only the fields worth keeping, under the names BibTeX uses
function clean(s) {
  const f = {};
  for (const k of Object.keys(s.f || {})) {
    if (!/^[a-z][\w-]{0,30}$/.test(k) || DROP.test(k)) continue;
    const v = tidy(s.f[k]);
    if (v) f[k] = v;
  }
  if (f.journaltitle && !f.journal) {
    f.journal = f.journaltitle;
    delete f.journaltitle;
  }
  if (/^\d{4}$/.test(f.date || '')) {
    f.year = f.year || f.date;
    delete f.date;
  }
  const type = String(s.type || '').toLowerCase();
  return {
    type: /^[a-z]{2,30}$/.test(type) ? type : 'misc',
    key: okKey(s.key),
    f,
  };
}
// characters that work in a .bib file and in Typst's @key
const okKey = (k) =>
  String(k || '')
    .normalize('NFKD')
    .replace(/[^\w:.-]/g, '')
    .replace(/^[^A-Za-z0-9_]+|[^A-Za-z0-9_]+$/g, '')
    .slice(0, 80) || 'ref';

/* ---- writing ---- */
function entry(s) {
  const at = (k) => (ORDER.indexOf(k) + 1 || 99),
    names = Object.keys(s.f).sort((a, b) => at(a) - at(b)),
    // jan, feb, … are words BibTeX knows, and only without braces
    val = (k) =>
      k === 'month' && /^[a-z]{3}$/i.test(s.f[k]) ? s.f[k].toLowerCase() : `{${tidy(s.f[k])}}`;
  return `@${s.type}{${s.key},\n${names.map((k) => `  ${k} = ${val(k)},\n`).join('')}}`;
}
// `list` put into a .bib file that says `text` now. → { text: what to add at the end, keys: [{
// key, had }] }, where `had` means the source was there already, under that key.
function merge(text, list) {
  const have = parse(text),
    keys = [];
  let add = '';
  for (const s0 of list) {
    const s = clean(s0),
      hit = have.find((e) => same(e.f, s.f));
    if (hit) {
      keys.push({ key: hit.key, had: true });
      continue;
    }
    const used = (k) => have.some((e) => e.key.toLowerCase() === k.toLowerCase());
    let k = s.key;
    for (let i = 0; used(k); i++) k = s.key + (i < 26 ? String.fromCharCode(97 + i) : '-' + i);
    s.key = k;
    have.push(s);
    keys.push({ key: k, had: false });
    add += '\n' + entry(s) + '\n';
  }
  if (add && !text) add = add.slice(1);
  else if (add && !text.endsWith('\n')) add = '\n' + add;
  return { text: add, keys };
}
// Which .bib file of a project new sources go into: the one its text prints, else the only one
// there is, else a new one. files: { name: text }. → { file, listed: whether it is printed }
function target(files, taken = () => false) {
  const names = Object.keys(files),
    bibs = names.filter((n) => /\.bib$/i.test(n)),
    calls = names
      .filter((n) => /\.typ$/i.test(n))
      .flatMap((n) => files[n].match(/bibliography\s*\([^#]{0,400}?\.bib"[^#]{0,200}/g) || [])
      .join('\n'),
    printed = (n) => calls.includes('/' + n.split('/').pop() + '"') || calls.includes(`"${n}"`);
  const file =
    bibs.find(printed) ||
    bibs.find((n) => /^(sources|refs|references|bibliography)\.bib$/i.test(n)) ||
    bibs[0];
  if (file) return { file, listed: printed(file) };
  let n = 'sources.bib';
  for (let i = 2; taken(n) || n in files; i++) n = `sources-${i}.bib`;
  return { file: n, listed: printed(n) };
}

module.exports = { clean, doiOf, entry, merge, okKey, parse, plain, same, target, tidy, yearOf };
