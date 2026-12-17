/*
 * The editor font for Typst markup (including one made for dyslexia), and a
 * preview that follows the cursor.
 */

const EFONTS = [
  ['default', 'Default'],
  ['atkinson', 'Atkinson'],
  ['dyslexic', 'Dyslexic'],
];
function applyEFont() {
  const k = store.get('aau:efont') || 'default';
  document.body.dataset.efont = k;
  const fam = { atkinson: '"Atkinson Hyperlegible Mono"', dyslexic: 'OpenDyslexic' }[k];
  const re = () => {
    try {
      if (view) view.requestMeasure();
    } catch {}
  };
  if (fam && document.fonts && document.fonts.load) document.fonts.load('14px ' + fam).then(re, re);
  else re();
}
/* ---------- the preview follows the cursor ----------
   The preview has no link back to the source, so the words around the cursor are looked up in its
   text. To find the right copy of words that appear more than once (a heading is also in the table
   of contents, say), the copies are counted: the cursor is at the 3rd "the method" of the whole
   document (main file and the files it includes, in order), so the 3rd one in the preview is taken,
   allowing for copies only one side has. While you type, the preview is behind, so it waits for
   the next compile instead of matching half a word somewhere else. */
let pvFollowOn = false,
  pvFollowT = null,
  pvFollowWait = false, // follow once the preview has caught up with an edit
  pvFollowKeyDoc = null; // the text when the key went down, to tell typing from moving
function pvFollowSet(on) {
  pvFollowOn = !!on;
  store.set('aau:pvfollow', on ? 'on' : 'off');
  const b = document.getElementById('pvfol');
  if (b) {
    b.classList.toggle('on', pvFollowOn);
    b.setAttribute('aria-pressed', pvFollowOn ? 'true' : 'false');
  }
  if (on) pvFollowSoon();
}
function pvFollowSoon() {
  if (!pvFollowOn) return;
  pvFollowWait = false;
  clearTimeout(pvFollowT);
  pvFollowT = setTimeout(pvFollow, 240);
}
// a key that changed the text waits for the preview; one that only moved the cursor follows now
function pvFollowKeyUp() {
  if (!pvFollowOn || !view) return;
  if (pvFollowKeyDoc && view.state.doc !== pvFollowKeyDoc) {
    clearTimeout(pvFollowT);
    pvFollowWait = true;
  } else pvFollowSoon();
}
// compile.js calls this when a new preview is shown
function pvFollowRendered() {
  if (pvFollowWait) pvFollowSoon();
}

// words as both sides see them; "well-known" and "well-" + "known" (split over two lines) compare
// the same
const PV_WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const pvKey = (w) => w.toLowerCase().replace(/[-'’]/g, '');
// the words of a source file that can show in the preview: comments, #set/#show/#let/#import lines
// and #function / @label / <label> names are left out. Returns [{k, at, end}] (offsets in t).
function pvSrcWords(t) {
  const blank = (m) => m.replace(/[^\n]/g, ' '); // keep the offsets
  t = t
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:/])(\/\/[^\n]*)/g, (m, a, c) => a + blank(c));
  const out = [];
  let at = 0;
  for (const line of t.split('\n')) {
    if (!/^\s*#(set|show|let|import|include)\b/.test(line))
      for (const m of line.matchAll(PV_WORD)) {
        const pre = line[m.index - 1];
        if (pre === '#' || pre === '@' || pre === '<' || pre === '.') continue;
        out.push({ k: pvKey(m[0]), at: at + m.index, end: at + m.index + m[0].length });
      }
    at += line.length + 1;
  }
  return out;
}
// the words of the preview, from its text runs in order: [{k, ri}] (ri = the run it starts in)
function pvViewWords(runs) {
  const out = [];
  runs.forEach((r, ri) => {
    let first = true;
    for (const m of r.matchAll(PV_WORD)) {
      const last = out[out.length - 1];
      // a word hyphenated at the end of the line before continues here
      if (first && last && last.cut) {
        last.k += pvKey(m[0]);
        last.cut = false;
      } else out.push({ k: pvKey(m[0]), ri });
      first = false;
    }
    const last = out[out.length - 1];
    if (last && last.ri === ri && /-$/.test(r.trimEnd())) last.cut = true;
  });
  return out;
}
// where `n` words starting at src[s] occur in a word list
function pvFind(list, src, s, n) {
  const hits = [];
  for (let i = 0; i + n <= list.length; i++) {
    let j = 0;
    while (j < n && list[i + j].k === src[s + j].k) j++;
    if (j === n) hits.push(i);
  }
  return hits;
}
/* The preview run to show for the word at src[g]. `src` is the words of the whole document,
   `vw` those of the preview. Returns a run index, or -1. */
function pvFollowPick(src, g, vw) {
  if (!src.length || !vw.length || g < 0) return -1;
  g = Math.min(g, src.length - 1);
  const tries = [
    [g, 3],
    [g - 1, 3],
    [g, 2],
    [g - 1, 2],
    [g, 1],
    [g - 1, 1],
  ];
  for (const [s, n] of tries) {
    if (s < 0 || s + n > src.length) continue;
    const len = src
      .slice(s, s + n)
      .map((x) => x.k)
      .join(' ').length;
    if (len < (n > 1 ? 5 : 4)) continue; // too short to tell places apart
    const inSrc = pvFind(src, src, s, n),
      inView = pvFind(vw, src, s, n);
    if (!inView.length) continue;
    // the cursor is at copy number `nth` of `inSrc.length`; the preview may have extra copies (the
    // table of contents, page headers) or fewer (text that is not shown), so the right one is
    // somewhere in this range, and the one at the same place in the document is taken
    const nth = inSrc.indexOf(s),
      extra = inView.length - inSrc.length;
    const lo = Math.max(0, nth + Math.min(0, extra)),
      hi = Math.min(inView.length - 1, nth + Math.max(0, extra));
    const want = s / src.length;
    let best = lo;
    for (let i = lo; i <= hi; i++)
      if (Math.abs(inView[i] / vw.length - want) < Math.abs(inView[best] / vw.length - want))
        best = i;
    return vw[inView[best]].ri;
  }
  return -1;
}
// the source files in the order the preview shows them (the main file, then what it includes)
function pvFollowFiles() {
  const seen = [],
    visit = (n) => {
      if (seen.includes(n) || !files.has(n)) return;
      seen.push(n);
      const t = files.get(n).toString(),
        dir = n.includes('/') ? n.slice(0, n.lastIndexOf('/') + 1) : '';
      for (const m of t.matchAll(/#include\s+"([^"]+)"/g))
        visit(m[1].startsWith('/') ? m[1].slice(1) : dir + m[1]);
    };
  visit(previewName());
  return seen;
}
function pvFollow() {
  pvFollowWait = false;
  if (!pvFollowOn || !view || !active || !/\.typ$/i.test(active) || !files || !files.has(active))
    return;
  const v = document.getElementById('view'),
    all = [...v.querySelectorAll('.typst-text')];
  if (!all.length) return;
  // the words of the whole document, with the cursor's place in them
  const order = pvFollowFiles();
  const src = [];
  let g = -1;
  for (const n of order.includes(active) ? order : [active]) {
    const ws = pvSrcWords(n === active ? view.state.doc.toString() : files.get(n).toString());
    if (n === active) {
      const pos = view.state.selection.main.head;
      let k = ws.findIndex((x) => x.end >= pos);
      if (k < 0) k = ws.length - 1;
      if (k >= 0) g = src.length + k;
    }
    for (const w of ws) src.push(w);
  }
  const hit = pvFollowPick(src, g, pvViewWords(all.map((r) => normRun(runText(r)))));
  if (hit < 0) return;
  const r = all[hit].getBoundingClientRect(),
    vr = v.getBoundingClientRect();
  if (r.top < vr.top + 36 || r.bottom > vr.bottom - 36)
    v.scrollTo({ top: v.scrollTop + (r.top - vr.top) - vr.height * 0.38, behavior: 'smooth' });
}
(() => {
  const go = () => {
    try {
      pvFollowOn = store.get('aau:pvfollow') === 'on';
      applyEFont();
      const b = document.getElementById('pvfol');
      if (b) {
        b.classList.toggle('on', pvFollowOn);
        b.setAttribute('aria-pressed', pvFollowOn ? 'true' : 'false');
        b.onclick = () => pvFollowSet(!pvFollowOn);
      }
      const ed = document.getElementById('editor');
      if (ed) {
        ed.addEventListener('keydown', () => {
          pvFollowKeyDoc = view ? view.state.doc : null;
        });
        ed.addEventListener('keyup', pvFollowKeyUp);
        ed.addEventListener('mouseup', pvFollowSoon);
      }
    } catch (e) {
      console.error(e);
    }
  };
  setTimeout(go, 0);
})();
