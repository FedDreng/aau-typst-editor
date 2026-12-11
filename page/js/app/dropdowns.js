/*
 * Drop-downs (<select>) open as a menu inside the page, never as the browser's
 * own pop-up.
 */

async function wsSelectOpen(sel) {
  sel.focus();
  const opts = [...sel.options],
    items = opts.map((o, i) => ({
      v: String(i),
      t: o.textContent || ' ',
      on: o.selected,
      disabled: o.disabled,
    }));
  const v = await wsMenu(sel, items, {
    w: sel.offsetWidth,
    search: opts.length > 14 ? 'Search…' : false,
  });
  if (v === undefined || v === null) return;
  sel.selectedIndex = +v;
  sel.dispatchEvent(new Event('input', { bubbles: true }));
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener(
  'mousedown',
  (e) => {
    if (e.button !== 0) return;
    const sel = e.target.closest && e.target.closest('select');
    if (!sel || sel.disabled || sel.multiple || sel.size > 1) return;
    e.preventDefault();
    wsSelectOpen(sel);
  },
  true,
);
document.addEventListener(
  'keydown',
  (e) => {
    const sel = e.target;
    if (
      !sel ||
      sel.tagName !== 'SELECT' ||
      sel.disabled ||
      sel.multiple ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      wsSelectOpen(sel);
    }
  },
  true,
);

/* on a narrow window the workspace sidebar is a drawer: a tap outside it, Esc or choosing something
   closes it */
document.addEventListener(
  'click',
  (e) => {
    const r = document.getElementById('wsroot');
    if (!r || !r.classList.contains('side-open')) return;
    if (e.target.closest('.ws-sidebtn')) return;
    const side = e.target.closest('#wside');
    if (
      !side ||
      e.target.closest('[data-wsa="open-item"],[data-wsa="open-proj"],[data-wsa="all-proj"]')
    )
      setTimeout(() => r.classList.remove('side-open'), 0);
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const r = document.getElementById('wsroot');
    if (r && r.classList.contains('side-open') && !document.querySelector('.modal,.ws-pop'))
      r.classList.remove('side-open');
  }
});
/* the column icon of the canvas */
Object.assign(WSI, {
  cols:
    '<rect x="3.5" y="4" width="5.2" height="16" rx="1.4"/>' +
    '<rect x="9.4" y="4" width="5.2" height="10" rx="1.4"/>' +
    '<rect x="15.3" y="4" width="5.2" height="13" rx="1.4"/>',
});
