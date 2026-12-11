/*
 * Quick notes (like Milanote's app): notes you write down quickly, mostly on a phone, and sort out
 * later. They are not in any project or on any canvas: they wait in the Quick notes tab of the
 * Projects page until you put each one on a canvas (yours or a team's) or delete it.
 *
 * On a phone the site opens on a Quick notes page where you write a note and save it; the round +
 * button in the corner of the Projects page opens it again.
 *
 * Where they are kept: the "quickNotes" map (id → { t: text, at: time }) of your own workspace's
 * document, which only you can open. That keeps them live on all your devices.
 */

// a phone: a small screen you touch
const qnPhone = () =>
  !!(window.matchMedia && matchMedia('(max-width: 760px) and (pointer: coarse)').matches);
// whether the site starts on Quick notes on this phone (on unless switched off)
const qnStartsHere = () => qnPhone() && store.get('aau:qnstart') !== '0';
let qnL = null, // the live document of your own workspace
  qnTab = false; // the Quick notes tab of the Projects page is open
const qnMap = () => qnL.doc.getMap('quickNotes');
// the notes, newest first
const qnList = () =>
  qnL && qnL.synced
    ? [...qnMap().entries()]
        .map(([id, n]) => Object.assign({ id }, n))
        .sort((a, b) => (b.at || 0) - (a.at || 0))
    : [];
const qnAdd = (t) => qnMap().set(wsId(), { t, at: Date.now() });
const qnDel = (id) => qnMap().delete(id);
const qnRedraw = new Set(); // what to draw again when the notes change

// Connects to your own workspace (once while it stays open; opening a project closes it).
// → true when the notes can be read and written
async function qnConnect() {
  let code = store.get('aau:wsc:me');
  if (!code) {
    code = (await api('GET', 'ws/me')).code;
    store.set('aau:wsc:me', code);
  }
  const L = lkOpen(code);
  if (L !== qnL) {
    qnL = L;
    if (L.subs) L.subs.add(() => qnRedraw.forEach((f) => f()));
  }
  if (!(await lkReady(L))) return false;
  qnMoveOldColumn();
  return true;
}
// The first version put quick notes in a "Quick notes" column on your canvas: those notes move
// into the list, and the column goes (only the one this feature made, marked qn).
function qnMoveOldColumn() {
  const col = lkAll(qnL).find((c) => c.type === 'group' && c.col && c.qn && !c.bd);
  if (!col) return;
  const ns = lkNotesIn(qnL, col.id),
    t0 = Date.now() - ns.length;
  qnL.doc.transact(() => {
    ns.forEach((n, i) => {
      if ((n.text || '').trim()) qnMap().set(wsId(), { t: n.text, at: t0 + i });
      lkCardDel(qnL, n.id);
    });
    lkCardDel(qnL, col.id);
  });
}

// Puts note `id` on a canvas: a menu of your own and your teams' canvases. The note becomes a
// sticky note to the right of what is on that canvas and leaves Quick notes.
async function qnToCanvas(anchor, id) {
  const n = qnMap().get(id);
  if (!n) return;
  const teams = (typeof dd !== 'undefined' && dd && dd.teams) || wsTeams || [];
  const v = await wsMenu(anchor, [
    { hdr: 1, t: 'Put it on the canvas of' },
    { v: 'me', t: 'My workspace', ic: 'user' },
    ...teams.map((t) => ({ v: t.code, t: t.name, lead: teamAvatarHtml(t, 22) })),
  ]);
  if (!v) return;
  try {
    const k = v === 'me' ? 'me' : v;
    let code = store.get('aau:wsc:' + k);
    if (!code) {
      code = (await api('GET', 'ws/' + (v === 'me' ? 'me' : encodeURIComponent(v)))).code;
      store.set('aau:wsc:' + k, code);
    }
    const L = lkOpen(code);
    if (!(await lkReady(L))) throw new Error('That canvas could not be reached');
    lkCardAdd(
      L,
      Object.assign(lkTopSpot(L), {
        type: 'text',
        style: 'sticky',
        color: '3',
        text: n.t,
        width: 220,
        height: 140,
        z: Date.now() % 1e9,
      }),
    );
    qnDel(id);
    toast(
      'Put on the canvas of ' +
        (v === 'me' ? 'your workspace' : teams.find((t) => t.code === v).name),
    );
  } catch (x) {
    toast(x.message || 'That canvas could not be reached');
  }
}
const qnWhen = (at) => {
  const d = new Date(at || 0);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};
// one note in a list; `big`: the computer's tab, with Put on a canvas
const qnItem = (n, big) =>
  `<div class="qni"><div class="qnx">${esc(n.t || '')}<small>${esc(qnWhen(n.at))}</small></div>` +
  (big
    ? `<button type="button" data-q="canvas1" data-id="${esc(n.id)}">` +
      `${wsIc('board', 15)} Put on a canvas…</button>`
    : '') +
  `<button type="button" class="qndel" data-q="del" data-id="${esc(n.id)}" title="Delete" ` +
  `aria-label="Delete">${wsIc('trash', 16)}</button></div>`;

/* ---- the Quick notes tab of the Projects page ---- */
function qnTabHtml() {
  const ns = qnList();
  return (
    `<h3>Quick notes</h3>` +
    `<p class="dhint">Notes you wrote down quickly (on your phone the site opens on them). ` +
    `They are in no project: put each one on a canvas when you know where it belongs.</p>` +
    `<div class="qnadd"><textarea id="qnt2" rows="2" placeholder="Write a note…" ` +
    `aria-label="New note"></textarea><button class="primary" data-q="save2">Save</button></div>` +
    (!qnL || !qnL.synced
      ? `<p class="empty">Loading…</p>`
      : ns.length
        ? `<div class="qnl big">${ns.map((n) => qnItem(n, true)).join('')}</div>`
        : `<p class="empty">No quick notes. Notes you save on your phone show up here.</p>`)
  );
}
// The count next to the tab. Opening Projects closes the live connections (the notes are read
// again), so until they are back the last count shown is kept, on this device, so it doesn't flash.
const qnKey = () => 'aau:qncount:' + ((me && me.ah) || ''); // per account
let qnLast = null;
function qnCount() {
  if (qnLast == null) qnLast = +store.get(qnKey()) || 0;
  if (qnL && qnL.synced) {
    const n = qnMap().size;
    if (n !== qnLast) store.set(qnKey(), String((qnLast = n)));
  }
  return qnLast;
}
function qnTabPaint() {
  if (mode !== 'dash') return;
  // keep what is being typed in the box
  const ta = $('qnt2'),
    keep = ta && ta.value,
    focus = ta && document.activeElement === ta;
  renderDash();
  const nt = $('qnt2');
  if (nt && keep) nt.value = keep;
  if (nt && focus) nt.focus();
}
qnRedraw.add(qnTabPaint);
document.addEventListener('click', (e) => {
  const b = e.target.closest('#dmain [data-q]');
  if (!b) return;
  const q = b.dataset.q;
  if (q === 'save2') {
    const ta = $('qnt2'),
      t = ta.value.trim();
    if (!t || !qnL || !qnL.synced) return;
    qnAdd(t);
    ta.value = '';
    qnTabPaint();
  } else if (q === 'del') {
    qnDel(b.dataset.id);
    qnTabPaint();
  } else if (q === 'canvas1') qnToCanvas(b, b.dataset.id);
});
document.addEventListener('keydown', (e) => {
  if (e.target && e.target.id === 'qnt2' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    document.querySelector('#dmain [data-q=save2]').click();
  }
});

/* ---- the phone page ---- */
function qnClose() {
  const el = $('qn');
  if (!el) return;
  qnRedraw.delete(qnPaint);
  el.remove();
  document.body.classList.remove('qnOn');
}
function qnPaint() {
  const el = $('qn');
  if (!el || !qnL || !qnL.synced) return;
  const ns = qnList();
  el.querySelector('.qnl').innerHTML = ns.length
    ? ns.map((n) => qnItem(n, false)).join('')
    : `<p class="qnd">Nothing here yet.</p>`;
}
async function qnOpen() {
  if ($('qn')) return;
  const el = document.createElement('div');
  el.id = 'qn';
  el.className = 'qn';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Quick notes');
  el.innerHTML =
    `<header class="qnh"><b>Quick notes</b>` +
    `<button type="button" data-q="close">Projects</button></header>` +
    `<p class="qnd">Write it down now, sort it out later: on a computer, the Quick notes tab ` +
    `of the Projects page has them all.</p>` +
    `<textarea id="qnt" rows="4" placeholder="Write a note…" aria-label="New note"></textarea>` +
    `<div class="qnrow"><button type="button" class="primary" data-q="save" disabled>` +
    `Loading…</button></div>` +
    `<div class="qnl"></div>` +
    `<footer class="qnf"><label><input type="checkbox" id="qnst"` +
    `${store.get('aau:qnstart') !== '0' ? ' checked' : ''}> Start here on this phone</label>` +
    `</footer>`;
  document.body.appendChild(el);
  document.body.classList.add('qnOn');
  const save = el.querySelector('[data-q=save]'),
    ta = el.querySelector('#qnt');
  ta.focus();
  el.querySelector('#qnst').addEventListener('change', (e) =>
    store.set('aau:qnstart', e.target.checked ? '1' : '0'),
  );
  const doSave = () => {
    const t = ta.value.trim();
    if (!t || !qnL || !qnL.synced) return;
    qnAdd(t);
    ta.value = '';
    ta.focus();
    qnPaint();
    toast('Saved to Quick notes');
  };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      doSave();
    }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const q = b.dataset.q;
    if (q === 'close') qnClose();
    else if (q === 'save') doSave();
    else if (q === 'del') {
      qnDel(b.dataset.id);
      qnPaint();
    }
  });
  let ok = false;
  try {
    ok = await qnConnect();
  } catch {}
  if (!$('qn')) return; // closed meanwhile
  if (!ok) {
    save.textContent = 'Could not reach your notes';
    return;
  }
  save.disabled = false;
  save.textContent = 'Save note';
  qnRedraw.add(qnPaint);
  qnPaint();
}
// the + button on the Projects page of a phone
(function qnFab() {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'qnfab';
  b.title = 'Quick notes';
  b.setAttribute('aria-label', 'Quick notes');
  b.innerHTML = wsIc('plus', 26);
  b.addEventListener('click', () => qnOpen());
  document.body.appendChild(b);
})();
