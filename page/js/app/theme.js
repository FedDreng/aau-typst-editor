/*
 * The theme (automatic, light or dark) and the settings dialog behind the gear
 * button.
 */

function applyTheme(t) {
  const r = document.documentElement;
  if (t === 'light' || t === 'dark') r.dataset.theme = t;
  else delete r.dataset.theme;
}
applyTheme(store.get('aau:theme'));

/* ---------- the settings ---------- */

const ON_OFF = [
  ['on', 'On'],
  ['off', 'Off'],
];
// a row of buttons to pick one of; `name`: which setting (see SETTINGS)
const segHtml = (name, options, now) =>
  `<div class="seg">` +
  options
    .map(
      ([v, t]) =>
        `<button data-set="${name}" data-v="${v}" class="${v === now ? 'on' : ''}">${t}</button>`,
    )
    .join('') +
  `</div>`;
const onOff = (on) => (on ? 'on' : 'off');
// what picking `v` does, by the setting's name
const SETTINGS = {
  theme(v) {
    store.set('aau:theme', v);
    applyTheme(v);
  },
  spell(v) {
    store.set('aau:spell', v);
    applySpell();
  },
  autocorrect(v) {
    store.set('aau:autocorrect', v);
  },
  font(v) {
    store.set('aau:efont', v);
    applyEFont();
  },
  follow(v) {
    pvFollowSet(v === 'on');
  },
  vim(v) {
    store.set('aau:vim', v);
    if (view) C.setVim(view, vimOn());
  },
  async pokes(v) {
    const r = await api('PUT', 'me', { noPoke: v === 'off' });
    me.noPoke = r.noPoke;
  },
};
function settingsHtml() {
  const theme = store.get('aau:theme'),
    p = (text) => `<p class="mm">${text}</p>`;
  return (
    `<b>Settings</b>` +
    p('Theme') +
    segHtml(
      'theme',
      [
        ['auto', 'Auto'],
        ['light', 'Light'],
        ['dark', 'Dark'],
      ],
      ['light', 'dark'].includes(theme) ? theme : 'auto',
    ) +
    p(`Auto follows your device's light or dark setting.`) +
    p('Spell check in the editor') +
    segHtml('spell', ON_OFF, onOff(spellOn())) +
    `<div style="margin:8px 0 6px">${ddHtml('splang', SPELL_LANGS, spellLang())}</div>` +
    p(
      `Underlines misspelled words in normal text only (never code, math or links). ` +
        `Right-click an underlined word for suggestions. Words you added: ` +
        `<span id="dcnt">${personalDict().size}</span> ` +
        `<button class="dclear" data-dview>View</button> ` +
        `<button class="dclear" data-dclear>Clear</button>`,
    ) +
    p('Auto-correct common typos while you type') +
    segHtml('autocorrect', ON_OFF, onOff(acOn())) +
    p(
      `Only fixes everyday typos in normal text. Press Backspace right after a correction ` +
        `to undo it.`,
    ) +
    p('Font of the Typst markup') +
    segHtml('font', EFONTS, store.get('aau:efont') || 'default') +
    p(
      `Default is the monospace font. Atkinson Hyperlegible Mono is made to be easy to tell ` +
        `letters apart, and OpenDyslexic is made for readers with dyslexia.`,
    ) +
    p('Preview follows your cursor') +
    segHtml('follow', ON_OFF, onOff(store.get('aau:pvfollow') === 'on')) +
    p(
      `The preview scrolls to the text you are working on in the markup. There is also a ` +
        `button for it above the preview.`,
    ) +
    p('Vim keys in the editor') +
    segHtml('vim', ON_OFF, onOff(vimOn())) +
    p(
      `Normal, insert and visual modes with the usual Vim commands (:w is not needed, ` +
        `everything saves by itself).`,
    ) +
    p('Pokes from your teammates') +
    segHtml(
      'pokes',
      [
        ['on', 'Allowed'],
        ['off', 'Off'],
      ],
      onOff(!(me && me.noPoke)),
    ) +
    (qnPhone()
      ? ''
      : p('Your notes on your phone') +
        `<div class="row"><button data-phone="1">Show me how…</button></div>`) +
    (me && me.admin
      ? p('Administration') +
        `<div class="row"><button data-adm="1">Admin tools…</button></div>`
      : '') +
    `<div class="row"><button data-r="x">Close</button></div>`
  );
}
$('gear').onclick = () =>
  modal((c, done) => {
    c.innerHTML = settingsHtml();
    c.querySelectorAll('[data-set]').forEach((b) => {
      b.onclick = async () => {
        const { set, v } = b.dataset;
        try {
          await SETTINGS[set](v);
        } catch (x) {
          return toast(x.message);
        }
        c.querySelectorAll(`[data-set=${set}]`).forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    c.querySelector('[data-dview]').onclick = async () => {
      await showPersonal();
      c.querySelector('#dcnt').textContent = personalDict().size;
    };
    c.querySelector('[data-dclear]').onclick = () => {
      clearPersonal();
      c.querySelector('#dcnt').textContent = '0';
      toast('Your added words were cleared');
    };
    const phone = c.querySelector('[data-phone]');
    if (phone)
      phone.onclick = () => {
        done(null);
        phoneGuide();
      };
    const adm = c.querySelector('[data-adm]');
    if (adm)
      adm.onclick = () => {
        done(null);
        adminTools();
      };
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
