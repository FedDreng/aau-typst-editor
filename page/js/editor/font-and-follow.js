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
let pvFollowOn = false,
  pvFollowT = null;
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
  clearTimeout(pvFollowT);
  pvFollowT = setTimeout(pvFollow, 240);
}
function pvFollow() {
  if (!pvFollowOn || !view || !active || !/\.typ$/i.test(active) || !files || !files.has(active))
    return;
  const v = document.getElementById('view'),
    all = [...v.querySelectorAll('.typst-text')];
  if (!all.length) return;
  const doc = view.state.doc,
    pos = view.state.selection.main.head,
    line = doc.lineAt(pos);
  const off = pos - line.from;
  /* the words of this line, without the markup around them, and the ones next to the cursor
     first */
  let raw = line.text;
  const words = [];
  raw.replace(/[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9'’-]*/g, (w, i) => {
    const pre = raw.slice(Math.max(0, i - 1), i);
    if (pre === '#' || pre === '@' || pre === '<' || pre === '.') return w;
    if (raw[i + w.length] === '(' && raw[i - 1] === '#') return w;
    words.push({ w, i });
    return w;
  });
  if (!words.length) {
    return;
  }
  let k = words.findIndex((x) => x.i + x.w.length >= off);
  if (k < 0) k = words.length - 1;
  const runs = all.map((g) => normRun(runText(g)));
  const frac = doc.lines > 1 ? (line.number - 1) / (doc.lines - 1) : 0;
  const tries = [
    words.slice(k, k + 3),
    words.slice(Math.max(0, k - 1), k + 2),
    words.slice(k, k + 2),
    [words[k]],
    [words[Math.max(0, k - 1)]],
  ];
  let hit = -1;
  for (const t of tries) {
    const needle = normRun(t.map((x) => x.w).join(' '));
    if (needle.length < (t.length > 1 ? 5 : 4)) continue;
    let best = -1,
      bd = 9;
    runs.forEach((r, i) => {
      if (r.includes(needle)) {
        const d = Math.abs(i / Math.max(1, runs.length - 1) - frac);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    });
    if (best >= 0) {
      hit = best;
      break;
    }
  }
  if (hit < 0) return;
  const g = all[hit],
    r = g.getBoundingClientRect(),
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
        ed.addEventListener('keyup', pvFollowSoon);
        ed.addEventListener('mouseup', pvFollowSoon);
      }
    } catch (e) {
      console.error(e);
    }
  };
  setTimeout(go, 0);
})();
