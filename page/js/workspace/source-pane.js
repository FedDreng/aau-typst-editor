/*
 * The source beside the list in Sources: what it is, who has read it, the
 * projects that have it with the @key to cite it by, its tags and its notes.
 * On a phone it takes the place of the list.
 *
 * The parts are drawn one by one, and only when they changed, so what you are
 * typing stays when somebody else changes the source.
 */

const WSSP = (function () {
  const STATE = [
    [0, 'To read'],
    [1, 'Reading'],
    [2, 'Read'],
  ];
  const drafts = new Map(); // a note you have not added yet: the source's id → { t, p }
  let pane = null,
    cur = null; // the source in it

  const readersHtml = (s, size) =>
    SRCI.readers(s)
      .map(
        ({ e, v }) =>
          `<span class="sr-who${v === 2 ? ' done' : ''}" title="${esc(wsPerson(e).name)} ` +
          `${v === 2 ? 'has read it' : 'is reading it'}">${wsAvatar(e, size)}` +
          `${v === 2 ? wsIc('check', 10) : ''}</span>`,
      )
      .join('');

  // what stays while you look at one source
  const shellHtml = (can) =>
    `<div class="sr-ph"><button type="button" class="wsbtn gh sr-back" data-sr="back">` +
    `${wsIc('left', 16)}Sources</button><h3 class="sr-h"></h3>` +
    (can
      ? `<button type="button" class="wsbtn gh sq" data-sr="more" title="More" ` +
        `aria-label="More">${wsIc('more')}</button>`
      : '') +
    `</div><div class="sr-i"></div>` +
    `<div class="sr-st"><span class="ws-seg">` +
    STATE.map(
      ([v, t]) =>
        `<button type="button" data-sr="state" data-v="${v}"${can ? '' : ' disabled'}>${t}` +
        `</button>`,
    ).join('') +
    `</span><span class="sr-r"></span></div>` +
    `<h4>In your projects</h4><div class="sr-ps"></div>` +
    (can
      ? `<button type="button" class="wsbtn" data-sr="add">${wsIc('plus', 15)}Add to project` +
        `</button>`
      : '') +
    `<h4>Tags</h4><div class="sr-c"><span class="sr-l"></span>` +
    (can
      ? `<input type="text" class="sr-tagin" list="sr-tags" maxlength="40" ` +
        `placeholder="Add a tag" aria-label="Add a tag" autocomplete="off">` +
        `<datalist id="sr-tags"></datalist>`
      : '') +
    `</div><h4>Notes</h4><div class="sr-notes"></div>` +
    (can
      ? `<div class="sr-new"><textarea rows="3" maxlength="4000" aria-label="A new note" ` +
        `placeholder="What is it good for? A quote, a number, an idea…"></textarea>` +
        `<div><input type="text" maxlength="20" placeholder="Page" aria-label="Page">` +
        `<button type="button" class="wsbtn" data-sr="note">Add note</button></div></div>`
      : '');

  const infoHtml = (s) => {
    const u = SRCI.link(s),
      names = SRCI.authors(s).split(/\s+and\s+/i).join('; ');
    return (
      esc([names, BIBLIB.yearOf(s.f), SRCI.venue(s)].filter(Boolean).join(' · ')) +
      (u
        ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${wsIc('link', 14)}` +
          `<span>${esc(u.replace(/^https?:\/\/(www\.)?/, ''))}</span></a>`
        : '')
    );
  };
  // (`uses` is null until the server has told which projects have it)
  function projectsHtml(uses) {
    if (!uses) return '';
    if (!uses.length)
      return `<p class="sr-none">Not in a project yet. Add it to one to cite it there.</p>`;
    return uses
      .map(
        ({ p, ref }) =>
          `<div class="sr-p"><button type="button" class="sr-pn" data-sr="open" ` +
          `data-c="${esc(p.code)}" title="Open ${esc(p.title)}">${wsIc('docs', 15)}` +
          `<span>${esc(p.title)}</span></button>` +
          `<small>${ref.cites ? `cited ${ref.cites}×` : 'not cited'}</small>` +
          `<button type="button" class="sr-key" data-sr="key" data-k="@${esc(ref.key)}" ` +
          `title="Copy"><span>@${esc(ref.key)}</span>${wsIc('copy', 13)}</button></div>`,
      )
      .join('');
  }
  const tagHtml = (t, can) =>
    `<span class="ws-chip ws-tone" style="${wsTone(-1)}">${esc(t)}` +
    (can
      ? `<button type="button" data-sr="untag" data-t="${esc(t)}" ` +
        `aria-label="Remove the tag ${esc(t)}">${wsIc('x', 11)}</button>`
      : '') +
    `</span>`;
  const noteHtml = (n, can) =>
    `<div class="sr-note">${wsAvatar(n.by, 24)}<div><small>` +
    `${esc(wsPerson(n.by).name)}${n.p ? ` · ${esc(SRCI.pageOf(n))}` : ''}</small>` +
    `<div class="sr-nt">${esc(n.t)}</div></div>` +
    (can && n.by === me.email
      ? `<button type="button" class="wsbtn gh sq" data-sr="delnote" data-n="${esc(n.id)}" ` +
        `title="Delete this note" aria-label="Delete this note">${wsIc('trash', 14)}</button>`
      : '') +
    `</div>`;

  function part(sel, html) {
    const el = pane.querySelector(sel);
    if (!el || el.dataset.h === html) return;
    el.innerHTML = html;
    el.dataset.h = html;
    fillAvatars(el);
  }
  const noteFields = () => [
    pane.querySelector('.sr-new textarea'),
    pane.querySelector('.sr-new input'),
  ];
  // `s` is the source, `uses` the projects that have it, `tags` every tag in the list
  function draw(el, s, uses, tags) {
    pane = el;
    cur = s || null;
    pane.hidden = !s;
    if (!s) return;
    const can = WS.canEdit(),
      shell = s.id + can;
    if (pane.dataset.for !== shell) {
      pane.innerHTML = shellHtml(can);
      pane.dataset.for = shell;
      pane.scrollTop = 0;
      const d = drafts.get(s.id);
      if (can && d) noteFields().forEach((i, n) => (i.value = n ? d.p : d.t));
    }
    part('.sr-h', esc(SRCI.title(s)));
    part('.sr-i', infoHtml(s));
    part('.sr-st .sr-r', readersHtml(s, 22));
    for (const b of pane.querySelectorAll('[data-v]')) {
      const on = +b.dataset.v === SRCI.stateOf(s, me.email);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    }
    part('.sr-ps', projectsHtml(uses));
    const own = SRCI.tagsOf(s);
    part('.sr-l', own.map((t) => tagHtml(t, can)).join(''));
    part(
      '#sr-tags',
      tags
        .filter((t) => !own.includes(t))
        .map((t) => `<option value="${esc(t)}">`)
        .join(''),
    );
    part(
      '.sr-notes',
      SRCI.notes(s)
        .map((n) => noteHtml(n, can))
        .join('') || '<p class="sr-none">No notes yet.</p>',
    );
  }

  const set = (f) => {
    WSD.stop(); // (Ctrl+Z takes back this alone)
    WSD.setSrc(cur.id, f);
  };
  function addNote() {
    const [text, page] = noteFields(),
      t = text.value.trim();
    if (!t) return text.focus();
    set({
      ['n:' + wsId()]: {
        by: me.email,
        at: Date.now(),
        t,
        p: page.value.trim().replace(/^(p|pp|s|side|page)\.?\s*/i, ''),
      },
    });
    drafts.delete(cur.id);
    text.value = page.value = '';
    text.focus();
  }
  function addTag(input) {
    const own = SRCI.tagsOf(cur),
      all = SRCI.splitTags([...own, input.value].join(','));
    input.value = '';
    if (all.length > own.length) set({ tags: all });
  }
  async function copyKey(key) {
    try {
      await navigator.clipboard.writeText(key);
      toast(`${key} copied`);
    } catch {
      toast('It could not be copied. Cite it with ' + key);
    }
  }
  // a click on one of its buttons; true when it was one of these
  function click(a, b) {
    if (!cur) return false;
    if (a === 'key') copyKey(b.dataset.k);
    else if (!WS.canEdit()) return false;
    else if (a === 'state') WSD.setSrc(cur.id, { ['s:' + me.email]: +b.dataset.v || null });
    else if (a === 'note') addNote();
    else if (a === 'delnote') {
      set({ [b.dataset.n]: null });
      toast(`Note deleted. ${wsKbd('Ctrl')}+Z brings it back`);
    } else if (a === 'untag') {
      const left = SRCI.tagsOf(cur).filter((t) => t !== b.dataset.t);
      set({ tags: left.length ? left : null });
    } else return false;
    return true;
  }
  function typed(e) {
    if (!cur || !e.target.closest('.sr-new')) return;
    const [t, p] = noteFields();
    drafts.set(cur.id, { t: t.value, p: p.value });
  }
  function key(e) {
    if (!cur || e.isComposing) return;
    const tag = e.target.classList.contains('sr-tagin'),
      enter = e.key === 'Enter';
    if (tag && (enter || e.key === ',')) {
      e.preventDefault();
      addTag(e.target);
    } else if (enter && e.target.closest('.sr-new')) {
      // (in the note itself, Enter is a new line)
      if (e.target.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey) return;
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      addNote();
    }
  }
  return {
    readersHtml,
    draw,
    click,
    typed,
    key,
    // leaving a tag you typed adds it too
    left: (e) => cur && e.target.classList.contains('sr-tagin') && addTag(e.target),
    reset() {
      drafts.clear();
      cur = null;
    },
  };
})();
for (const [type, does] of [
  ['input', WSSP.typed],
  ['keydown', WSSP.key],
  ['change', WSSP.left],
])
  document.addEventListener(type, (e) => {
    if (e.target.closest && e.target.closest('.sr-pane')) does(e);
  });
