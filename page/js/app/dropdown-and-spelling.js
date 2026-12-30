/*
 * The drop-down lists the page draws itself (ddOpen; ddOn says what each one
 * does when you pick something), and the glue to the spell checker: languages
 * and your personal dictionary.
 */

const SPELL_LANGS = [
  ['', 'Automatic (from your document)'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['da', 'Dansk'],
  ['de', 'Deutsch'],
  ['nb', 'Norsk'],
  ['fr', 'Français'],
  ['es', 'Español'],
];
const ddOn = {};
function ddHtml(id, items, cur) {
  const c = items.find((x) => x[0] === cur) || items[0] || ['', ''];
  return (
    `<div class="dd" data-dd="${esc(id)}">` +
    `<button type="button" class="ddb" aria-haspopup="listbox" aria-expanded="false">` +
    `<span class="ddv">${esc(c[1])}</span>` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/>` +
    `</svg></button><div class="ddl" role="listbox" hidden>` +
    items
      .map(
        ([v, l]) =>
          `<button type="button" role="option" class="ddo${v === c[0] ? ' on' : ''}" data-v="${esc(v)}" aria-selected="` +
          `${v === c[0]}"><span class="ddt">${esc(l)}</span>` +
          `<svg class="ddk" viewBox="0 0 24 24" aria-hidden="true">` +
          `<path d="m5 12.5 4.5 4.5L19 7"/></svg></button>`,
      )
      .join('') +
    `</div></div>`
  );
}
function ddClose(except) {
  document.querySelectorAll('.dd.open').forEach((d) => {
    if (d === except) return;
    d.classList.remove('open', 'up');
    d.querySelector('.ddl').hidden = true;
    d.querySelector('.ddb').setAttribute('aria-expanded', 'false');
  });
}
function ddOpen(d) {
  ddClose(d);
  const l = d.querySelector('.ddl');
  l.hidden = false;
  d.classList.add('open');
  d.querySelector('.ddb').setAttribute('aria-expanded', 'true');
  d.classList.remove('up');
  const r = l.getBoundingClientRect();
  if (r.bottom > innerHeight - 8 && d.getBoundingClientRect().top > r.height + 16)
    d.classList.add('up');
  const on = l.querySelector('.ddo.on') || l.querySelector('.ddo');
  if (on) {
    on.focus({ preventScroll: true });
    on.scrollIntoView({ block: 'nearest' });
  }
}
document.addEventListener('click', (e) => {
  const d = e.target.closest && e.target.closest('.dd');
  if (!d) {
    ddClose();
    return;
  }
  const opt = e.target.closest('.ddo');
  if (opt) {
    const v = opt.dataset.v;
    d.querySelector('.ddv').textContent = opt.querySelector('.ddt').textContent;
    d.querySelectorAll('.ddo').forEach((o) => {
      const on = o === opt;
      o.classList.toggle('on', on);
      o.setAttribute('aria-selected', String(on));
    });
    ddClose();
    d.querySelector('.ddb').focus();
    const fn = ddOn[d.dataset.dd];
    if (fn) fn(v);
    return;
  }
  if (e.target.closest('.ddb')) {
    d.classList.contains('open') ? ddClose() : ddOpen(d);
  }
});
document.addEventListener(
  'keydown',
  (e) => {
    const d = e.target.closest && e.target.closest('.dd');
    if (!d) return;
    const open = d.classList.contains('open'),
      opts = [...d.querySelectorAll('.ddo')],
      i = opts.indexOf(document.activeElement);
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      ddClose();
      d.querySelector('.ddb').focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return ddOpen(d);
      const n = e.key === 'ArrowDown' ? Math.min(opts.length - 1, i + 1) : Math.max(0, i - 1);
      opts[n].focus();
      opts[n].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      opts[0].focus();
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      opts[opts.length - 1].focus();
    } else if (e.key === 'Tab' && open) ddClose();
  },
  true,
);
ddOn.pmain = (v) => setMain(v);
ddOn.splang = (v) => {
  store.set('aau:spelllang', v);
  applySpell();
};

/* spell checker: the editor underlines misspelled words in normal text and offers suggestions on
   right-click */
let pdCache = null;
const personalDict = () => {
  if (!pdCache) {
    try {
      pdCache = new Set(JSON.parse(store.get('aau:dict') || '[]'));
    } catch {
      pdCache = new Set();
    }
  }
  return pdCache;
};
function addPersonal(w) {
  const s = personalDict();
  s.add(w);
  store.set('aau:dict', JSON.stringify([...s].slice(-2000)));
}
function clearPersonal() {
  pdCache = new Set();
  store.set('aau:dict', '[]');
  if (view) C.refreshSpell(view);
}
function removePersonal(w) {
  const s = personalDict();
  s.delete(w);
  store.set('aau:dict', JSON.stringify([...s]));
  if (view) C.refreshSpell(view);
}
// The words you added, from A to Z, each with a button to take it out again.
const showPersonal = () =>
  modal((c, done) => {
    const paint = () => {
      const words = [...personalDict()].sort((a, b) => a.localeCompare(b));
      c.innerHTML =
        `<b>Words you added</b>` +
        (words.length
          ? `<p class="mm">The spell checker leaves these alone. They are kept in this ` +
            `browser.</p>` +
            `<div class="pwords">` +
            words
              .map(
                (w) =>
                  `<span>${esc(w)}<button data-w="${esc(w)}" title="Remove" ` +
                  `aria-label="Remove ${esc(w)}">${IC.x}</button></span>`,
              )
              .join('') +
            `</div>`
          : `<p class="mm">None yet. Right-click an underlined word in the editor to add it.</p>`) +
        `<div class="row"><button class="primary" data-r="x">Done</button></div>`;
      c.querySelector('[data-r=x]').onclick = () => done(null);
    };
    paint();
    c.querySelector('[data-r=x]').focus();
    c.addEventListener('click', (e) => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      const list = c.querySelector('.pwords'),
        at = list.scrollTop,
        i = [...list.querySelectorAll('button')].indexOf(b);
      removePersonal(b.dataset.w);
      paint();
      // stay where you were in the list, at the next word
      const now = c.querySelector('.pwords'),
        left = now ? [...now.querySelectorAll('button')] : [];
      if (now) now.scrollTop = at;
      (left[Math.min(i, left.length - 1)] || c.querySelector('[data-r=x]')).focus();
    });
  });
const spellEnabledNow = () => spellOn() && /\.(typ|md|txt)$/i.test(active || '');
let spellErrShown = false;
const spellErr = (m) => {
  if (spellErrShown) return;
  spellErrShown = true;
  toast('The spell checker could not load its dictionary. Try reloading the page.');
};
