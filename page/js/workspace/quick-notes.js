/*
 * Quick notes (like Milanote's app): notes you write down quickly, mostly on a phone, and sort out
 * later. They are not in any project or on any canvas: they wait in the Quick notes tab of the
 * Projects page until you put each one on a canvas (yours or a team's) or delete it.
 *
 * On a phone the site opens on them (phone-app.js). A note opens in qnEdit, there and here.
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
// The first line of a note with more lines works as its title.
function qnText(t) {
  const [a, ...rest] = String(t || '').split('\n'),
    b = rest.join('\n').trim();
  return b ? `<b>${esc(a)}</b><span>${esc(b)}</span>` : `<span>${esc(a)}</span>`;
}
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
  // (the phone lists yesterday's under that name, so there the time says more too)
  return WD.diff(WD.fromDate(d), WD.today()) <= (qnPhone() ? 1 : 0)
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};
// one note in the computer's tab
const qnItem = (n) =>
  `<div class="qni"><button type="button" class="qnx" data-q="open" data-id="${esc(n.id)}" ` +
  `title="Open the note">${qnText(n.t)}</button><div class="qnb"><small>${esc(qnWhen(n.at))}</small>` +
  `<button type="button" data-q="canvas1" data-id="${esc(n.id)}">` +
  `${wsIc('board', 15)} Put on a canvas…</button>` +
  `<button type="button" data-q="del" data-id="${esc(n.id)}" title="Delete" ` +
  `aria-label="Delete">${wsIc('trash', 16)}</button></div></div>`;

/* ---- one note, open ---- */
const QN_FULL = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
let qnE = null; // the open note: { id, el, save(), shut() }
// Opens note `id` to read and change it. What you type is saved as you go.
function qnEdit(id) {
  const n = qnL && qnL.synced && qnMap().get(id);
  if (!n || qnE) return;
  const el = document.createElement('div');
  el.className = 'qned';
  el.innerHTML =
    `<div class="qnedc" role="dialog" aria-modal="true" aria-label="Note"><header>` +
    `<button type="button" class="qndone" data-e="done">Done</button><small>` +
    `${esc(new Date(n.at || 0).toLocaleString([], QN_FULL))}</small><span></span>` +
    `<button type="button" data-e="canvas" title="Put on a canvas…" ` +
    `aria-label="Put on a canvas">${wsIc('board', 20)}</button>` +
    `<button type="button" data-e="del" title="Delete" aria-label="Delete">` +
    `${wsIc('trash', 20)}</button></header>` +
    `<textarea aria-label="Note" placeholder="Write a note…"></textarea></div>`;
  const ta = el.querySelector('textarea');
  ta.value = n.t || '';
  let t = 0;
  const save = () => {
    clearTimeout(t);
    const v = ta.value.trim(),
      now = qnMap().get(id);
    // (a note deleted on another device meanwhile comes back when you go on writing in it)
    if (v && v !== ((now && now.t) || '')) qnMap().set(id, { at: n.at, t: v });
  };
  // gone: it was deleted or put on a canvas, so there is nothing to save
  const shut = (gone) => {
    if (!qnE) return;
    clearTimeout(t);
    if (!gone) {
      save();
      if (!ta.value.trim()) qnDel(id);
    }
    qnE = null;
    el.remove();
    document.removeEventListener('keydown', key, true);
    // the step the note added for the phone's back button
    if (history.state && history.state.qnNote) history.back();
    qnRedraw.forEach((f) => f());
  };
  const key = (e) => {
    if (e.key !== 'Escape' || document.querySelector('.ws-pop')) return;
    e.stopPropagation();
    shut();
  };
  ta.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(save, 400);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-e]');
    if (e.target === el || (b && b.dataset.e === 'done')) return shut();
    if (!b) return;
    if (b.dataset.e === 'del') {
      save();
      shut(true);
      qnRemove(id);
    } else {
      save();
      await qnToCanvas(b, id);
      if (qnE && !qnMap().has(id)) shut(true);
    }
  });
  document.addEventListener('keydown', key, true);
  document.body.appendChild(el);
  qnE = { id, el, save, shut };
  history.pushState({ qnNote: 1 }, '');
  // on a phone the keyboard waits until you tap the text, so a note can be read first
  if (!qnPhone()) ta.focus();
}
addEventListener('popstate', () => qnE && qnE.shut());
// the phone puts the app away: keep what was typed
document.addEventListener('visibilitychange', () => document.hidden && qnE && qnE.save());
// Deletes a note, with a few seconds to take it back.
function qnRemove(id) {
  const n = qnMap().get(id);
  if (!n) return;
  qnDel(id);
  qnRedraw.forEach((f) => f());
  document.querySelectorAll('.qnundo').forEach((x) => x.remove());
  const el = document.createElement('div');
  el.className = 'qnundo';
  el.setAttribute('role', 'status');
  el.innerHTML = `Note deleted<button type="button">Undo</button>`;
  el.querySelector('button').onclick = () => {
    el.remove();
    if (!qnL || !qnL.synced) return;
    qnMap().set(id, n);
    qnRedraw.forEach((f) => f());
  };
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 6000);
}

/* ---- the Quick notes tab of the Projects page ---- */
function qnTabHtml() {
  const ns = qnList();
  return (
    `<h3>Quick notes</h3>` +
    `<p class="dhint">Notes you wrote down quickly (on your phone the site opens on them). ` +
    `They are in no project: click one to change it, and put it on a canvas when you know where it belongs.</p>` +
    `<div class="qnadd"><textarea id="qnt2" rows="2" placeholder="Write a note…" ` +
    `aria-label="New note"></textarea><button class="primary" data-q="save2">Save</button></div>` +
    (!qnL || !qnL.synced
      ? `<p class="empty">Loading…</p>`
      : ns.length
        ? `<div class="qnl big">${ns.map(qnItem).join('')}</div>`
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
    qnRemove(b.dataset.id);
  } else if (q === 'open') {
    qnEdit(b.dataset.id);
  } else if (q === 'canvas1') qnToCanvas(b, b.dataset.id);
});
document.addEventListener('keydown', (e) => {
  if (e.target && e.target.id === 'qnt2' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    document.querySelector('#dmain [data-q=save2]').click();
  }
});
