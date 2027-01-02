/*
 * The phone app: on a phone (often kept on the home screen) the site opens on your notes, with a bar
 * at the bottom for Notes, Stats and Projects.
 *
 * Notes: what quick-notes.js keeps, newest first, with a box to write in just above the bar. A tap
 * on a note opens it (qnEdit). What you are writing is kept on this phone until it is saved, as a
 * phone may close the page at any moment.
 * Stats: how far you or one of your teams have come, on one screen. The numbers are worked out by
 * the Stats page (WST.facts); all of them are one tap further.
 * Projects: the Projects page, which is under the other two.
 */

let paTab = '', // 'notes' or 'stats' while one of them is open
  paFail = false, // the notes could not be reached
  paFind = ''; // what is searched for in the notes
const paDraftKey = () => 'aau:qndraft:' + ((me && me.ah) || ''); // per account

/* ---- the bar at the bottom ---- */
const PA_TABS = [
  ['notes', 'note', 'Notes'],
  ['stats', 'stats', 'Stats'],
  ['', 'docs', 'Projects'],
];
const paBar = document.createElement('nav');
paBar.id = 'pabar';
paBar.setAttribute('aria-label', 'Pages');
paBar.addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]');
  if (!b) return;
  if (b.dataset.p) paOpen(b.dataset.p);
  else paClose();
});
function paBarPaint() {
  paBar.innerHTML = PA_TABS.map(
    ([id, ic, name]) =>
      `<button type="button" data-p="${id}"${paTab === id ? ' aria-current="page"' : ''}>` +
      `${wsIc(ic, 22)}<span>${name}</span></button>`,
  ).join('');
}
paBarPaint();
document.body.appendChild(paBar);

/* ---- the page ---- */
// Opens Notes or Stats (over the Projects page).
function paOpen(tab) {
  if (tab === paTab) {
    const s = document.querySelector('#pa .pasc');
    if (s) s.scrollTop = 0;
    return;
  }
  paClose();
  paTab = tab;
  const el = document.createElement('div');
  el.id = 'pa';
  document.body.appendChild(el);
  document.body.classList.add('paOn');
  paBarPaint();
  paFit();
  if (tab === 'notes') paNotes(el);
  else paStats(el);
}
function paClose() {
  const el = $('pa');
  if (el) el.remove();
  paTab = paFind = '';
  document.body.classList.remove('paOn');
  document.documentElement.classList.remove('toNotes'); // (index.html)
  paBarPaint();
}
// after logging out: nothing of this account stays
function paReset() {
  paClose();
  piClose();
  paGot.clear();
  paWhose = null;
  document.body.classList.remove('qnOk');
}
// What can be seen can be less than the page the browser lays out: a keyboard covers the bottom of
// it, and an iPhone's home screen app can make it too tall by the height of the status bar, which
// put the bar at the bottom out of sight. So the page and the bar are fitted to what can be seen.
let paTall = 0, // the most seen at this width: without the keyboard
  paWide = 0,
  paKbT = 0,
  paGuess = 0, // the height the keyboard is about to leave (paRoom)
  paGuessT = 0;
function paFit() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return; // (zoomed in by the person)
  if (paWide !== v.width) paTall = 0;
  paWide = v.width;
  paTall = Math.max(paTall, v.height);
  const set = (k, n) => document.documentElement.style.setProperty(k, Math.round(n) + 'px'),
    keyboard = paTall - v.height > 150;
  // how much the keyboard leaves, once it has stopped moving (for paRoom)
  clearTimeout(paKbT);
  if (keyboard)
    paKbT = setTimeout(() => store.set('aau:kbroom', v.width + ' ' + v.height), 500);
  // the bar makes room while you type
  document.body.classList.toggle('paKb', keyboard || !!paGuess);
  set('--pah', paGuess ? Math.min(paGuess, v.height) : v.height);
  set('--pat', Math.max(0, v.offsetTop));
}
// Makes room for the keyboard before it slides in, as much as it took last time. Otherwise the box
// you write in is where the keyboard comes, and the phone pushes the whole page up for a moment.
function paRoom(e) {
  const v = window.visualViewport,
    [w, h] = (store.get('aau:kbroom') || '').split(' ').map(Number);
  clearTimeout(paGuessT);
  paGuess = 0;
  if (e.type === 'focusin') {
    if (!qnPhone() || !e.target.matches('#pa textarea, #pa input, .qned textarea')) return;
    if (!h || w !== v.width || document.body.classList.contains('paKb')) return;
    paGuess = h;
    // from then on what is really there counts (no keyboard comes if a real one is connected)
    paGuessT = setTimeout(() => {
      paGuess = 0;
      paFit();
    }, 900);
  }
  paFit();
}
if (window.visualViewport) {
  visualViewport.addEventListener('resize', paFit);
  visualViewport.addEventListener('scroll', paFit);
  document.addEventListener('focusin', paRoom);
  document.addEventListener('focusout', paRoom);
  // an app that has just started, or come back, may only know its size a moment later
  const soon = () => [0, 300, 1200].forEach((ms) => setTimeout(paFit, ms));
  addEventListener('pageshow', soon);
  addEventListener('resize', soon);
  document.addEventListener('visibilitychange', soon);
  paFit();
}

/* ---- notes ---- */
function paNotes(el) {
  el.innerHTML =
    `<header class="pah"><h1>Notes</h1><button type="button" data-n="menu" ` +
    `aria-label="Options">${wsIc('more', 20)}</button></header>` +
    `<div class="pasc"><input type="search" class="pafind" placeholder="Search your notes" ` +
    `aria-label="Search your notes" hidden><div class="palist"></div></div>` +
    `<div class="paadd"><textarea id="qnt" rows="1" placeholder="Write a note…" ` +
    `aria-label="New note"></textarea><button type="button" data-n="save" disabled ` +
    `aria-label="Save the note">${wsIc('check', 20)}</button></div>`;
  const ta = el.querySelector('#qnt'),
    save = el.querySelector('[data-n=save]');
  const fit = () => {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 2 + 'px';
    save.disabled = !ta.value.trim() || !qnL || !qnL.synced;
  };
  const keep = () => {
    fit();
    store.set(paDraftKey(), ta.value);
  };
  const doSave = () => {
    const t = ta.value.trim();
    if (!t || !qnL || !qnL.synced) return;
    qnAdd(t);
    ta.value = '';
    keep();
    ta.focus();
    paFind = el.querySelector('.pafind').value = '';
    paPaint();
    el.querySelector('.pasc').scrollTop = 0;
  };
  ta.value = store.get(paDraftKey()) || '';
  ta.addEventListener('input', keep);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      doSave();
    }
  });
  // the keyboard stays open when you press Save
  save.addEventListener('pointerdown', (e) => e.preventDefault());
  el.querySelector('.pafind').addEventListener('input', (e) => {
    paFind = e.target.value.trim().toLowerCase();
    paPaint();
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    if (b.dataset.n === 'save') doSave();
    else if (b.dataset.n === 'open') qnEdit(b.dataset.id);
    else if (b.dataset.n === 'again') paConnect();
    else if (b.dataset.n === 'menu') {
      const on = store.get('aau:qnstart') !== '0';
      const v = await wsMenu(
        b,
        [
          { v: 'start', t: 'Open on Notes', sub: 'When you start the app', on },
          ...(piInApp() ? [] : [{ v: 'install', t: 'Put on the home screen…' }]),
        ],
        { w: 230, right: true },
      );
      if (v === 'install') piShow();
      else if (v) store.set('aau:qnstart', on ? '0' : '1');
    }
  });
  paPaint();
  fit();
  paConnect();
}
async function paConnect() {
  paFail = false;
  paPaint();
  let ok = false;
  try {
    ok = await qnConnect();
  } catch {}
  paFail = !ok;
  paPaint();
}
// under which heading a note is listed
function paDay(at) {
  const d = new Date(at || 0),
    n = WD.diff(WD.fromDate(d), WD.today());
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 7) return 'This week';
  const y = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString([], { month: 'long', ...(y ? { year: 'numeric' } : {}) });
}
function paPaint() {
  const el = $('pa');
  if (!el || paTab !== 'notes') return;
  const list = el.querySelector('.palist'),
    ta = el.querySelector('#qnt'),
    ready = !!(qnL && qnL.synced);
  el.querySelector('[data-n=save]').disabled = !ready || !ta.value.trim();
  if (!ready) {
    list.innerHTML = paFail
      ? `<div class="paempty"><b>Your notes could not be reached</b><p>What you write here is ` +
        `kept on this phone until it can be saved.</p>` +
        `<button type="button" data-n="again">Try again</button></div>`
      : `<div class="paempty"><p>Loading…</p></div>`;
    return;
  }
  const all = qnList(),
    ns = paFind ? all.filter((n) => (n.t || '').toLowerCase().includes(paFind)) : all;
  el.querySelector('.pafind').hidden = all.length < 6 && !paFind;
  let day = '';
  list.innerHTML = ns.length
    ? ns
        .map((n) => {
          const d = paDay(n.at),
            h = d !== day ? `<h2>${esc(d)}</h2>` : '';
          day = d;
          return (
            `${h}<button type="button" class="panote qnx" data-n="open" data-id="${esc(n.id)}">` +
            `${qnText(n.t)}<small>${esc(qnWhen(n.at))}</small></button>`
          );
        })
        .join('')
    : all.length
      ? `<div class="paempty"><p>No notes with that in them.</p></div>`
      : `<div class="paempty"><b>No notes yet</b>` +
        `<p>Write one below. On a computer your notes are ` +
        `in Quick notes, on the Projects page.</p></div>`;
}
qnRedraw.add(paPaint);
// back in the app after a while: try again if the notes were not there
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && paTab === 'notes' && !(qnL && qnL.synced)) paConnect();
});

/* ---- stats ---- */
const paGot = new Map(); // workspace ('me' or a team) → { at, st, L }
let paWhose = null; // which one is shown
const paTeams = () => (typeof dd !== 'undefined' && dd && dd.teams) || [];
function paStats(el) {
  const teams = paTeams(),
    kept = store.get('aau:pastats');
  // the one you picked last, or else your first team
  paWhose =
    kept === 'me' || teams.some((t) => t.code === kept) ? kept : teams[0] ? teams[0].code : 'me';
  el.innerHTML =
    `<header class="pah"><h1>Stats</h1></header>` +
    (teams.length
      ? `<div class="pawho">` +
        [...teams, { code: 'me', name: 'Just me' }]
          .map((t) => `<button type="button" data-w="${esc(t.code)}">${esc(t.name)}</button>`)
          .join('') +
        `</div>`
      : '') +
    `<div class="pasc"><div class="pastats"></div></div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-w],[data-n]');
    if (!b) return;
    if (b.dataset.w) {
      paWhose = b.dataset.w;
      store.set('aau:pastats', paWhose);
      paStatsLoad();
    } else if (b.dataset.n === 'again') paStatsLoad(true);
    else if (b.dataset.n === 'all') {
      setScope(paWhose === 'me' ? '' : paWhose);
      paClose();
      openWorkspace('stats');
    }
  });
  paStatsLoad();
}
async function paStatsLoad(force) {
  const k = paWhose,
    got = paGot.get(k);
  paStatsPaint();
  if (!force && got && !got.err && Date.now() - got.at < 60e3 && lkDocs.get(got.L.code) === got.L)
    return;
  const path = k === 'me' ? 'me' : encodeURIComponent(k);
  try {
    let code = store.get('aau:wsc:' + k);
    if (!code) {
      code = (await api('GET', 'ws/' + path)).code;
      store.set('aau:wsc:' + k, code);
    }
    const L = lkOpen(code);
    const [st, ok] = await Promise.all([
      api('GET', 'stats' + (k === 'me' ? '' : '?team=' + path)),
      lkReady(L),
    ]);
    if (!ok) throw new Error('The workspace could not be reached');
    paGot.set(k, { at: Date.now(), st, L });
    if (L.subs) L.subs.add(paStatsPaint);
  } catch (x) {
    paGot.set(k, { ...(got || {}), at: 0, err: x.message || 'The numbers could not be loaded' });
  }
  paStatsPaint();
}
function paStatsPaint() {
  const el = $('pa');
  if (!el || paTab !== 'stats') return;
  el.querySelectorAll('[data-w]').forEach((b) =>
    b.setAttribute('aria-pressed', b.dataset.w === paWhose),
  );
  const box = el.querySelector('.pastats'),
    g = paGot.get(paWhose);
  if (!g || !g.st) {
    box.innerHTML = g
      ? `<div class="paempty"><b>${esc(g.err)}</b>` +
        `<button type="button" data-n="again">Try again</button></div>`
      : `<div class="paempty"><p>Loading…</p></div>`;
    return;
  }
  const items = [...g.L.doc.getMap('wsItems').entries()].map(([id, m]) => ({ ...m.toJSON(), id }));
  box.innerHTML = paStatsHtml(
    WST.facts(g.L.doc.getMap('wsCfg').toJSON().stats || {}, items, g.st),
    items,
  );
}
function paStatsHtml(F, items) {
  const { pages, fmt1, fmtN, nice, hm } = WST.fmt,
    bar = (x, cls = '') =>
      `<i class="pabarl ${cls}">` +
      `<i style="width:${Math.round(Math.max(0, Math.min(1, x)) * 100)}%">` +
      `</i></i>`,
    card = (name, big, sub, more = '', cls = '') =>
      `<section class="pacard ${cls}"><h2>${name}</h2><b>${big}</b><p>${sub}</p>${more}</section>`;
  // the deadline
  let h = '';
  if (F.deadline) {
    const left = WD.diff(F.today, F.deadline),
      used = WD.diff(F.start, F.today) / Math.max(1, WD.diff(F.start, F.deadline)),
      n = Math.abs(left);
    h += card(
      esc((F.dlMs && F.dlMs.title) || 'Deadline'),
      left ? `${n}<em>${n === 1 ? 'day' : 'days'} ${left > 0 ? 'left' : 'ago'}</em>` : 'Today',
      esc(nice(F.deadline)),
      bar(used, left < 7 ? 'warn' : ''),
      'wide hero',
    );
  }
  // the report, always in normal pages: main text pages are only known where it was compiled
  const goal = F.s.count === 'main' ? 0 : +F.s.goal || 0;
  if (F.report) {
    const p = pages(F.report.chars);
    h += card(
      'Report',
      `${fmt1(p)}<em>pages</em>`,
      goal ? `of ${fmtN(goal)} · ${fmtN(F.report.words)} words` : `${fmtN(F.report.words)} words`,
      goal ? bar(p / goal) : '',
    );
  } else h += card('Report', '0<em>pages</em>', 'No project yet');
  const n = F.tasks.length;
  h += card(
    'Tasks',
    n ? `${F.done.length}<em>of ${n} done</em>` : '0<em>tasks</em>',
    F.overdue.length
      ? `<span class="late">${F.overdue.length} overdue</span>`
      : `${F.soon.length} due this week`,
    n ? bar(F.done.length / n, 'good') : '',
  );
  // writing, the last seven days
  const days = Array.from({ length: 7 }, (_, i) => WD.add(F.today, i - 6)),
    mins = days.map((d) => (F.perDay[d] || [0, 0])[1]),
    top = Math.max(...mins, 1);
  h += card(
    'Writing, last 7 days',
    F.week[1] ? esc(hm(F.week[1]).trim()) : 'None yet',
    `${fmtN(F.week[0])} characters` + (F.streak > 1 ? ` · ${F.streak} days in a row` : ''),
    `<div class="padays">` +
      days
        .map(
          (d, i) =>
            `<span title="${esc(nice(d))}: ${esc(hm(mins[i]))}"${d === F.today ? ' class="on"' : ''}>` +
            `<i style="height:${mins[i] ? Math.max(4, Math.round((mins[i] / top) * 70)) : 2}px"></i>` +
            `<small>${esc(wsFmtD(d, { weekday: 'narrow' }))}</small></span>`,
        )
        .join('') +
      `</div>`,
    'wide',
  );
  // what comes next
  const next = items
    .map((x) => ({ x, d: WD.day((x.k === 'ev' ? x.start : x.due) || '') }))
    .filter(({ x, d }) => d && !x.done && d >= F.today && WD.diff(F.today, d) < 15)
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
    .slice(0, 4);
  if (next.length)
    h +=
      `<section class="pacard wide"><h2>Coming up</h2>` +
      next
        .map(
          ({ x, d }) =>
            `<div class="panext">${wsIc(x.k === 'ms' ? 'flag' : x.k === 'ev' ? 'event' : 'task', 17)}` +
            `<span>${esc(x.title || '(untitled)')}</span><small>${esc(wsRel(d))}</small></div>`,
        )
        .join('') +
      `</section>`;
  return h + `<button type="button" class="paall" data-n="all">All stats</button>`;
}
