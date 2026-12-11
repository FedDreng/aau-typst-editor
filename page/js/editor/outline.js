/*
 * The outline: the headings of the document in the side bar.
 */

function outlineItems0() {
  if (!active || !files || !files.has(active) || !/\.typ$/i.test(active)) return [];
  const t = files.get(active).toString(),
    out = [];
  let pos = 0,
    raw = false,
    blk = false;
  for (const ln of t.split('\n')) {
    const start = pos;
    pos += ln.length + 1;
    if (/^\s*```/.test(ln)) {
      raw = !raw;
      continue;
    }
    if (raw) continue;
    if (blk) {
      if (ln.includes('*/')) blk = false;
      continue;
    }
    if (/^\s*\/\*/.test(ln) && !ln.includes('*/')) {
      blk = true;
      continue;
    }
    const m = /^(\s*)(=+)\s+(.+?)\s*$/.exec(ln);
    if (!m) continue;
    out.push({
      lvl: Math.min(6, m[2].length),
      text: m[3].replace(/\s*<[^>]+>\s*$/, '').replace(/[*_]/g, ''),
      pos: start + m[1].length,
    });
  }
  return out;
}
function renderOutline() {
  const el = $('olist');
  if (!el || sideTab !== 'outline') return;
  const it = outlineItems();
  let h = '',
    st = [];
  it.forEach((x, i) => {
    while (st.length && st[st.length - 1] >= x.lvl) {
      h += '</div>';
      st.pop();
    }
    h +=
      `<div class="tr l${x.lvl}" tabindex="0" role="button" data-ol="${i}" title="${esc(x.text)}">` +
      `<span class="nm">${esc(x.text)}</span></div><div class="kids">`;
    st.push(x.lvl);
  });
  h += '</div>'.repeat(st.length);
  el.innerHTML = it.length
    ? '<div class="tree ol">' + h + '</div>'
    : '<p class="hint">No headings in ' +
      esc(active || 'this file') +
      '. Start a line with <code>=</code> to add one.</p>';
  el._items = it;
}
let olT;
const refreshOutline = () => {
  clearTimeout(olT);
  olT = setTimeout(renderOutline, 250);
};
$('side-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ol]');
  if (!b) return;
  const it = $('olist')._items[+b.dataset.ol];
  if (it) jumpTo(it.file || active, it.pos);
});
$('side-body').addEventListener('keydown', (e) => {
  const b = e.target.closest && e.target.closest('[data-ol]');
  if (b && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    b.click();
  }
});
