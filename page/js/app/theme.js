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
$('gear').onclick = () =>
  modal((c, done) => {
    const cur = ['light', 'dark'].includes(store.get('aau:theme'))
      ? store.get('aau:theme')
      : 'auto';
    c.innerHTML =
      `<b>Settings</b><p class="mm">Theme</p><div class="seg">` +
      [
        ['auto', 'Auto'],
        ['light', 'Light'],
        ['dark', 'Dark'],
      ]
        .map(([k, l]) => `<button data-t="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`)
        .join('') +
      `</div>` +
      `<p class="mm">Auto follows your device's light or dark setting.</p>` +
      `<p class="mm">Spell check in the editor</p><div class="seg">` +
      `<button data-sp="on" class="${spellOn() ? 'on' : ''}">On</button>` +
      `<button data-sp="off" class="${spellOn() ? '' : 'on'}">Off</button>` +
      `</div><div style="margin:8px 0 6px">` +
      ddHtml('splang', SPELL_LANGS, spellLang()) +
      `</div>` +
      `<p class="mm">Underlines misspelled words in normal text only (never code, ` +
      `math or links). Right-click an underlined word for suggestions. Words you ` +
      `added: <span id="dcnt">${personalDict().size}` +
      `</span> <button class="dclear" data-dclear>Clear</button></p>` +
      `<p class="mm">Auto-correct common typos while you type</p>` +
      `<div class="seg"><button data-ac="on" class="${acOn() ? 'on' : ''}">On</button>` +
      `<button data-ac="off" class="${acOn() ? '' : 'on'}">Off</button></div>` +
      `<p class="mm">Only fixes everyday typos in normal text. Press Backspace ` +
      `right after a correction to undo it.</p>` +
      `<p class="mm">Vim keys in the editor</p><div class="seg">` +
      `<button data-vim="on" class="${vimOn() ? 'on' : ''}">On</button>` +
      `<button data-vim="off" class="${vimOn() ? '' : 'on'}">Off</button></div>` +
      `<p class="mm">Normal, insert and visual modes with the usual Vim commands ` +
      `(:w is not needed, everything saves by itself).</p>` +
      `<p class="mm">Pokes from your teammates</p><div class="seg">` +
      `<button data-pk="on" class="${me && me.noPoke ? '' : 'on'}">Allowed</button>` +
      `<button data-pk="off" class="${me && me.noPoke ? 'on' : ''}">Off</button>` +
      `</div>` +
      (me && me.admin
        ? '<p class="mm">Administration</p><div class="row">' +
          '<button data-adm="1">Admin tools…</button></div>'
        : '') +
      `<div class="row"><button data-r="x">Close</button></div>`;
    c.querySelectorAll('[data-sp]').forEach(
      (b) =>
        (b.onclick = () => {
          store.set('aau:spell', b.dataset.sp);
          c.querySelectorAll('[data-sp]').forEach((x) => x.classList.toggle('on', x === b));
          applySpell();
        }),
    );
    c.querySelectorAll('[data-vim]').forEach(
      (b) =>
        (b.onclick = () => {
          store.set('aau:vim', b.dataset.vim);
          c.querySelectorAll('[data-vim]').forEach((x) => x.classList.toggle('on', x === b));
          if (view) C.setVim(view, vimOn());
        }),
    );
    c.querySelectorAll('[data-pk]').forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            const r = await api('PUT', 'me', { noPoke: b.dataset.pk === 'off' });
            me.noPoke = r.noPoke;
            c.querySelectorAll('[data-pk]').forEach((x) => x.classList.toggle('on', x === b));
          } catch (x) {
            toast(x.message);
          }
        }),
    );
    c.querySelectorAll('[data-ac]').forEach(
      (b) =>
        (b.onclick = () => {
          store.set('aau:autocorrect', b.dataset.ac);
          c.querySelectorAll('[data-ac]').forEach((x) => x.classList.toggle('on', x === b));
        }),
    );
    const dcl = c.querySelector('[data-dclear]');
    if (dcl)
      dcl.onclick = () => {
        clearPersonal();
        const n = c.querySelector('#dcnt');
        if (n) n.textContent = '0';
        toast('Your added words were cleared');
      };
    {
      const vp = [...c.querySelectorAll('p.mm')].find((p) => /^Vim keys/.test(p.textContent));
      if (vp) {
        const cf = store.get('aau:efont') || 'default',
          pf = store.get('aau:pvfollow') === 'on';
        const w = document.createElement('div');
        w.style.display = 'contents';
        w.innerHTML =
          `<p class="mm">Font of the Typst markup</p><div class="seg">` +
          EFONTS.map(
            ([k, l]) => `<button data-ef="${k}" class="${cf === k ? 'on' : ''}">${l}</button>`,
          ).join('') +
          `</div>` +
          `<p class="mm">Default is the monospace font. Atkinson Hyperlegible Mono ` +
          `is made to be easy to tell letters apart, and OpenDyslexic is made for readers ` +
          `with dyslexia.</p><p class="mm">Preview follows your cursor</p>` +
          `<div class="seg"><button data-pfo="on" class="${pf ? 'on' : ''}">On</button>` +
          `<button data-pfo="off" class="${pf ? '' : 'on'}">Off</button></div>` +
          `<p class="mm">The preview scrolls to the text you are working on in the ` +
          `markup. There is also a button for it above the preview.</p>`;
        vp.before(...w.childNodes);
        c.querySelectorAll('[data-ef]').forEach(
          (b) =>
            (b.onclick = () => {
              store.set('aau:efont', b.dataset.ef);
              c.querySelectorAll('[data-ef]').forEach((x) => x.classList.toggle('on', x === b));
              applyEFont();
            }),
        );
        c.querySelectorAll('[data-pfo]').forEach(
          (b) =>
            (b.onclick = () => {
              pvFollowSet(b.dataset.pfo === 'on');
              c.querySelectorAll('[data-pfo]').forEach((x) => x.classList.toggle('on', x === b));
            }),
        );
      }
    }
    const adm = c.querySelector('[data-adm]');
    if (adm)
      adm.onclick = () => {
        done(null);
        adminTools();
      };
    c.querySelectorAll('[data-t]').forEach(
      (b) =>
        (b.onclick = () => {
          store.set('aau:theme', b.dataset.t);
          applyTheme(b.dataset.t);
          c.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x === b));
        }),
    );
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
