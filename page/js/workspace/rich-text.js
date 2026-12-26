/*
 * Text with a little Markdown (WSRT), for descriptions, agendas and what was
 * said at a meeting: shown with its lists and bold words, and a plain text box
 * while you type in it. Several people can type in the same one at once.
 *
 * WSRT.html() gives the field, WSRT.bind() makes the ones in a window work:
 *   get(key)        the text now
 *   put(key, text)  somebody typed: called for every change
 */
const WSRT = (function () {
  const LI = /^(\s*)([-*]|(\d{1,3})([.)]))\s+/;
  let down = false; // is the mouse button (or a finger) down?
  const after = [];
  document.addEventListener('pointerdown', () => (down = true), true);
  for (const n of ['pointerup', 'pointercancel'])
    document.addEventListener(
      n,
      () => {
        down = false;
        setTimeout(() => after.splice(0).forEach((f) => f()), 0);
      },
      true,
    );

  const view = (text, can) =>
    `<div class="ws-rtv cv-tx"${can ? ' tabindex="0" role="button" title="Click to edit"' : ''}>` +
    `${wsMd(text)}</div>`;
  const area = (key, text, name, hint) =>
    `<textarea class="ws-desc" data-rt="${esc(key)}" rows="3" placeholder="${esc(hint)}" ` +
    `aria-label="${esc(name)}">${esc(text)}</textarea>`;
  // `typing`: the key of the field somebody is typing in
  function html({ key, name, text, hint, can, typing }) {
    const edit = can && (typing === key || !String(text || '').trim());
    return (
      `<div class="ws-rt" data-key="${esc(key)}" data-name="${esc(name)}" ` +
      `data-hint="${esc(hint)}">` +
      `${edit ? area(key, text || '', name, hint) : view(text, can)}</div>`
    );
  }

  // puts text in at the cursor, so that Ctrl+Z of the browser still works
  function type(t, from, to, text) {
    t.setSelectionRange(from, to);
    let ok = false;
    try {
      ok = document.execCommand(text ? 'insertText' : 'delete', false, text);
    } catch {}
    if (ok) return;
    t.setRangeText(text, from, to, 'end');
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // Enter in a list starts the next item, and in an empty item ends the list
  function enter(e) {
    const t = e.target,
      at = t.selectionStart,
      v = t.value,
      from = v.lastIndexOf('\n', at - 1) + 1,
      m = LI.exec(v.slice(from, at));
    if (!m || at !== t.selectionEnd) return;
    e.preventDefault();
    const end = v.indexOf('\n', at),
      rest = v.slice(from + m[0].length, end < 0 ? v.length : end);
    if (!rest.trim()) return type(t, from, end < 0 ? v.length : end, '');
    type(t, at, at, '\n' + m[1] + (m[3] ? +m[3] + 1 + m[4] : m[2]) + ' ');
  }

  function bind(c, { get, put, can, fit, drawn }) {
    let typing = '';
    const field = (key) =>
      [...c.querySelectorAll('.ws-rt')].find((x) => x.dataset.key === key && x.isConnected);
    const paint = (box, edit) => {
      const { key, name, hint } = box.dataset;
      box.innerHTML = edit ? area(key, get(key), name, hint) : view(get(key), can);
      const t = box.querySelector('textarea');
      if (t) fit(t);
      if (drawn) drawn();
      return t;
    };
    const open = (box) => {
      typing = box.dataset.key;
      const t = paint(box, true);
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    };
    c.addEventListener('focusin', (e) => {
      if (e.target.dataset.rt) typing = e.target.dataset.rt;
    });
    c.addEventListener('focusout', (e) => {
      const key = e.target.dataset.rt;
      if (!key) return;
      typing = '';
      const back = () => {
        const box = field(key);
        if (box && typing !== key && get(key).trim()) paint(box, false);
      };
      // (not between pressing a button and letting go: the button would move away)
      if (down) after.push(back);
      else back();
    });
    c.addEventListener('input', (e) => {
      if (can && e.target.dataset.rt) put(e.target.dataset.rt, e.target.value);
    });
    c.addEventListener('click', (e) => {
      const v = can && e.target.closest('.ws-rtv');
      if (v && !e.target.closest('a,button') && getSelection().isCollapsed)
        open(v.closest('.ws-rt'));
    });
    c.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      if (e.target.dataset.rt && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) enter(e);
      else if (can && e.target.classList.contains('ws-rtv')) {
        e.preventDefault();
        open(e.target.closest('.ws-rt'));
      }
    });
    return {
      typing: () => typing,
      // somebody else typed: put it in, and keep the cursor where it is in the text
      sync() {
        for (const box of c.querySelectorAll('.ws-rt')) {
          const t = box.querySelector('textarea'),
            now = get(box.dataset.key);
          if (!t) {
            paint(box, false);
            continue;
          }
          const was = t.value;
          if (was === now) continue;
          const { at, cut, add } = wsDiff(was, now),
            to = (p) => (p <= at ? p : p >= at + cut ? p + add.length - cut : at + add.length),
            [a, b] = [to(t.selectionStart), to(t.selectionEnd)];
          t.value = now;
          if (typing === box.dataset.key) t.setSelectionRange(a, b);
          fit(t);
        }
      },
    };
  }
  return { bind, html };
})();
