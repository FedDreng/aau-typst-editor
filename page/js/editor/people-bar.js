/* The people bar at the top of a project: one round picture per person, no names.
   Pointing at a picture (or tabbing to it) shows a small card with their name and
   where they are working: the file and the line. Clicking still opens the menu with
   "Go to their cursor" and "Poke" (see chipMenu in main-document.js). */

const PEOPLE_MAX = 5; // more people than this fold into a "+N" circle

// Where someone's cursor is: the file and a 1-based line number, or just the file.
function personWhere(s) {
  if (!s.file) return null;
  const out = { file: s.file, line: 0 };
  const t = files && files.get(s.file);
  const cur = s.cursor && (s.cursor.head || s.cursor.anchor);
  if (!t || !cur) return out;
  try {
    const ap = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(cur),
      ydoc,
    );
    if (ap && ap.type === t) {
      const before = t.toString().slice(0, ap.index);
      out.line = before.split('\n').length;
    }
  } catch {}
  return out;
}

// The text of the card for one person (by awareness client id), as HTML.
function personCardHtml(id) {
  const s = provider && provider.awareness.getStates().get(id);
  if (!s || !s.user) {
    // someone who dropped out a moment ago (see PEOPLE_STAY below)
    const p = [...peopleKnown.values()].find((x) => x.id === id && x.gone);
    return p ? `<b>${esc(p.s.user.name)}</b><br>Away for a moment` : '';
  }
  if (id === provider.awareness.clientID) return `<b>${esc(s.user.name)}</b> (you)`;
  const w = personWhere(s);
  const where = !w
    ? 'Not in a file'
    : `In <b>${esc(w.file)}</b>` + (w.line ? `, line ${w.line}` : '');
  return `<b>${esc(s.user.name)}</b><br>${where}<br><small>Click for options</small>`;
}

// The people one picture does not cover: the names behind the "+N" circle.
let peopleMore = [];

/* Keeping the bar still. Two things made the pictures jump and flash:
   - Someone with the project in a background tab drops out now and then: the browser slows
     the tab down, so it is late saying "still here", and comes back a moment later with a
     new place in the list.
   - Redrawing the whole bar threw the pictures away, and they loaded again.
   So each person keeps the place they first got, someone who drops out stays for a while
   (PEOPLE_STAY), and the bar only adds, removes or changes the one picture that changed. */
const PEOPLE_STAY = 90e3;
let peopleFor = null, // the provider the lists below are about (they start over per project)
  peopleOrder = 0;
const peopleKnown = new Map(); // person key -> { n: order, id, s: state, gone: time or 0 }

// One person, even with the project open in two tabs: their account, or name and colour.
const personKey = (s) => (s.user.ah ? 'a' + s.user.ah : 'n' + s.user.name + s.user.color);

// The people to show, in a fixed order: by when they came, you last.
function peopleList() {
  if (peopleFor !== provider) {
    peopleFor = provider;
    peopleKnown.clear();
    $('users').textContent = '';
  }
  const me = provider.awareness.clientID,
    now = Date.now(),
    here = new Map();
  for (const [id, s] of provider.awareness.getStates()) {
    if (!s.user) continue;
    const k = personKey(s);
    // with two tabs open, your own tab counts as you
    if (!here.has(k) || id === me) here.set(k, [id, s]);
  }
  for (const [k, [id, s]] of here) {
    const p = peopleKnown.get(k);
    if (p) Object.assign(p, { id, s, gone: 0 });
    else peopleKnown.set(k, { n: ++peopleOrder, id, s, gone: 0 });
  }
  for (const [k, p] of peopleKnown) {
    if (here.has(k)) continue;
    if (!p.gone) p.gone = now;
    if (now - p.gone > PEOPLE_STAY) peopleKnown.delete(k);
  }
  // check back once someone who left has been gone long enough to take away
  if ([...peopleKnown.values()].some((p) => p.gone)) {
    clearTimeout(peopleList.t);
    peopleList.t = setTimeout(renderUsers, PEOPLE_STAY + 1000);
  }
  const mine = (p) => p.id === me;
  return [...peopleKnown.entries()]
    .sort((a, b) => mine(a[1]) - mine(b[1]) || a[1].n - b[1].n)
    .map(([k, p]) => ({ k, id: p.id, s: p.s, me: mine(p), away: !!p.gone }));
}

// One picture: made once per person, and changed in place after that.
function personChip(p) {
  let el = $('users').querySelector(`[data-pk="${CSS.escape(p.k)}"]`);
  const u = p.s.user,
    look = [u.name, u.color, u.ah, u.av].join('\n');
  if (!el) {
    el = document.createElement('span');
    el.className = 'chip face';
    el.dataset.pk = p.k;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  }
  if (el.dataset.look !== look) {
    // only when their name, colour or picture changed: this loads the picture again
    el.dataset.look = look;
    el.style.setProperty('--ring', safeColor(u.color) || 'var(--border)');
    el.innerHTML = avatarHtml(u, 24);
    fillAvatars(el);
  }
  el.dataset.cid = p.id;
  el.classList.toggle('me', p.me);
  el.classList.toggle('away', p.away);
  el.setAttribute('aria-label', p.me ? 'You' : u.name);
  return el;
}

function renderUsers() {
  if (!provider) return;
  // in a workspace the bar is only about the others: the gear has your place there
  const list = peopleList().filter((p) => !(p.me && proj && proj.ws));
  const shown = list.length > PEOPLE_MAX + 1 ? list.slice(0, PEOPLE_MAX) : list;
  peopleMore = list.slice(shown.length).map((p) => p.s.user.name);
  const want = shown.map(personChip);
  if (peopleMore.length) {
    let more = $('users').querySelector('[data-more]');
    if (!more) {
      more = document.createElement('span');
      more.className = 'chip face more';
      more.dataset.more = '';
      more.tabIndex = 0;
    }
    more.textContent = '+' + peopleMore.length;
    more.setAttribute('aria-label', peopleMore.length + ' more');
    want.push(more);
  }
  // take away who is no longer shown, and put the rest in order without remaking them
  const box = $('users');
  for (const el of [...box.children]) if (!want.includes(el)) el.remove();
  want.forEach((el, i) => {
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
  });
  peopleTipRefresh();
  drawFileDots();
}
// The dots in the file list say who is in which file. renderUsers runs each time anybody moves
// their cursor, so the panel is only drawn again when somebody came, left or went to another file.
let fileDotsNow = '';
function drawFileDots() {
  const now = [...provider.awareness.getStates().values()]
    .filter((s) => s.user)
    .map((s) => [s.user.name, s.user.color, s.file].join('\n'))
    .join('\n\n');
  if (now !== fileDotsNow && render(false)) fileDotsNow = now;
}

/* the card: one element for the whole page, placed under the picture it is about */
let peopleTipFor = null; // the data-cid (or 'more') it shows, or null when hidden

function peopleTipEl() {
  let el = $('peopletip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'peopletip';
    el.setAttribute('role', 'tooltip');
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function peopleTipShow(chip) {
  const el = peopleTipEl();
  const more = chip.hasAttribute('data-more');
  const html = more
    ? peopleMore.map((n) => esc(n)).join('<br>')
    : personCardHtml(+chip.dataset.cid);
  if (!html) return peopleTipHide();
  peopleTipFor = more ? 'more' : chip.dataset.cid;
  el.innerHTML = html;
  el.hidden = false;
  // under the picture, kept inside the window
  const r = chip.getBoundingClientRect(),
    w = el.offsetWidth;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
  el.style.left = left + 'px';
  el.style.top = r.bottom + 6 + 'px';
}

function peopleTipHide() {
  peopleTipFor = null;
  const el = $('peopletip');
  if (el) el.hidden = true;
}

// The bar is drawn again whenever someone moves; keep an open card up to date.
function peopleTipRefresh() {
  if (peopleTipFor === null) return;
  const sel = peopleTipFor === 'more' ? '[data-more]' : `[data-cid="${peopleTipFor}"]`;
  const chip = $('users').querySelector(sel);
  if (chip) peopleTipShow(chip);
  else peopleTipHide();
}

$('users').addEventListener('pointerover', (e) => {
  const c = e.target.closest('.face');
  if (c) peopleTipShow(c);
});
$('users').addEventListener('pointerleave', peopleTipHide);
$('users').addEventListener('focusin', (e) => {
  const c = e.target.closest('.face');
  if (c) peopleTipShow(c);
});
$('users').addEventListener('focusout', peopleTipHide);
$('users').addEventListener('click', peopleTipHide);
addEventListener('scroll', peopleTipHide, true);
addEventListener('keydown', (e) => e.key === 'Escape' && peopleTipHide());
