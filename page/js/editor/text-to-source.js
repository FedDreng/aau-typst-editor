/*
 * Double-click text in the preview to jump to it in the source, and links in the preview that
 * scroll to their page. (Clicking a picture or table: preview-to-source.js.)
 */

const runText = (g) => {
  const d = g.querySelector('.tsel');
  return d ? d.textContent : '';
};
const normRun = (t) =>
  t
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[­​]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
function normSrc(s) {
  let out = '';
  const map = [];
  let sp = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\s/.test(c)) {
      if (!sp && out) {
        out += ' ';
        map.push(i);
      }
      sp = true;
      continue;
    }
    sp = false;
    if (c === '-') {
      let j = i;
      while (s[j + 1] === '-' && j - i < 2) j++;
      out += '-';
      map.push(i);
      i = j;
      continue;
    }
    out += c;
    map.push(i);
  }
  return { out, map };
}
function findIn(needle, prev, next, srcs) {
  let best = null,
    seen = 0;
  for (const s of srcs) {
    let from = 0,
      i;
    while (seen < 600 && (i = s.out.indexOf(needle, from)) !== -1) {
      seen++;
      let score = 0;
      if (prev && s.out.slice(Math.max(0, i - prev.length - 80), i + 2).includes(prev)) score += 2;
      const e = i + needle.length;
      if (next && s.out.slice(Math.max(0, e - 2), e + next.length + 80).includes(next)) score += 2;
      if (!best || score > best.score) best = { score, s, i, len: needle.length };
      from = i + 1;
    }
  }
  return best;
}
function locateRun(runs, k, srcs) {
  const need = runs[k],
    tries = [need, need.replace(/-$/, ''), need.replace(/^[^\w]+|[^\w]+$/g, '')];
  const word = need
    .split(' ')
    .filter((w) => w.replace(/\W/g, '').length >= 4)
    .sort((a, b) => b.length - a.length)[0];
  if (word) tries.push(word);
  for (const a of tries) {
    if (!a || a.length < 2) continue;
    const r = findIn(a, runs[k - 1], runs[k + 1], srcs);
    if (r) {
      r.full = a === need;
      return r;
    }
  }
  for (const d of [1, -1, 2, -2]) {
    const n = runs[k + d];
    if (n && n.length >= 3) {
      const r = findIn(n, runs[k + d - 1], runs[k + d + 1], srcs);
      if (r) {
        r.full = false;
        r.nb = d;
        return r;
      }
    }
  }
  return null;
}
function jumpTo(name, pos) {
  if (active !== name) openFile(name);
  if (!view) return;
  pos = Math.max(0, Math.min(pos, view.state.doc.length));
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  view.focus();
}
window.handleTypstLocation = (el, page, x, y) => {
  const host = $('view'),
    pg = host.querySelectorAll('svg.pg')[page - 1];
  if (!pg) return;
  const r = pg.getBoundingClientRect(),
    vb = pg.viewBox.baseVal,
    sc = vb && vb.height ? r.height / vb.height : 1;
  host.scrollTo({
    top: Math.max(0, host.scrollTop + r.top - host.getBoundingClientRect().top + y * sc - 28),
    behavior: 'smooth',
  });
};
$('view').addEventListener(
  'click',
  (e) => {
    const a = e.target.closest && e.target.closest('a');
    if (!a) return;
    const g = a.getAttribute('data-goto');
    if (g) {
      e.preventDefault();
      const [pg, x, y] = g.split(',').map(Number);
      if (pg >= 1) window.handleTypstLocation(a, pg, x, y);
      return;
    }
    const h = a.getAttribute('xlink:href') || a.getAttribute('href') || '';
    if (h.startsWith('#')) e.preventDefault();
  },
  true,
);
$('view').addEventListener('dblclick', (e) => {
  if (!proj || !files) return;
  if (e.target.closest && e.target.closest('a,.typst-image')) return;
  const sel = getSelection();
  if (sel) sel.removeAllRanges();
  const pgEl = e.target.closest && e.target.closest('svg.pg');
  if (!pgEl) return;
  let g = e.target.closest('.typst-text');
  if (!g) {
    let bd = 1e9;
    for (const t of pgEl.querySelectorAll('.typst-text')) {
      const r = t.getBoundingClientRect();
      if (!r.width) continue;
      const d = Math.hypot(
        Math.max(r.left - e.clientX, 0, e.clientX - r.right),
        Math.max(r.top - e.clientY, 0, e.clientY - r.bottom),
      );
      if (d < bd) {
        bd = d;
        g = t;
      }
    }
    if (bd > 70) g = null;
  }
  if (!g) {
    toast('No text there to jump to');
    return;
  }
  const all = [...$('view').querySelectorAll('.typst-text')],
    runs = all.map((t) => normRun(runText(t))),
    k = all.indexOf(g);
  const srcs = [...files.entries()].map(([name, t]) => ({ name, ...normSrc(t.toString()) }));
  const r = locateRun(runs, k, srcs);
  if (!r) {
    toast("Couldn't find that text in your source");
    return;
  }
  const rect = g.getBoundingClientRect(),
    ratio = rect.width ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0;
  const ni = r.i + (r.full ? Math.min(r.len - 1, Math.round(ratio * r.len)) : 0);
  const pos = r.s.map[Math.min(ni, r.s.map.length - 1)] + (r.full && ratio >= 1 ? 1 : 0);
  jumpTo(r.s.name, pos);
});
