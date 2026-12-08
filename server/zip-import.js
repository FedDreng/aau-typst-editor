/*
 * Importing a project from a .zip file, for example one exported from
 * typst.app.
 */

const zlib = require('zlib');

const { httpErr } = require('./util.js');
const { TEXT_RE, safeRel } = require('./projects.js');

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
async function importZip(zip) {
  const entries = zipEntries(zip),
    skipped = [],
    items = [];
  for (const en of entries) {
    let parts = en.name
      .replace(/\\/g, '/')
      .replace(/^(\.\/)+/, '')
      .split('/')
      .filter((x) => x && x !== '.');
    if (!parts.length || parts.includes('..')) continue;
    if (
      parts[0] === '__MACOSX' ||
      parts.some((x) => x.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(x))
    )
      continue; // hidden and system files are left out without a word
    items.push({ parts, en });
  }
  for (
    let k = 0;
    k < 3 &&
    items.length &&
    items.every((i) => i.parts.length > 1 && i.parts[0] === items[0].parts[0]);
    k++
  )
    items.forEach((i) => i.parts.shift()); // everything sits in one folder: use its contents
  let declared = 0;
  const good = [];
  for (const it of items) {
    const orig = it.parts.join('/'),
      isText = TEXT_RE.test(orig);
    if (!isText && !IMP_ASSET.test(orig)) {
      skipped.push(orig);
      continue;
    }
    if (it.en.usize > IMP.file || (isText && it.en.usize > IMP.text && !IMP_ASSET.test(orig))) {
      skipped.push(orig + ' (too large)');
      continue;
    }
    declared += it.en.usize;
    it.orig = orig;
    it.isText = isText && it.en.usize <= IMP.text;
    good.push(it);
  }
  if (declared > IMP.total)
    throw httpErr(
      413,
      'The files in this zip are too large together (over ' + IMP.total / 1e6 + ' MB).',
    );
  const used = new Set(),
    renamed = [],
    texts = new Map(),
    assets = [],
    converted = [],
    fixed = [];
  for (const it of good) {
    let name = it.parts.map((p, i) => cleanSeg(p, i === it.parts.length - 1)).join('/');
    if (
      it.parts.some((p, i) => !cleanSeg(p, i === it.parts.length - 1)) ||
      name.length > 120 ||
      !IMP_NAME.test(name) ||
      !safeRel(name)
    ) {
      skipped.push(it.orig + ' (unsupported name)');
      continue;
    }
    if (used.has(name.toLowerCase())) {
      const m = /^(.*?)(\.[^./]+)$/.exec(name);
      let k = 2,
        t;
      do {
        t = m[1] + '_' + k++ + m[2];
      } while (used.has(t.toLowerCase()));
      name = t;
    }
    used.add(name.toLowerCase());
    if (name !== it.orig) renamed.push([it.orig, name]);
    it.name = name;
  }
  const ok = good.filter((i) => i.name);
  for (const it of ok) {
    let data;
    try {
      data = await zipData(zip, it.en);
    } catch {
      skipped.push(it.orig + ' (damaged)');
      it.name = null;
      continue;
    }
    if (it.isText) {
      let s;
      try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(data);
      } catch {
        try {
          s = new TextDecoder('windows-1252').decode(data);
        } catch {
          s = data.toString('latin1');
        }
        converted.push(it.name);
      }
      texts.set(it.name, s.replace(/^﻿/, '').replace(/\r\n?/g, '\n'));
    } else assets.push([it.name, data]);
  }
  if (![...texts.keys()].some((n) => /\.typ$/i.test(n)))
    throw httpErr(400, 'There are no Typst files (.typ) in this zip.');
  // files that had to be renamed: keep the references in the documents pointing at them
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [o, nw] of renamed) {
    const ob = o.slice(o.lastIndexOf('/') + 1),
      nb = nw.slice(nw.lastIndexOf('/') + 1),
      re = new RegExp('(["\'/])' + esc(ob) + '(?=["\'])', 'g');
    for (const [n, t] of texts) {
      if (!/\.typ$/i.test(n)) continue;
      const t2 = t
        .split(o)
        .join(nw)
        .replace(re, (_, c) => c + nb);
      if (t2 !== t) {
        texts.set(n, t2);
        if (!fixed.includes(n)) fixed.push(n);
      }
    }
  }
  const main = pickMain(texts);
  const cap = (a) => a.slice(0, 30);
  return {
    src: { texts, assets, main },
    summary: {
      files: texts.size + assets.length,
      main,
      skipped: cap(skipped),
      skippedCount: skipped.length,
      renamed: cap(renamed),
      renamedCount: renamed.length,
      converted: cap(converted),
    },
  };
}

module.exports = { importZip };
