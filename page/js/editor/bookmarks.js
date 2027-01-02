/*
 * Bookmarks: places in a file you want to come back to, private to you and kept
 * on the server. Also favourite projects on the dashboard.
 */

let bms = [],
  bmT,
  bmLoaded = null;
const BM_MAX = 100;
async function loadBm() {
  if (!proj) return;
  const code = proj.code;
  try {
    const r = await api('GET', 'bm/' + code);
    if (!proj || proj.code !== code) return;
    bms = Array.isArray(r) ? r : [];
    bmLoaded = code;
  } catch {
    bms = [];
  }
  applyBm();
  if (sideTab === 'bookmarks') render(true);
}
function saveBm() {
  clearTimeout(bmT);
  const code = proj && proj.code;
  if (!code) return;
  bmT = setTimeout(() => {
    api('PUT', 'bm/' + code, { list: bms }).catch(() => {});
  }, 900);
}
function locateBm(b, txt) {
  // the line number a bookmark points at now: stored line when it still matches, else the closest
  // line with the same text
  const ls = txt.split('\n'),
    want = (b.text || '').trim(),
    at = Math.max(1, Math.min(ls.length, b.line));
  if (!want || (ls[at - 1] || '').trim() === want) return at;
  for (let d = 1; d < ls.length; d++) {
    if (ls[at - 1 - d] !== undefined && ls[at - 1 - d].trim() === want) return at - d;
    if (ls[at - 1 + d] !== undefined && ls[at - 1 + d].trim() === want) return at + d;
  }
  return at;
}
function applyBm() {
  if (!view || !active) return;
  const txt = view.state.doc.toString();
  C.setBookmarks(
    view,
    bms.filter((b) => b.file === active).map((b) => ({ id: b.id, line: locateBm(b, txt) })),
  );
  bmBtn();
}
// the icon is filled only while the cursor is on a bookmarked line, so it shows what pressing it
// would do
function bmBtn() {
  const b = $('bmbtn');
  if (!b) return;
  let on = false;
  if (view && active) {
    const ln = view.state.doc.lineAt(view.state.selection.main.head).number;
    try {
      on = C.bookmarkLines(view).some((x) => x.line === ln);
    } catch {}
  }
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  const t = on
    ? 'Remove the bookmark on this line (Ctrl/Cmd+Alt+B)'
    : 'Bookmark this line (Ctrl/Cmd+Alt+B)';
  b.title = t;
  b.setAttribute('aria-label', t);
}
let bmSyncT;
function bmSync() {
  bmBtn();
  clearTimeout(bmSyncT);
  bmSyncT = setTimeout(() => {
    if (!view || !active) return;
    let ch = false;
    for (const x of C.bookmarkLines(view)) {
      const b = bms.find((y) => y.id === x.id);
      if (b && (b.line !== x.line || b.text !== x.text)) {
        b.line = x.line;
        b.text = x.text;
        ch = true;
      }
    }
    if (ch) {
      saveBm();
      if (sideTab === 'bookmarks') render(true);
    }
  }, 700);
}
async function toggleBookmark() {
  if (!view || !active) return;
  const ln = view.state.doc.lineAt(view.state.selection.main.head),
    here = C.bookmarkLines(view).find((x) => x.line === ln.number);
  if (here) {
    bms = bms.filter((b) => b.id !== here.id);
    toast('Bookmark removed');
  } else {
    if (bms.length >= BM_MAX)
      return toast('You can keep up to ' + BM_MAX + ' bookmarks per project');
    const text = ln.text.trim().slice(0, 120),
      name = await askText('Name this bookmark', {
        value: text,
        placeholder: 'Bookmark name',
        ok: 'Bookmark',
        label: 'Line ' + ln.number + ' in ' + active,
      });
    if (name == null) {
      if (view) view.focus();
      return;
    }
    if (bms.length >= BM_MAX) return;
    bms.push({
      id: Math.random().toString(36).slice(2, 10),
      file: active,
      line: ln.number,
      text,
      label: name.trim() === text ? '' : name.trim().slice(0, 80),
    });
    toast('Bookmarked line ' + ln.number);
  }
  applyBm();
  saveBm();
  bmBtn();
  if (sideTab === 'bookmarks') render(true);
  if (view) view.focus();
}
$('bmbtn').onclick = () => toggleBookmark();
function bmHtml() {
  let h = '<h3>Bookmarks</h3>';
  if (!bms.length)
    return (
      h +
      '<p class="hint">Click the bookmark icon above the editor (or press Ctrl/Cmd+Alt+B) ' +
      'to mark the line you are on. Bookmarks are private to you and follow the ' +
      'line when the text moves.</p>'
    );
  const by = {};
  bms.forEach((b) => {
    (by[b.file] = by[b.file] || []).push(b);
  });
  for (const f of Object.keys(by).sort()) {
    h += `<div class="bmf">${esc(f)}</div>`;
    const txt = files && files.has(f) ? files.get(f).toString() : '';
    by[f]
      .map((b) => ({ b, l: txt ? locateBm(b, txt) : b.line }))
      .sort((x, y) => x.l - y.l)
      .forEach(({ b, l }) => {
        h +=
          `<div class="bmi" tabindex="0" role="button" data-bmgo="${b.id}" ` +
          `title="${esc(b.text || '')}">` +
          `<span class="bml">${l}</span><span class="bmt">` +
          `${esc(b.label || b.text || '(empty line)')}</span>` +
          `<button class="bmx" data-bmren="${b.id}" title="Rename" aria-label="Rename bookmark">` +
          `<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>` +
          `</button><button class="bmx" data-bmdel="${b.id}" title="Remove" ` +
          `aria-label="Remove bookmark">` +
          `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` +
          `</div>`;
      });
  }
  return h;
}
$('side-body').addEventListener('click', async (e) => {
  const del = e.target.closest('[data-bmdel]'),
    ren = e.target.closest('[data-bmren]'),
    go = e.target.closest('[data-bmgo]');
  if (del) {
    e.stopPropagation();
    bms = bms.filter((b) => b.id !== del.dataset.bmdel);
    applyBm();
    saveBm();
    render(true);
    return;
  }
  if (ren) {
    e.stopPropagation();
    const b = bms.find((x) => x.id === ren.dataset.bmren);
    if (!b) return;
    const n = await askText('Name this bookmark', {
      value: b.label || b.text || '',
      placeholder: 'Bookmark name',
      ok: 'Save',
    });
    if (n == null) return;
    b.label = n.trim() === b.text ? '' : n.trim().slice(0, 80);
    saveBm();
    render(true);
    return;
  }
  if (go) {
    const b = bms.find((x) => x.id === go.dataset.bmgo);
    if (!b || !files || !files.has(b.file)) return;
    const txt = files.get(b.file).toString(),
      l = locateBm(b, txt),
      ls = txt.split('\n');
    let pos = 0;
    for (let i = 0; i < l - 1; i++) pos += ls[i].length + 1;
    jumpTo(b.file, pos);
  }
});
$('side-body').addEventListener('keydown', (e) => {
  const b = e.target.closest && e.target.closest('[data-bmgo]');
  if (b && e.target === b && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    b.click();
  }
});

/* ---------- favourites ---------- */
let favOpen = false;
const MAX_FAVS = 5;
const favSet = () => new Set((dd && dd.favIds) || []);
async function toggleFav(code, id) {
  const on = !favSet().has(id);
  if (on && favSet().size >= MAX_FAVS)
    return toast('You can have up to ' + MAX_FAVS + ' favourites. Remove one first.');
  try {
    await api('POST', 'fav/' + encodeURIComponent(code), { on });
    await loadDash(true);
  } catch (e) {
    toast(e.message);
  }
}
