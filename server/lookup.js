/*
 * Finding a book or article by its title, DOI or ISBN, for the Sources tab and
 * the editor's "Add a reference". Three free services that need no account:
 *
 *   Crossref      articles, conference papers and many books (everything with a DOI)
 *   LIBRIS        the Swedish libraries, which have many Danish study books too
 *   Open Library  books from everywhere
 *
 * Only what somebody searches for is sent to them, never who searches. An answer
 * is { type, title, author, … }: a kind of source and its BibTeX fields, as text.
 */

const { cleanText, decUri } = require('./util.js');

const CROSSREF = 'https://api.crossref.org/works';
const LIBRIS = 'https://libris.kb.se/xsearch?format=mods&n=6&query=';
const OPENLIB =
  'https://openlibrary.org/search.json?limit=5&fields=title,subtitle,author_name,' +
  'first_publish_year,editions,editions.title,editions.subtitle,editions.publish_date,' +
  'editions.publisher&q=';
const MOST = 8; // answers to a title

// One request. → its text, or '' when there is no such thing. It throws when the service is down.
async function getText(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    headers: { 'User-Agent': 'aau-typst-editor (student project)' },
  });
  if (r.status === 404) return '';
  if (!r.ok) throw new Error('status ' + r.status);
  return r.text();
}

/* ---- text from the services ---- */
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
// a value as normal text: some titles have <i> in them, line breaks, or &amp;
const text = (v, n = 400) =>
  cleanText(
    String(v == null ? '' : v)
      .replace(/<\/?[a-z][^<>]*>/gi, '')
      .replace(/&(?:#(\d{1,6})|(amp|lt|gt|quot|apos));/g, (m, d, name) =>
        d ? String.fromCodePoint(Math.min(+d, 0x10ffff)) : ENTITY[name],
      )
      .replace(/\s+/g, ' '),
    n,
  );
const withSub = (title, sub) =>
  sub && !title.toLowerCase().includes(sub.toLowerCase()) ? `${title}: ${sub}` : title;
// (libraries also write "c2010" and "[2010]")
const yearIn = (v) => (/(?<!\d)(1[4-9]|20)\d\d(?!\d)/.exec(String(v || '')) || [''])[0];
// An organisation is one name: the braces stop it from being read as first names and a last name
const org = (name) => (/\s/.test(name) ? `{${name.replace(/[{}]/g, '')}}` : name);
// only the fields that say something
const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
// the words that matter in a title, without accents
const SMALL = new Set('a an the of and in on for to with og i en et af til om der det'.split(' '));
function wordsOf(s) {
  const all = String(s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
    big = all.filter((w) => !SMALL.has(w));
  return big.length ? big : all;
}

/* ---- what each service answers, as a source ---- */
const TYPES = {
  'journal-article': 'article',
  'proceedings-article': 'inproceedings',
  book: 'book',
  monograph: 'book',
  'edited-book': 'book',
  'reference-book': 'book',
  'book-chapter': 'incollection',
  report: 'techreport',
  dissertation: 'phdthesis',
};
// what BibTeX calls the publisher of a report and of a thesis
const PUBLISHER = { techreport: 'institution', phdthesis: 'school' };
// kinds of records at Crossref that are not something to cite
const NOT_A_WORK =
  /^(component|peer-review|grant|journal|journal-(issue|volume)|book-(series|set))$/;

function fromCrossref(w) {
  const one = (a) => (Array.isArray(a) ? a[0] : a),
    type = TYPES[w.type] || 'misc',
    inside = text(one(w['container-title']), 200),
    date = (d) => (((d || {})['date-parts'] || [])[0] || [])[0],
    names = (l) =>
      (l || [])
        .slice(0, 30)
        .map((a) =>
          a.family
            ? text(a.family, 80) + (a.given ? ', ' + text(a.given, 80) : '')
            : org(text(a.name, 120)),
        )
        .filter(Boolean)
        .join(' and ');
  return filled({
    type,
    title: withSub(text(one(w.title)), text(one(w.subtitle))),
    author: names(w.author),
    editor: type === 'book' ? names(w.editor) : '',
    year: String(date(w.issued) || date(w.published) || ''),
    journal: type === 'article' ? inside : '',
    booktitle: type === 'inproceedings' || type === 'incollection' ? inside : '',
    volume: text(w.volume, 30),
    number: text(w.issue, 30),
    pages: text(w.page, 40).replace('-', '--'),
    [PUBLISHER[type] || 'publisher']: text(w.publisher, 160),
    doi: text(w.DOI, 200),
    url: text(w.URL, 300),
  });
}

/* LIBRIS answers in MODS, the XML of libraries */
// what is inside each <name> of `xml`
const tags = (xml, name) =>
  [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map(
    (m) => m[1],
  );
// the first one as text (LIBRIS writes some å as @å)
const first = (xml, name) => text(tags(xml, name)[0]).replace(/@(?=å)/gi, '');

// who wrote a book, and who edited it
function peopleIn(book) {
  const author = [],
    editor = [];
  for (const [, kind, n] of book.matchAll(/<name(\s[^>]*)?>([\s\S]*?)<\/name>/g)) {
    const roles = tags(n, 'roleTerm'),
      // ("Lave, Jean." but "Norman, Donald A.")
      plain = first(n, 'namePart').replace(/,$|(?<=\p{L}{2})\.$/u, ''),
      name = /personal/.test(kind) ? plain : org(plain);
    if (!name) continue;
    if (!roles.length || roles.includes('aut')) author.push(name);
    else if (roles.includes('edt')) editor.push(name); // (and not a translator)
  }
  const list = (l) => l.slice(0, 30).join(' and ');
  return { author: list(author), editor: list(editor) };
}
// one record, or null when it is not a book
function fromMods(record) {
  // what the book is about, and the texts in it, have titles and names of their own
  const s = record.replace(/<(relatedItem|subject)\b[\s\S]*?<\/\1>/g, ''),
    title = tags(s, 'titleInfo')[0] || '',
    publisher = first(s, 'publisher'),
    edition = parseInt(first(s, 'edition'), 10);
  if (first(s, 'typeOfResource') !== 'text') return null; // a film
  if (/^(MTM|TPB)$/.test(publisher)) return null; // a book read aloud
  // Swedish articles are in here too, but without their journal: Crossref has those
  if (/^(artikel|konferens|kapitel|recension)/i.test(first(s, 'genre'))) return null;
  return filled({
    type: 'book',
    title: withSub(
      `${first(title, 'nonSort')} ${first(title, 'title')}`.trim(),
      first(title, 'subTitle'),
    ),
    ...peopleIn(s),
    year: yearIn(first(s, 'dateIssued')),
    publisher,
    edition: edition > 1 && edition < 100 ? String(edition) : '',
  });
}
const fromLibris = (xml) =>
  tags(xml, 'mods')
    .map(fromMods)
    .filter((x) => x && x.title);

function fromOpenLibrary(d) {
  const e = ((d.editions || {}).docs || [])[0], // only there when one edition was asked for
    b = e || d;
  return filled({
    type: 'book',
    title: withSub(text(b.title), text(b.subtitle)),
    author: (d.author_name || [])
      .slice(0, 30)
      .map((a) => text(a, 120))
      .join(' and '),
    year: e ? yearIn(e.publish_date) : String(d.first_publish_year || ''),
    publisher: e ? text((e.publisher || [])[0], 160) : '',
  });
}

/* ---- what somebody typed ---- */
function isbnOk(n) {
  const d = [...n].map((c) => (c === 'X' ? 10 : +c));
  return n.length === 10
    ? d.reduce((sum, x, i) => sum + x * (10 - i), 0) % 11 === 0
    : d.reduce((sum, x, i) => sum + x * (i % 2 ? 3 : 1), 0) % 10 === 0;
}
// → { doi }, { isbn }, { title } or { error }
function readQuery(typed) {
  const s = cleanText(typed, 500),
    isLink = /^https?:\/\//i.test(s),
    at = /\b10\.\d{4,9}\/\S+/.exec(isLink ? decUri(s) || s : s);
  // a DOI on its own, or inside the address of an article
  if (at && (isLink || /^(doi:?\s*|(dx\.)?doi\.org\/)?$/i.test(s.slice(0, at.index)))) {
    let doi = at[0];
    if (isLink && !/^https?:\/\/(dx\.)?doi\.org\//i.test(s))
      doi = doi.replace(/[?#&].*$/, '').replace(/\/(full|pdf|epdf|abstract|html)?$/i, '');
    return { doi: doi.replace(/[.,;]+$/, '').slice(0, 200) };
  }
  const named = /^isbn(-?1[03])?\s*:?\s*(?=[\dx])/i.exec(s),
    n = s
      .slice(named ? named[0].length : 0)
      .replace(/[\s\u2010-\u2015-]/g, '')
      .toUpperCase();
  if (/^(\d{9}[\dX]|97[89]\d{10})$/.test(n)) {
    if (isbnOk(n)) return { isbn: n };
    if (named || n.length === 13)
      return { error: 'That ISBN is not right. Check the numbers once more.' };
  } else if (named) return { error: 'An ISBN has 10 or 13 digits' };
  if (isLink) return { error: 'There is no DOI in that link' };
  if (wordsOf(s).join('').length < 3) return { error: 'Write a bit more of the title' };
  return { title: s.slice(0, 300) };
}

/* ---- asking them ---- */
// Crossref allows about one search a second, so they wait for each other.
let crossrefFree = 0;
async function crossrefSearch(get, query) {
  const wait = Math.max(0, crossrefFree - Date.now());
  if (wait > 5000) throw new Error('busy');
  crossrefFree = Date.now() + wait + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const t = await get(CROSSREF + '?rows=12&' + query),
    items = t ? JSON.parse(t).message.items : [];
  return items.filter((w) => !NOT_A_WORK.test(w.type)).map(fromCrossref);
}
const librisSearch = async (get, q) => fromLibris(await get(LIBRIS + encodeURIComponent(q)));
const openLibrarySearch = async (get, q) =>
  (JSON.parse((await get(OPENLIB + encodeURIComponent(q))) || '{}').docs || []).map(
    fromOpenLibrary,
  );

// How well an answer fits what was typed: how many of the typed words it has, and how much else
// its title says. 0 is no answer. The services are generous, and a book's reviews have the same
// title as the book.
const REVIEW = /\b(book )?reviews?\b|\banmeldelse|\brecension|\brezension/i;
function fit(x, typed) {
  const want = wordsOf(typed),
    title = wordsOf(x.title),
    all = new Set([...title, ...wordsOf(x.author), ...wordsOf(x.editor), x.year]),
    // (the title without what comes after the colon is enough)
    short = wordsOf(x.title.split(/[:–]/)[0]),
    part = (l) => (l.length ? l.filter((w) => want.includes(w)).length / l.length : 0),
    has = want.filter((w) => all.has(w)).length / want.length;
  if (has < 0.5) return 0;
  return (
    2 * has +
    0.5 * Math.max(part(title), part(short)) -
    (x.author || x.editor ? 0 : 0.3) -
    (REVIEW.test(x.title) && !REVIEW.test(typed) ? 0.5 : 0) +
    (x.type === 'book' ? 0.1 : 0)
  );
}
// the best of all answers, each work once
function best(list, typed) {
  const seen = new Set();
  return list
    .filter((x) => x.title && (x.author || x.editor || x.year))
    .map((x) => ({ x, n: fit(x, typed) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .filter(({ x }) => {
      const main = wordsOf(x.title.split(':')[0]).join(' '),
        // the first one's last name
        who = (x.author || x.editor || '').split(' and ')[0],
        last = who.includes(',') ? who.split(',')[0] : who.split(' ').pop(),
        id = [main, wordsOf(last).join(' '), x.year].join('|');
      return !seen.has(id) && seen.add(id);
    })
    .slice(0, MOST)
    .map((r) => r.x);
}

// The three ways to look something up → { list, all: whether every service answered }
async function byDoi(doi, get) {
  const t = await get(CROSSREF + '/' + encodeURIComponent(doi)),
    list = t ? [{ doi, ...fromCrossref(JSON.parse(t).message || {}) }] : [];
  return { list, all: true };
}
// What all of `asked` found. One that does not answer is left out, unless none of them does.
async function together(asked) {
  const r = await Promise.allSettled(asked),
    ok = r.filter((x) => x.status === 'fulfilled');
  if (!ok.length) throw new Error('no service answered');
  return { lists: ok.map((x) => x.value), all: ok.length === r.length };
}
async function byIsbn(isbn, get) {
  const q = 'isbn:' + isbn,
    r = await together([librisSearch(get, q), openLibrarySearch(get, q)]);
  let found = r.lists.find((l) => l.length);
  if (!found) {
    // the whole book, not its chapters
    const l = await crossrefSearch(get, 'filter=isbn:' + isbn).catch(() => {
      r.all = false;
      return [];
    });
    found = l.filter((x) => x.type === 'book');
  }
  return { list: found.slice(0, 1).map((x) => ({ ...x, isbn })), all: r.all };
}
async function byTitle(title, get) {
  // (a colon or a quote means something else to the libraries)
  const words = title
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .join(' '),
    r = await together([
      librisSearch(get, words),
      openLibrarySearch(get, words),
      crossrefSearch(get, 'query.bibliographic=' + encodeURIComponent(title)),
    ]);
  return { list: best(r.lists.flat(), title), all: r.all };
}

const LOOK_UP = { doi: byDoi, isbn: byIsbn, title: byTitle };

// the last answers, as several people in a group look for the same things
const cache = new Map();
const CACHE_MAX = 200;
// → { kind: 'doi' | 'isbn' | 'title', list }. `query` comes from readQuery.
async function find(query, get = getText) {
  const [[kind, value]] = Object.entries(query),
    id = kind + ':' + value.toLowerCase(),
    had = cache.get(id);
  if (had) return had;
  const { list, all } = await LOOK_UP[kind](value, get),
    answer = { kind, list };
  if (all && list.length) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(id, answer);
  }
  return answer;
}

module.exports = { find, readQuery };
