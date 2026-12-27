/* finallib.js - the .final screenplay format: reading, writing, Fountain conversion and script
   statistics.
   Plain JavaScript with no dependencies. It runs in the browser (window.FinalLib) and in Node.js
   (require).

   A .final file is JSON that the Typst compiler can read directly (json("script.final")).
   It is written with ONE RECORD PER LINE, and every record line ends with a comma (an empty {}
   closes each list).
   That makes it safe for real-time co-writing: adding, deleting or editing a block only ever
   touches its own line. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FinalLib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 1;
  const TYPES = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'center'];
  const LABEL = {
    doc: 'Document',
    scene: 'Scene heading',
    action: 'Action',
    character: 'Character',
    paren: 'Parenthetical',
    dialogue: 'Dialogue',
    transition: 'Transition',
    center: 'Centered',
  };
  // what Enter at the end of a block creates
  const NEXT = {
    scene: 'action',
    action: 'action',
    character: 'dialogue',
    paren: 'dialogue',
    dialogue: 'character',
    transition: 'scene',
    center: 'action',
  };
  // what Enter on an EMPTY block turns it into (so a stray cue or dialogue line is easy to escape)
  const EMPTY = {
    scene: 'action',
    action: 'scene',
    character: 'action',
    paren: 'dialogue',
    dialogue: 'action',
    transition: 'action',
    center: 'action',
  };
  const CYCLE = ['action', 'character', 'scene', 'transition', 'dialogue', 'paren'];
  const DEFAULT_SETTINGS = {
    sceneNumbers: false,
    sceneSpacing: 2,
    boldScenes: false,
    more: true,
    contd: true,
    pageNumbers: true,
    paper: 'us-letter',
    titlePage: true,
    highlights: true, // print the highlighter colours (they always show while writing)
  };
  const TIMES = [
    'DAY',
    'NIGHT',
    'MORNING',
    'AFTERNOON',
    'EVENING',
    'DAWN',
    'DUSK',
    'SUNRISE',
    'SUNSET',
    'LATER',
    'CONTINUOUS',
    'MOMENTS LATER',
    'SAME',
    'SAME TIME',
    'NIGHT (FLASHBACK)',
    'DAY (FLASHBACK)',
  ];
  const TRANSITIONS = [
    'CUT TO:',
    'SMASH CUT TO:',
    'MATCH CUT TO:',
    'JUMP CUT TO:',
    'DISSOLVE TO:',
    'FADE IN:',
    'FADE OUT.',
    'FADE TO BLACK.',
    'CUT TO BLACK.',
    'INTERCUT WITH:',
    'BACK TO:',
  ];
  const EXTENSIONS = ['(V.O.)', '(O.S.)', '(O.C.)', "(CONT'D)", '(FILTERED)', '(ON PHONE)'];

  // the highlighter's colours: the letter is what the file stores ({=y}text{=})
  const HIGHLIGHTS = { y: 'Yellow', g: 'Green', p: 'Pink', b: 'Blue' };

  const uid = () => Math.random().toString(36).slice(2, 8);
  const isType = (t) => TYPES.indexOf(t) >= 0;

  // ---------- inline formatting ----------
  // **bold** *italic* _underline_, and {=y}highlighted{=} where the letter is the colour
  // (see HIGHLIGHTS; {=} ends it). A backslash makes the next character plain text.
  // A run is { t: text, b, i, u: true/false, h: colour letter or '' }.
  const HL_RE = /^\{=([a-zA-Z]*)\}/; // upper case too: scene headings may be made capitals
  function parseRuns(s) {
    s = String(s == null ? '' : s);
    const runs = [];
    let buf = '',
      b = false,
      i = false,
      u = false,
      h = '';
    const flush = () => {
      if (buf) {
        runs.push({ t: buf, b, i, u, h });
        buf = '';
      }
    };
    for (let k = 0; k < s.length; k++) {
      const c = s[k];
      if (c === '\\' && k + 1 < s.length) {
        buf += s[++k];
        continue;
      }
      if (c === '*' || c === '_') {
        flush();
        if (c === '_') u = !u;
        else if (s[k + 1] === '*') {
          b = !b;
          k++;
        } else i = !i;
        continue;
      }
      const m = c === '{' ? HL_RE.exec(s.slice(k, k + 12)) : null;
      if (m) {
        flush();
        h = m[1].toLowerCase();
        k += m[0].length - 1;
        continue;
      }
      buf += c;
    }
    flush();
    return normRuns(runs);
  }
  function normRuns(runs) {
    const out = [];
    for (const r of runs) {
      if (!r.t) continue;
      const l = out[out.length - 1],
        h = r.h || '';
      if (l && l.b === !!r.b && l.i === !!r.i && l.u === !!r.u && l.h === h) l.t += r.t;
      else out.push({ t: r.t, b: !!r.b, i: !!r.i, u: !!r.u, h });
    }
    return out;
  }
  const escText = (t) => t.replace(/[\\*_{]/g, (m) => '\\' + m);
  function stringifyRuns(runs) {
    let out = '',
      b = false,
      i = false,
      u = false,
      h = '';
    for (const r of normRuns(runs)) {
      if (r.h !== h) {
        out += '{=' + r.h + '}';
        h = r.h;
      }
      if (r.b !== b) {
        out += '**';
        b = r.b;
      }
      if (r.i !== i) {
        out += '*';
        i = r.i;
      }
      if (r.u !== u) {
        out += '_';
        u = r.u;
      }
      out += escText(r.t);
    }
    if (b) out += '**';
    if (i) out += '*';
    if (u) out += '_';
    if (h) out += '{=}';
    return out;
  }
  const runsLen = (runs) => runs.reduce((n, r) => n + r.t.length, 0);
  const plain = (s) =>
    parseRuns(s)
      .map((r) => r.t)
      .join('');
  function runsSlice(runs, a, z) {
    const out = [];
    let p = 0;
    if (z == null) z = Infinity;
    for (const r of runs) {
      const s = p,
        e = p + r.t.length;
      p = e;
      if (e <= a || s >= z) continue;
      out.push({
        t: r.t.slice(Math.max(0, a - s), Math.min(r.t.length, z - s)),
        b: r.b,
        i: r.i,
        u: r.u,
        h: r.h,
      });
    }
    return normRuns(out);
  }
  const runsConcat = (a, b) => normRuns(a.concat(b));
  /* the runs with `props` (like { h: 'y' }) set on the text from plain-text offset a to z */
  function runsSet(runs, a, z, props) {
    const mid = runsSlice(runs, a, z).map((r) => Object.assign({}, r, props));
    return normRuns(runsSlice(runs, 0, a).concat(mid, runsSlice(runs, z)));
  }
  /* split a marked-up string at a plain-text offset */
  function splitAt(marked, off) {
    const runs = parseRuns(marked);
    return [stringifyRuns(runsSlice(runs, 0, off)), stringifyRuns(runsSlice(runs, off))];
  }
  const escapePlain = (t) => escText(String(t));

  // ---------- the document ----------
  function newDoc(o) {
    o = o || {};
    return {
      format: 'final',
      version: VERSION,
      title: o.title || 'Untitled screenplay',
      meta: Object.assign(
        {
          credit: 'Written by',
          author: '',
          source: '',
          contact: '',
          draft: '',
          date: '',
          copyright: '',
        },
        o.meta || {},
      ),
      settings: Object.assign({}, DEFAULT_SETTINGS, o.settings || {}),
      characters: [],
      locations: [],
      notes: [],
      blocks: o.blocks || [
        { t: 'scene', x: 'INT. LOCATION - DAY' },
        { t: 'action', x: '' },
      ],
    };
  }
  function sampleDoc(title, author) {
    return newDoc({
      title: title || 'Untitled screenplay',
      meta: { author: author || '' },
      blocks: [
        { t: 'scene', x: 'INT. APARTMENT - NIGHT' },
        {
          t: 'action',
          x: 'A small apartment. Rain taps against the window. **MARA** (30s) sits at a cluttered desk.',
        },
        { t: 'character', x: 'MARA' },
        { t: 'dialogue', x: 'I thought you said nobody was coming.' },
        { t: 'character', x: 'ELI' },
        { t: 'paren', x: '(at the door)' },
        { t: 'dialogue', x: 'I said I hoped nobody was coming.' },
        { t: 'action', x: '' },
      ],
    });
  }
  const J = JSON.stringify;
  function stringify(doc) {
    const L = [
      '{',
      ' "format": "final",',
      ' "version": ' + (doc.version || VERSION) + ',',
      ' "title": ' + J(doc.title || '') + ',',
      ' "meta": ' + J(doc.meta || {}) + ',',
      ' "settings": ' + J(doc.settings || {}) + ',',
    ];
    for (const k of ['characters', 'locations', 'notes']) {
      L.push(' "' + k + '": [');
      for (const r of doc[k] || []) L.push('  ' + J(r) + ',');
      L.push('  {}', ' ],');
    }
    L.push(' "blocks": [');
    for (const b of doc.blocks || []) L.push('  ' + J(b) + ',');
    L.push('  {}', ' ]', '}', '');
    return L.join('\n');
  }
  const blockLine = (b) => '  ' + J(b) + ',';
  const recLine = (r) => '  ' + J(r) + ',';

  function normBlock(b) {
    if (!b || typeof b !== 'object') return null;
    if (b.t == null && b.x == null) return null; // the closing {}
    const o = Object.assign({}, b);
    o.t = isType(b.t) || b.t === 'doc' ? b.t : 'action';
    o.x = typeof b.x === 'string' ? b.x : '';
    if (o.t === 'doc') o.x = '';
    return o;
  }
  function parse(text) {
    let d;
    try {
      d = JSON.parse(text);
    } catch (e) {
      return { ok: false, error: 'This is not valid JSON: ' + e.message };
    }
    if (!d || typeof d !== 'object' || d.format !== 'final')
      return {
        ok: false,
        error: 'This is not a .final screenplay (the "format" field is missing).',
      };
    const doc = {
      format: 'final',
      version: +d.version || VERSION,
      title: typeof d.title === 'string' ? d.title : '',
      meta: Object.assign(
        { credit: '', author: '', source: '', contact: '', draft: '', date: '', copyright: '' },
        d.meta && typeof d.meta === 'object' ? d.meta : {},
      ),
      settings: Object.assign(
        {},
        DEFAULT_SETTINGS,
        d.settings && typeof d.settings === 'object' ? d.settings : {},
      ),
      characters: [],
      locations: [],
      notes: [],
      blocks: [],
    };
    for (const k of ['characters', 'locations', 'notes'])
      if (Array.isArray(d[k]))
        doc[k] = d[k].filter((r) => r && typeof r === 'object' && (r.name || r.title || r.id));
    if (Array.isArray(d.blocks)) doc.blocks = d.blocks.map(normBlock).filter(Boolean);
    if (!doc.blocks.length) doc.blocks.push({ t: 'action', x: '' });
    return { ok: true, doc };
  }
  /* where the records are in the file: a list of line numbers, used to edit single lines */
  function scan(lines) {
    const reg = {};
    for (const k of ['characters', 'locations', 'notes', 'blocks']) {
      const head = lines.indexOf(' "' + k + '": [');
      if (head < 0) return null;
      let n = 0;
      while (
        head + 1 + n < lines.length &&
        /^ {2}\{.*\},$/.test(lines[head + 1 + n]) &&
        lines[head + 1 + n] !== '  {},'
      )
        n++;
      if (lines[head + 1 + n] !== '  {}') return null;
      reg[k] = { head, count: n };
    }
    const top = {};
    for (const k of ['title', 'meta', 'settings']) {
      const i = lines.findIndex((l) => l.indexOf(' "' + k + '": ') === 0);
      if (i < 0) return null;
      top[k] = i;
    }
    return { reg, top };
  }

  /* the editor's way in: the file as lines AND records that line up one to one with them.
     { ok, doc, lines, reg, top }  or  { ok:false, error, doc? }  (doc is set when the content is
     fine but the layout was changed by hand) */
  function read(text) {
    const lines = String(text).split('\n');
    const sc = scan(lines);
    const p = parse(text);
    if (!p.ok) return { ok: false, error: p.error };
    if (!sc)
      return {
        ok: false,
        error: 'The layout of this file was changed by hand: the editor needs one record per line.',
        doc: p.doc,
      };
    const doc = {
      format: 'final',
      version: p.doc.version,
      title: p.doc.title,
      meta: p.doc.meta,
      settings: p.doc.settings,
      characters: [],
      locations: [],
      notes: [],
      blocks: [],
    };
    for (const k of ['characters', 'locations', 'notes', 'blocks']) {
      for (let i = 0; i < sc.reg[k].count; i++) {
        let r;
        try {
          r = JSON.parse(lines[sc.reg[k].head + 1 + i].slice(2, -1));
        } catch (e) {
          return {
            ok: false,
            error: 'Line ' + (sc.reg[k].head + 2 + i) + ' is not valid JSON.',
            doc: p.doc,
          };
        }
        if (k === 'blocks') r = normBlock(r) || { t: 'action', x: '' };
        doc[k].push(r);
      }
    }
    if (!doc.blocks.length)
      return { ok: false, error: 'This screenplay has no blocks.', doc: p.doc };
    return { ok: true, doc, lines, reg: sc.reg, top: sc.top };
  }

  // ---------- the binder: documents and folders are marker blocks { t:'doc', x:'', ti:'Title',
  // lv:0, f:1?, id } inside the one script ----------
  const newId = () => Math.random().toString(36).slice(2, 8);
  /* the tree as a flat list in script order. A script that does not start with a marker has a
     first, unnamed document. */
  function docs(doc) {
    const bl = doc.blocks,
      out = [];
    if (!bl.length || bl[0].t !== 'doc')
      out.push({ i: 0, virtual: true, title: 'Beginning', lv: 0, folder: false, id: '' });
    for (let i = 0; i < bl.length; i++)
      if (bl[i].t === 'doc')
        out.push({
          i,
          virtual: false,
          title: bl[i].ti || 'Untitled',
          lv: Math.max(0, bl[i].lv | 0),
          folder: !!bl[i].f,
          id: bl[i].id || '',
        });
    for (let k = 0; k < out.length; k++) {
      const d = out[k];
      d.end = k + 1 < out.length ? out[k + 1].i : bl.length; // its own text
      let j = k + 1;
      while (j < out.length && out[j].lv > d.lv) j++;
      d.sub = j < out.length ? out[j].i : bl.length; // it and everything nested in it
      d.kids = k + 1 < out.length && out[k + 1].lv > d.lv;
      let w = 0;
      for (let q = d.i; q < d.end; q++) w += wordCount(bl[q].x);
      d.words = w;
    }
    return out;
  }
  /* moving [i, sub) so that it lands before block index `at` (a marker, or the end) at level lv.
     returns what to delete and insert, or null */
  function planMove(doc, i, at, lv) {
    const list = docs(doc),
      d = list.find((x) => x.i === i && !x.virtual);
    if (!d || (at > d.i && at < d.sub) || at === d.i) return null;
    const delta = lv - d.lv,
      recs = doc.blocks
        .slice(d.i, d.sub)
        .map((b) =>
          b.t === 'doc' ? Object.assign({}, b, { lv: Math.max(0, (b.lv | 0) + delta) }) : b,
        );
    const len = d.sub - d.i;
    return { from: d.i, len, recs, at: at > d.i ? at - len : at };
  }
  function planRelevel(doc, i, delta) {
    // indent/outdent a document with everything nested in it
    const d = docs(doc).find((x) => x.i === i && !x.virtual);
    if (!d) return null;
    if (d.lv + delta < 0) return null;
    return {
      from: d.i,
      len: d.sub - d.i,
      recs: doc.blocks
        .slice(d.i, d.sub)
        .map((b) =>
          b.t === 'doc' ? Object.assign({}, b, { lv: Math.max(0, (b.lv | 0) + delta) }) : b,
        ),
      at: d.i,
    };
  }

  // ---------- reading the script ----------
  const baseName = (cue) =>
    String(plain(cue))
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  const HEAD_RE =
    /^\s*(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\s*\/\s*E\.?|INT\.?|EXT\.?|EST\.?)\s+(.*\S)\s*$/i;
  function parseHeading(x) {
    const t = plain(x).trim();
    const m = HEAD_RE.exec(t);
    let prefix = '',
      rest = t;
    if (m) {
      prefix = m[1].toUpperCase().replace(/\s+/g, '');
      rest = m[2];
    }
    const parts = rest.split(/\s+-\s+/);
    let time = '';
    if (parts.length > 1) {
      const last = parts[parts.length - 1].trim().toUpperCase();
      if (
        TIMES.indexOf(last) >= 0 ||
        /^(LATER|CONTINUOUS|DAY|NIGHT|MORNING|EVENING|AFTERNOON|DAWN|DUSK)\b/.test(last) ||
        last.length <= 14
      ) {
        time = last;
        parts.pop();
      }
    }
    return { prefix, place: parts.join(' - ').trim().toUpperCase(), time };
  }
  function scenes(doc) {
    const bl = doc.blocks,
      out = [];
    let cur = null,
      n = 0;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.t === 'doc') {
        cur = null;
        continue;
      }
      if (b.t === 'scene' && plain(b.x).trim()) {
        n++;
        const h = parseHeading(b.x);
        cur = {
          i,
          end: bl.length,
          title: plain(b.x).trim(),
          syn: b.syn || '',
          st: b.st || '',
          n: b.n || '',
          num: n,
          place: h.place,
          time: h.time,
          prefix: h.prefix,
          chars: [],
          words: 0,
          lines: 0,
          firstAction: '',
        };
        out.push(cur);
        continue;
      }
      if (!cur) continue;
      cur.end = i + 1;
      if (b.t === 'character') {
        const nm = baseName(b.x);
        if (nm && cur.chars.indexOf(nm) < 0) cur.chars.push(nm);
      }
      if (b.t === 'action' && !cur.firstAction && plain(b.x).trim())
        cur.firstAction = plain(b.x).trim();
      cur.words += wordCount(b.x);
    }
    return out;
  }
  const wordCount = (s) => {
    const t = plain(s).trim();
    return t ? t.split(/\s+/).length : 0;
  };
  function cast(doc) {
    const m = new Map();
    const get = (nm) => {
      if (!m.has(nm))
        m.set(nm, { name: nm, speeches: 0, words: 0, scenes: new Set(), listed: false });
      return m.get(nm);
    };
    let sc = 0,
      cur = null;
    for (const b of doc.blocks) {
      if (b.t === 'doc') continue;
      if (b.t === 'scene' && plain(b.x).trim()) {
        sc++;
        cur = null;
        continue;
      }
      if (b.t === 'character') {
        const nm = baseName(b.x);
        cur = nm ? get(nm) : null;
        if (cur) {
          cur.speeches++;
          cur.scenes.add(sc);
        }
        continue;
      }
      if ((b.t === 'dialogue' || b.t === 'paren') && cur) cur.words += wordCount(b.x);
      else if (b.t !== 'dialogue' && b.t !== 'paren') cur = null;
    }
    for (const c of doc.characters || []) {
      const nm = String(c.name || '')
        .trim()
        .toUpperCase();
      if (nm) get(nm).listed = true;
    }
    return [...m.values()].sort((a, b) => b.speeches - a.speeches || a.name.localeCompare(b.name));
  }
  function places(doc) {
    const m = new Map();
    for (const s of scenes(doc)) {
      if (!s.place) continue;
      if (!m.has(s.place)) m.set(s.place, { name: s.place, scenes: 0, listed: false });
      m.get(s.place).scenes++;
    }
    for (const c of doc.locations || []) {
      const nm = String(c.name || '')
        .trim()
        .toUpperCase();
      if (nm) {
        if (!m.has(nm)) m.set(nm, { name: nm, scenes: 0, listed: true });
        else m.get(nm).listed = true;
      }
    }
    return [...m.values()].sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name));
  }

  // ---------- an estimate of the printed length (the preview shows the exact pages) ----------
  const WIDTHS = {
    scene: 60,
    action: 60,
    character: 38,
    paren: 24,
    dialogue: 35,
    transition: 60,
    center: 60,
  };
  function wrapCount(text, width) {
    let lines = 0;
    for (const para of plain(text).split('\n')) {
      let len = 0,
        any = false;
      lines++;
      for (const w of para.split(/ +/)) {
        if (!w) continue;
        if (any && len + 1 + w.length > width) {
          lines++;
          len = w.length;
        } else {
          len += (any ? 1 : 0) + w.length;
        }
        any = true;
      }
    }
    return lines;
  }
  function estimate(doc, pageLines) {
    pageLines = pageLines || 54;
    const sp = (doc.settings && doc.settings.sceneSpacing) || 2;
    let total = 0,
      prev = null;
    const starts = [];
    for (const b of doc.blocks) {
      if (!plain(b.x).trim()) {
        starts.push(total);
        continue;
      }
      const before =
        total === 0
          ? 0
          : b.t === 'scene'
            ? sp
            : b.t === 'dialogue' || b.t === 'paren'
              ? prev === 'character' || prev === 'paren' || prev === 'dialogue'
                ? 0
                : 1
              : 1;
      total += before;
      starts.push(total);
      total += wrapCount(b.x, WIDTHS[b.t] || 60);
      prev = b.t;
    }
    return {
      lines: total,
      pages: Math.max(1, Math.ceil(total / pageLines)),
      starts,
      pageOf: (i) => Math.floor((starts[i] || 0) / pageLines) + 1,
    };
  }
  function stats(doc) {
    let words = 0;
    for (const b of doc.blocks) words += wordCount(b.x);
    const sc = scenes(doc);
    return { words, scenes: sc.length, characters: cast(doc).length, pages: estimate(doc).pages };
  }

  // ---------- Fountain (https://fountain.io) ----------
  const FOUNTAIN_KEYS = {
    title: 'title',
    credit: 'credit',
    author: 'author',
    authors: 'author',
    source: 'source',
    'draft date': 'draft',
    draft: 'draft',
    date: 'date',
    contact: 'contact',
    copyright: 'copyright',
  };
  // The title page: "Key: value" lines at the top, and more lines of a value under them. Puts them
  // in `doc`. → the line after it
  function fountainTitlePage(lines, i, doc) {
    const first =
      /^(title|credit|authors?|source|draft date|date|contact|copyright|notes|revision|draft)\s*:/i;
    if (i >= lines.length || !first.test(lines[i])) return i;
    const add = (f, v, between) => {
      if (f === 'title') doc.title += (doc.title && between ? ' ' : '') + v;
      else if (f) doc.meta[f] = (doc.meta[f] || '') + (doc.meta[f] && between ? '\n' : '') + v;
    };
    let key = null;
    for (; i < lines.length && lines[i].trim(); i++) {
      const m = /^([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/.exec(lines[i]);
      if (m) {
        key = FOUNTAIN_KEYS[m[1].toLowerCase()];
        if (key === 'title') doc.title = '';
        else if (key) doc.meta[key] = '';
        add(key, m[2].trim(), false);
      } else add(key, lines[i].trim(), true);
    }
    return i;
  }
  // A scene heading: "INT. KITCHEN #12#", or anything after a "."
  function fountainScene(s) {
    let x = s[0] === '.' ? s.slice(1).trim() : s;
    const num = /\s#([\w.\-]+)#\s*$/.exec(x);
    if (num) x = x.slice(0, num.index).trim();
    return num ? { t: 'scene', x, n: num[1] } : { t: 'scene', x };
  }
  // A character's name (`s`) and the lines under it: what they say, and (how). → blocks
  function fountainSpeech(s, lines) {
    let name = s[0] === '@' ? s.slice(1).trim() : s;
    const dual = /\^$/.test(name); // at the same time as the one before
    if (dual) name = name.slice(0, -1).trim();
    const out = [dual ? { t: 'character', x: name, dual } : { t: 'character', x: name }];
    for (const l of lines) {
      const last = out[out.length - 1];
      if (/^\(.*\)$/.test(l)) out.push({ t: 'paren', x: l });
      else if (last.t === 'dialogue') last.x += ' ' + l;
      else out.push({ t: 'dialogue', x: l });
    }
    return out;
  }
  // Fountain's markup is *italic* **bold** _underline_ with \ before a sign that is only itself,
  // which is also what .final uses, so the text is kept as it is.
  function fromFountain(src) {
    const lines = String(src)
      .replace(/^\ufeff/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\[\[[\s\S]*?\]\]/g, '')
      .split('\n');
    const doc = newDoc({ title: '', meta: { credit: '', author: '' } }),
      out = (doc.blocks = []);
    const blank = (k) => k < 0 || k >= lines.length || !lines[k].trim();
    // the lines from `k` to the next empty one
    const upToBlank = (k) => {
      let end = k;
      while (!blank(end)) end++;
      return lines.slice(k, end);
    };
    const sceneRe = /^(INT|EXT|EST|INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\s*\/\s*E)[. ]/i;
    let i = 0,
      syn = '', // the summary (= lines) for the next scene
      m;
    while (i < lines.length && blank(i)) i++;
    i = fountainTitlePage(lines, i, doc);
    while (i < lines.length) {
      const s = lines[i].trim(),
        alone = blank(i - 1); // the first line after an empty one
      if (!s || /^={3,}$/.test(s)) {
        i++; // an empty line, or a page break
      } else if ((m = /^(#{1,6})\s+(.*\S)\s*$/.exec(s))) {
        out.push({ t: 'doc', x: '', ti: m[2].trim(), lv: m[1].length - 1, id: newId() });
        i++;
      } else if (/^=(?!=)/.test(s)) {
        syn += (syn ? ' ' : '') + s.replace(/^=\s*/, '');
        i++;
      } else if (alone && ((s[0] === '.' && s[1] !== '.') || sceneRe.test(s))) {
        const scene = fountainScene(s);
        if (syn) scene.syn = syn;
        syn = '';
        out.push(scene);
        i++;
      } else if (/^>\s*.*\s*<$/.test(s)) {
        out.push({ t: 'center', x: s.replace(/^>\s*/, '').replace(/\s*<$/, '') });
        i++;
      } else if (s[0] === '>' || (alone && blank(i + 1) && /^[A-Z0-9 .'’()\-/]+TO:$/.test(s))) {
        out.push({ t: 'transition', x: s[0] === '>' ? s.slice(1).trim() : s });
        i++;
      } else if (
        alone &&
        !blank(i + 1) &&
        (s[0] === '@' || (s === s.toUpperCase() && /[A-Z]/.test(s) && s[0] !== '('))
      ) {
        const speech = upToBlank(i + 1);
        out.push(
          ...fountainSpeech(
            s,
            speech.map((l) => l.trim()),
          ),
        );
        i += 1 + speech.length;
      } else {
        const para = upToBlank(i);
        const tidy = (l) => l.replace(/^!/, '').replace(/\s+$/, '').replace(/^\t+/, '');
        out.push({ t: 'action', x: para.map(tidy).join('\n') });
        i += para.length;
      }
    }
    if (!out.length) out.push({ t: 'action', x: '' });
    return doc;
  }
  // Fountain has no highlighter: the colours are left out, and { needs no backslash there
  const fountainText = (x) =>
    stringifyRuns(parseRuns(x).map((r) => Object.assign({}, r, { h: '' }))).replace(/\\\{/g, '{');
  function toFountain(doc) {
    const o = [];
    const m = doc.meta || {};
    const kv = (k, v) => {
      v = String(v || '').trim();
      if (v)
        o.push(
          v.indexOf('\n') >= 0
            ? k +
                ':\n' +
                v
                  .split('\n')
                  .map((l) => '    ' + l)
                  .join('\n')
            : k + ': ' + v,
        );
    };
    kv('Title', doc.title);
    kv('Credit', m.credit);
    kv('Author', m.author);
    kv('Source', m.source);
    kv('Draft date', [m.draft, m.date].filter(Boolean).join(', '));
    kv('Contact', m.contact);
    kv('Copyright', m.copyright);
    if (o.length) o.push('');
    const body = [];
    for (const b of doc.blocks) {
      const x = fountainText(b.x);
      if (b.t === 'doc') {
        if (b.ti) body.push('#'.repeat(Math.min(6, (b.lv | 0) + 1)) + ' ' + b.ti);
        continue;
      }
      if (!plain(x).trim()) continue;
      if (b.t === 'scene') {
        if (b.syn) body.push('= ' + b.syn);
        const up = x.toUpperCase();
        body.push((sceneRe2.test(up) ? '' : '.') + up + (b.n ? ' #' + b.n + '#' : ''));
      } else if (b.t === 'character') {
        const up = x.toUpperCase();
        body.push((/[a-z]/.test(up) ? '@' : '') + up + (b.dual ? ' ^' : ''));
        body.push('\u0001');
      } else if (b.t === 'paren') {
        body.push('\u0001' + (/^\(/.test(x.trim()) ? x.trim() : '(' + x.trim() + ')'));
      } else if (b.t === 'dialogue') body.push('\u0001' + x.replace(/\n/g, '\n'));
      else if (b.t === 'transition') {
        const up = x.toUpperCase();
        body.push(/TO:$/.test(up) ? up : '> ' + up);
      } else if (b.t === 'center') body.push('> ' + x + ' <');
      else
        body.push(/^[A-Z0-9 .'()\-]+$/.test(x) || /^(INT|EXT|EST|I\/E)[. ]/i.test(x) ? '!' + x : x);
    }
    // glue a speech together (no blank lines inside it), everything else is separated by a blank
    // line
    let text = '';
    for (let k = 0; k < body.length; k++) {
      const l = body[k];
      if (l === '\u0001') {
        text = text.replace(/\n\n$/, '\n');
        continue;
      }
      if (l[0] === '\u0001') {
        text = text.replace(/\n\n$/, '\n') + l.slice(1) + '\n\n';
        continue;
      }
      text += l + '\n\n';
    }
    return o.join('\n') + (o.length ? '\n' : '') + text.replace(/\n+$/, '\n');
  }
  const sceneRe2 = /^(INT|EXT|EST|INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\s*\/\s*E)[. ]/;

  return {
    docs,
    planMove,
    planRelevel,
    newId,
    VERSION,
    TYPES,
    LABEL,
    NEXT,
    EMPTY,
    CYCLE,
    DEFAULT_SETTINGS,
    HIGHLIGHTS,
    TIMES,
    TRANSITIONS,
    EXTENSIONS,
    WIDTHS,
    uid,
    isType,
    parseRuns,
    normRuns,
    stringifyRuns,
    runsLen,
    runsSlice,
    runsConcat,
    runsSet,
    splitAt,
    plain,
    escapePlain,
    newDoc,
    sampleDoc,
    stringify,
    parse,
    scan,
    read,
    blockLine,
    recLine,
    baseName,
    parseHeading,
    scenes,
    cast,
    places,
    wordCount,
    wrapCount,
    estimate,
    stats,
    fromFountain,
    toFountain,
  };
});
