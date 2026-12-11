/*
 * Dragging the panes to resize them (remembered), and zooming the preview.
 */

function gripDrag(grip, onMove) {
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('drag');
    document.body.classList.add('dragging');
    const mv = (ev) => onMove(ev.clientX),
      up = () => {
        grip.classList.remove('drag');
        document.body.classList.remove('dragging');
        grip.removeEventListener('pointermove', mv);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
      };
    grip.addEventListener('pointermove', mv);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}
const setSideW = (w) => {
  const mw = $('ed').clientWidth;
  w = Math.max(200, Math.min(w, Math.min(640, mw - 460)));
  $('side').style.width = w + 'px';
  return w;
};
const setEditW = (w) => {
  const mw =
    $('ed').clientWidth - ($('side').classList.contains('shut') ? 50 : $('side').offsetWidth);
  w = Math.max(220, Math.min(w, mw - 220));
  $('epane').style.flex = '0 1 ' + w + 'px';
  return w;
};
gripDrag($('sdiv'), (x) =>
  store.set('aau:sidew', String(Math.round(setSideW(x - $('side').getBoundingClientRect().left)))),
);
gripDrag($('divider'), (x) =>
  store.set('aau:editw', String(Math.round(setEditW(x - $('epane').getBoundingClientRect().left)))),
);
$('sdiv').ondblclick = () => {
  $('side').style.width = '';
  store.set('aau:sidew', '');
};
$('divider').ondblclick = () => {
  $('epane').style.flex = '';
  store.set('aau:editw', '');
};
function restorePanes() {
  if (innerWidth < 760) return;
  const a = parseFloat(store.get('aau:sidew')),
    b = parseFloat(store.get('aau:editw'));
  if (a) setSideW(a);
  if (b) setEditW(b);
}
/* ---------- zoom ---------- */
const ZSTEPS = [0.4, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
let zoom = Math.min(4, Math.max(0.4, parseFloat(store.get('aau:zoom')) || 1));
function setZoom(z, ax, ay) {
  const host = $('view'),
    old = zoom;
  z = Math.min(4, Math.max(0.4, Math.round(z * 100) / 100));
  if (z === old) return;
  const cx = ax === undefined ? host.clientWidth / 2 : ax,
    cy = ay === undefined ? host.clientHeight / 2 : ay,
    sx = host.scrollLeft + cx,
    sy = host.scrollTop + cy;
  zoom = z;
  host.style.setProperty('--z', z);
  $('zval').textContent = Math.round(z * 100) + '%';
  store.set('aau:zoom', String(z));
  host.scrollLeft = sx * (z / old) - cx;
  host.scrollTop = sy * (z / old) - cy;
}
const stepZoom = (dir) => {
  const i =
    dir > 0
      ? ZSTEPS.findIndex((x) => x > zoom + 0.005)
      : ZSTEPS.length - 1 - [...ZSTEPS].reverse().findIndex((x) => x < zoom - 0.005);
  const t = dir > 0 ? (i < 0 ? 4 : ZSTEPS[i]) : i >= ZSTEPS.length ? 0.4 : ZSTEPS[i];
  setZoom(t);
};
$('view').style.setProperty('--z', zoom);
$('zval').textContent = Math.round(zoom * 100) + '%';
$('zin').onclick = () => stepZoom(1);
$('zout').onclick = () => stepZoom(-1);
const ZPRE = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
function closeZmenu() {
  $('zmenu').hidden = true;
}
$('zval').onclick = (e) => {
  e.stopPropagation();
  const m = $('zmenu');
  if (!m.hidden) {
    closeZmenu();
    return;
  }
  m.innerHTML = ZPRE.map(
    (z) =>
      `<button data-z="${z}" class="${Math.abs(z - zoom) < 0.005 ? 'on' : ''}">` +
      `<span>${Math.round(z * 100)}%</span>` +
      (z === 1 ? '<small>fit width</small>' : '') +
      `</button>`,
  ).join('');
  m.hidden = false;
};
$('zmenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-z]');
  if (!b) return;
  e.stopPropagation();
  setZoom(parseFloat(b.dataset.z));
  closeZmenu();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#zoomctl')) closeZmenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeZmenu();
});
$('view').addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const r = $('view').getBoundingClientRect();
    setZoom(
      zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.14 : 0.0055)),
      e.clientX - r.left,
      e.clientY - r.top,
    );
  },
  { passive: false },
);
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
