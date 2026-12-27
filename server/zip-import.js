/*
 * Importing a project from a .zip file, for example one exported from
 * typst.app.
 */

const zlib = require('zlib');

const { httpErr } = require('./util.js');
const { safeRel, TEXT_RE } = require('./projects.js');

// ---- importing a project from a .zip (for example one exported from typst.app)
const inflateRawA = require('util').promisify(zlib.inflateRaw);
const IMP = { zip: 60e6, total: 150e6, file: 25e6, text: 3e6, entries: 3000 };
const IMP_ASSET = /\.(png|jpe?g|gif|svg|webp|pdf|csv|json|txt|bib|yml|yaml)$/i;
const IMP_NAME =
  /^[\w\- .]+(\/[\w\- .]+)*\.(typ|bib|yml|yaml|csv|json|txt|md|final|png|jpe?g|gif|svg|webp|pdf)$/i;
function zipEntries(buf) {
  const bad = (m) => httpErr(400, m);
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) throw bad('That does not look like a zip file.');
  const n = buf.readUInt16LE(e + 10);
  let off = buf.readUInt32LE(e + 16);
  if (n === 0xffff || off === 0xffffffff)
    throw bad('Zip64 archives are not supported. Make the zip again with a normal zip tool.');
  if (n > IMP.entries)
    throw bad('The zip has too many files (' + n + '). The limit is ' + IMP.entries + '.');
  const out = [];
  for (let k = 0; k < n; k++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50)
      throw bad('The zip file is damaged.');
    const flags = buf.readUInt16LE(off + 8),
      method = buf.readUInt16LE(off + 10),
      csize = buf.readUInt32LE(off + 20),
      usize = buf.readUInt32LE(off + 24),
      nl = buf.readUInt16LE(off + 28),
      xl = buf.readUInt16LE(off + 30),
      cl = buf.readUInt16LE(off + 32),
      lo = buf.readUInt32LE(off + 42);
    const nb = buf.subarray(off + 46, off + 46 + nl);
    off += 46 + nl + xl + cl;
    let name;
    try {
      name = new TextDecoder('utf-8', { fatal: true }).decode(nb);
    } catch {
      name = nb.toString('latin1');
    }
    if (flags & 1) throw bad('This zip is password protected. Remove the password and try again.');
    if (/\/$/.test(name)) continue;
    out.push({ name, method, csize, usize, lo });
  }
  return out;
}
async function zipData(buf, en) {
  if (en.usize === 0) return Buffer.alloc(0);
  const lo = en.lo;
  if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('damaged');
  const st = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28),
    raw = buf.subarray(st, st + en.csize);
  if (raw.length !== en.csize) throw new Error('damaged');
  let data;
  if (en.method === 0) data = Buffer.from(raw);
  else if (en.method === 8) data = await inflateRawA(raw, { maxOutputLength: en.usize + 1 });
  else throw new Error('method');
  if (data.length !== en.usize) throw new Error('damaged');
  return data;
}
const TRANSLIT = {
  æ: 'ae',
  Æ: 'Ae',
  ø: 'oe',
  Ø: 'Oe',
  å: 'aa',
  Å: 'Aa',
  ß: 'ss',
  œ: 'oe',
  Œ: 'Oe',
  đ: 'd',
  ł: 'l',
  Ł: 'L',
};
function cleanSeg(s, isFile) {
  let ext = '';
  if (isFile) {
    const m = /^(.*?)(\.[A-Za-z0-9]{1,5})$/.exec(s);
    if (m) {
      s = m[1];
      ext = m[2];
    }
  }
  let t = s
    .replace(/[æÆøØåÅßœŒđłŁ]/g, (c) => TRANSLIT[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- .]/g, '_')
    .replace(/^[ .]+/, '')
    .replace(/ +$/, '');
  return t ? t + ext : '';
}
function pickMain(texts) {
  const typ = [...texts.keys()].filter((n) => /\.typ$/i.test(n));
  if (!typ.length) return null;
  if (texts.has('main.typ')) return 'main.typ';
  const norm = (p) => {
    const o = [];
    for (const x of p.split('/')) {
      if (x === '..') o.pop();
      else if (x && x !== '.') o.push(x);
    }
    return o.join('/');
  };
  const used = new Set();
  for (const n of typ) {
    const dir = n.includes('/') ? n.slice(0, n.lastIndexOf('/')) : '';
    for (const m of texts.get(n).matchAll(/\b(?:include|import)\s+"([^"\n]+\.typ)"/g))
      used.add(m[1].startsWith('/') ? norm(m[1]) : norm(dir + '/' + m[1]));
  }
  let pool = typ.filter((n) => !used.has(n));
  if (!pool.length) pool = typ;
  const pref = [
      'main',
      'report',
      'thesis',
      'paper',
      'document',
      'index',
      'project',
      'rapport',
      'opgave',
    ],
    base = (n) =>
      n
        .slice(n.lastIndexOf('/') + 1)
        .replace(/\.typ$/i, '')
        .toLowerCase();
  const rank = (n) => {
    const i = pref.indexOf(base(n));
    return i < 0 ? 99 : i;
  };
  pool.sort(
    (a, b) =>
      a.split('/').length - b.split('/').length ||
      rank(a) - rank(b) ||
      texts.get(b).length - texts.get(a).length ||
      (a < b ? -1 : 1),
  );
  return pool[0];
}
// The files in the zip, as { parts: the path in pieces, en: the zip's entry }. Hidden and system
// files are left out without a word.
function zipItems(zip) {
  const hidden = (x) => x.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(x);
  const items = zipEntries(zip)
    .map((en) => ({
      en,
      parts: en.name
        .replace(/\\/g, '/')
        .replace(/^(\.\/)+/, '')
        .split('/')
        .filter((x) => x && x !== '.'),
    }))
    .filter(
      ({ parts }) =>
        parts.length &&
        !parts.includes('..') &&
        parts[0] !== '__MACOSX' &&
        !parts.some(hidden),
    );
  // when everything sits in one folder (or a folder in a folder): use its contents
  const inOne = () =>
    items.length && items.every((i) => i.parts.length > 1 && i.parts[0] === items[0].parts[0]);
  for (let k = 0; k < 3 && inOne(); k++) items.forEach((i) => i.parts.shift());
  return items;
}
// Keeps the files of a kind and size the site can use, and marks which are text.
function usableItems(items, skipped) {
  const good = items.filter((it) => {
    const size = it.en.usize,
      isText = TEXT_RE.test((it.orig = it.parts.join('/'))),
      isAsset = IMP_ASSET.test(it.orig);
    if (!isText && !isAsset) {
      skipped.push(it.orig);
      return false;
    }
    if (size > IMP.file || (size > IMP.text && !isAsset)) {
      skipped.push(it.orig + ' (too large)');
      return false;
    }
    it.isText = isText && size <= IMP.text;
    return true;
  });
  if (good.reduce((n, it) => n + it.en.usize, 0) > IMP.total)
    throw httpErr(
      413,
      'The files in this zip are too large together (over ' + IMP.total / 1e6 + ' MB).',
    );
  return good;
}
// Gives each file a name the site allows, different from the others. → those that have one
function nameItems(items, skipped) {
  const used = new Set();
  return items.filter((it) => {
    const parts = it.parts.map((p, i) => cleanSeg(p, i === it.parts.length - 1));
    let name = parts.join('/');
    if (!parts.every(Boolean) || name.length > 120 || !IMP_NAME.test(name) || !safeRel(name)) {
      skipped.push(it.orig + ' (unsupported name)');
      return false;
    }
    const [, stem, ext] = /^(.*?)(\.[^./]+)$/.exec(name);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = stem + '_' + k + ext;
    used.add(name.toLowerCase());
    it.name = name;
    return true;
  });
}
// → { text, converted: it was not UTF-8 }
function readText(data) {
  const tidy = (s) => s.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  try {
    return { text: tidy(new TextDecoder('utf-8', { fatal: true }).decode(data)) };
  } catch {
    return { text: tidy(new TextDecoder('windows-1252').decode(data)), converted: true };
  }
}
// Files that had to be renamed: makes the documents point at the new names.
function fixReferences(texts, renamed) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    last = (path) => path.slice(path.lastIndexOf('/') + 1);
  for (const [from, to] of renamed) {
    const re = new RegExp('(["\'/])' + esc(last(from)) + '(?=["\'])', 'g');
    for (const [n, t] of texts)
      if (/\.typ$/i.test(n))
        texts.set(
          n,
          t
            .split(from)
            .join(to)
            .replace(re, (_, c) => c + last(to)),
        );
  }
}
// → { src: { texts, assets, main }, summary: what to tell the person who imports it }
async function importZip(zip) {
  const skipped = [],
    converted = [],
    texts = new Map(),
    assets = [],
    items = nameItems(usableItems(zipItems(zip), skipped), skipped);
  for (const it of items) {
    let data;
    try {
      data = await zipData(zip, it.en);
    } catch {
      skipped.push(it.orig + ' (damaged)');
      continue;
    }
    if (it.isText) {
      const r = readText(data);
      texts.set(it.name, r.text);
      if (r.converted) converted.push(it.name);
    } else assets.push([it.name, data]);
  }
  if (![...texts.keys()].some((n) => /\.typ$/i.test(n)))
    throw httpErr(400, 'There are no Typst files (.typ) in this zip.');
  const renamed = items.filter((it) => it.name !== it.orig).map((it) => [it.orig, it.name]);
  fixReferences(texts, renamed);
  const main = pickMain(texts),
    first = (a) => a.slice(0, 30);
  return {
    src: { texts, assets, main },
    summary: {
      files: texts.size + assets.length,
      main,
      skipped: first(skipped),
      skippedCount: skipped.length,
      renamed: first(renamed),
      renamedCount: renamed.length,
      converted: first(converted),
    },
  };
}

module.exports = { importZip };
