/*
 * The workspace shell (WS): the views and the tab bar, keyboard shortcuts
 * (Ctrl/Alt+1..8, Ctrl+Tab, Ctrl+K), recently opened projects, the projects of
 * the home page or team, and the workspace side bar.
 */

const WS = {
  on: false,
  synced: false,
  tab: 'docs',
  views: {},
  filter: { q: '', tags: [], who: [], pri: [], hideDone: false },
  ver: 0,
  drawn: {},
  register(v) {
    this.views[v.id] = v;
  },
  canEdit: () => !!(proj && proj.canEdit),
  isWs: () => !!(proj && proj.ws),
  visible() {
    return proj && proj.ws ? WS_VIEWS.map((v) => v[0]) : [];
  },
  real() {
    return proj && proj.ws ? WS_REAL : [];
  },
  pass(it) {
    const f = WS.filter;
    if (!it) return false;
    if (f.hideDone && it.done) return false;
    if (
      f.q &&
      !`${it.title || ''} ${it.desc || ''} ${WSMT.words(it)}`
        .toLowerCase()
        .includes(f.q.toLowerCase())
    )
      return false;
    if (it.k !== 'task') return true;
    if (f.tags.length && !(it.tags || []).some((t) => f.tags.includes(t))) return false;
    if (f.who.length && !(it.who || []).some((w) => f.who.includes(w))) return false;
    if (f.pri.length && !f.pri.includes(it.pri | 0)) return false;
    return true;
  },
  filterActive() {
    const f = WS.filter;
    return !!(f.q || f.tags.length || f.who.length || f.pri.length || f.hideDone);
  },
  setFilter(p) {
    Object.assign(WS.filter, p);
    if (proj) store.set('aau:wsfilter:' + proj.id, JSON.stringify(WS.filter));
    WS.changed({ filter: 1 });
  },
  onOpen() {
    WS.on = true;
    WS.drawn = {};
    WS.ver++;
    for (const v of Object.values(WS.views))
      if (v.reset)
        try {
          v.reset();
        } catch (e) {
          console.error(e);
        }
    $('wsmain')
      .querySelectorAll('.wsv')
      .forEach((n) => n.remove());
    WSD.attach(ydoc);
    try {
      const f = JSON.parse(store.get('aau:wsfilter:' + proj.id) || 'null');
      if (f) WS.filter = Object.assign({ q: '', tags: [], who: [], pri: [], hideDone: false }, f);
    } catch {}
    wsPeopleLoad();
    WS.unsub = WSD.on((ch) => WS.changed(ch));
    scope = proj.team || '';
    store.set('aau:scope', scope);
    wsDashLoad();
    /* views are drawn once the workspace data has arrived, so nobody sees an empty board (or "make
       your first survey") that then fills up */
    WS.synced = !!(provider && provider.synced);
    clearTimeout(WS.slowT);
    if (!WS.synced && provider) {
      const p = provider;
      document.body.classList.add('wsSync');
      const done = (st) => {
        if (!st) return;
        try {
          p.off('sync', done);
        } catch {}
        clearTimeout(WS.slowT);
        if (provider !== p || !WS.on || WS.synced) return;
        WS.synced = true;
        document.body.classList.remove('wsSync');
        WS.drawn = {};
        WS.ver++;
        WS.show(WS.tab, { quiet: true });
      };
      p.on('sync', done);
      WS.slowT = setTimeout(() => {
        if (provider === p && WS.on && !WS.synced)
          $('wsmain')
            .querySelectorAll('.ws-wait span:last-child')
            .forEach((n) => (n.textContent = 'Still connecting to the server…'));
      }, 6000);
    }
    const want = wsWant || store.get('aau:wstab:' + proj.id);
    wsWant = null;
    WS.show(want && WS_REAL.includes(want) ? want : 'canvas', { quiet: true });
    WS.renderTabs();
  },
  onClose() {
    if (!WS.on) return;
    try {
      WSU.close();
    } catch {}
    WS.on = false;
    WS.synced = false;
    clearTimeout(WS.slowT);
    document.body.classList.remove('wsSync');
    if (WS.unsub) {
      WS.unsub();
      WS.unsub = null;
    }
    wsFloatClose();
    document.body.classList.remove('wsOn');
    delete document.body.dataset.wsv;
    $('wsroot').hidden = true;
    [...$('ed').children].forEach((c) => {
      if (c.id !== 'wsroot') c.inert = false;
    });
    WSD.detach();
    WS.tab = 'docs';
  },
  show(id, o = {}) {
    if (!proj || !WS.on) return;
    if (id === 'projects') {
      showDash();
      return;
    }
    if (!WS_REAL.includes(id)) id = WS_REAL.includes(WS.tab) ? WS.tab : 'canvas';
    const prev = WS.tab;
    WS.tab = id;
    store.set('aau:wstab:' + proj.id, id);
    if (prev !== id && WS.views[prev] && WS.views[prev].onHide)
      try {
        WS.views[prev].onHide();
      } catch {}
    wsFloatClose();
    const root = $('wsroot'),
      onWs = id !== 'docs';
    document.body.classList.toggle('wsOn', onWs);
    document.body.dataset.wsv = id;
    root.hidden = !onWs;
    [...$('ed').children].forEach((c) => {
      if (c !== root) c.inert = onWs;
    });
    WS.renderTabs();
    if (onWs) {
      const main = $('wsmain');
      main.querySelectorAll('.wsv').forEach((n) => {
        n.hidden = n.dataset.v !== id;
      });
      let host = main.querySelector('.wsv[data-v="' + id + '"]');
      if (!host) {
        host = document.createElement('div');
        host.className = 'wsv';
        host.dataset.v = id;
        host.tabIndex = -1;
        main.appendChild(host);
      }
      host.hidden = false;
      const v = WS.views[id];
      if (!WS.synced) {
        if (!host.querySelector('.ws-wait')) {
          const nm = (WS_VIEWS.find((x) => x[0] === id) || [, ''])[1];
          host.innerHTML =
            `<div class="ws-wait"><span class="pv-spin"></span><span>Loading ` +
            `${esc(nm.toLowerCase())}…</span></div>`;
        }
        WS.drawn[id] = -1;
      } else if (
        v &&
        (WS.drawn[id] !== WS.ver || !host.firstChild || host.querySelector(':scope > .ws-wait'))
      ) {
        WS.drawn[id] = WS.ver;
        try {
          v.render(host);
        } catch (e) {
          console.error(e);
          host.innerHTML =
            '<div class="ws-empty"><b>Something went wrong showing this view.</b>' +
            '<p>Try another tab and come back.</p></div>';
        }
      }
      wsRenderSide();
      if (!o.quiet)
        setTimeout(() => {
          if (WS.tab === id) {
            const f = host.querySelector('[data-autofocus]');
            (f || host).focus({ preventScroll: true });
          }
        }, 0);
    } else {
      if (!o.quiet && prev !== 'docs' && view)
        setTimeout(() => {
          try {
            view.focus();
          } catch {}
        }, 0);
      if (view) {
        try {
          view.requestMeasure();
        } catch {}
      }
    }
    if (WS.synced && WS.views[id] && WS.views[id].onShow)
      try {
        WS.views[id].onShow();
      } catch {}
  },
  // the next or previous view; Projects (the dashboard) is part of the loop
  cycle(d) {
    const v = WS.real().length ? ['projects', ...WS.real()] : [];
    if (!v.length) return;
    const i = Math.max(0, v.indexOf(WS.tab));
    wsGo(v[(i + d + v.length) % v.length]);
  },
  changed(ch) {
    WS.ver++;
    if (WS.flushT) return;
    WS.pending = Object.assign(WS.pending || {}, ch);
    WS.flushT = requestAnimationFrame(() => {
      WS.flushT = 0;
      const c = WS.pending || {};
      WS.pending = null;
      if (!WS.on) return;
      WS.renderTabs();
      const host = $('wsmain').querySelector('.wsv[data-v="' + WS.tab + '"]'),
        v = WS.views[WS.tab];
      wsRenderSide();
      if (host && v && WS.synced) {
        WS.drawn[WS.tab] = WS.ver;
        try {
          if (v.update) v.update(c, host);
          else v.render(host);
        } catch (e) {
          console.error(e);
        }
      }
    });
  },
  renderTabs() {
    const home = mode === 'dash' && !!me && !!(typeof dd !== 'undefined' && dd) && onTeamPage();
    if (!home && !(proj && proj.ws && mode === 'editor')) {
      document.body.classList.remove('wsTabs');
      return;
    }
    const od = home
        ? (() => {
            const t = WD.today();
            return (dd.dueTasks || []).filter((x) => x < t).length;
          })()
        : WSD.overdue().length,
      cur = home ? 'projects' : WS.tab;
    const h = WS_VIEWS.map(([id, t], i) => {
      const on = cur === id;
      return (
        `<button type="button" role="tab" class="wst${on ? ' on' : ''}" data-wsv="${id}" aria-selected="${on}" tabindex="` +
        `${on ? 0 : -1}" title="${t} (${wsKbd('Ctrl')}+${i + 1} or Alt+${i + 1})">` +
        `${wsIc(id)}<span>${t}</span>` +
        (id === 'tasks' && od
          ? `<i class="wsb" title="${od} overdue">${od > 9 ? '9+' : od}</i>`
          : '') +
        `</button>`
      );
    }).join('');
    for (const id of ['wstabs', 'wstabs2']) {
      const el = $(id);
      if (el && el.dataset.h !== h) {
        el.innerHTML = h;
        el.dataset.h = h;
      }
    }
    document.body.classList.add('wsTabs');
    wsFitTabs();
  },
  openItem(id, o) {
    return wsItemDialog(id, o);
  },
  openFile(n) {
    if (/^project:/.test(n || '')) {
      wsOpenProjectRef(n);
      return;
    }
  },
  palette() {
    wsPalette();
  },
  keys() {
    wsKeys();
  },
};
/* the tab bar shows a label on every tab when the header has room, and only on the active one when
   it does not */
function wsFitTabs() {
  const nav = document.getElementById('wstabs');
  if (!nav || !nav.isConnected || getComputedStyle(nav).display === 'none') return;
  nav.classList.remove('cmp');
  const a = nav.previousElementSibling,
    b2 = nav.nextElementSibling;
  if (!a || !b2) return;
  // the room left beside the tabs: up to the logo, and up to the pictures and the gear
  const n = nav.getBoundingClientRect(),
    left = n.left - a.getBoundingClientRect().left,
    right = b2.getBoundingClientRect().right - n.right;
  if (Math.min(left, right) < 12) nav.classList.add('cmp');
}
window.addEventListener('resize', wsDeb(wsFitTabs, 60));
try {
  const hd = document.querySelector('header');
  if (hd)
    new MutationObserver(wsDeb(wsFitTabs, 80)).observe(hd, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden'],
    });
} catch {}
const wsTab = () => (WS.on ? WS.tab : 'docs');

/* tabs: click, and left/right arrows when one has focus */
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-wsv]');
  if (b && b.classList.contains('wst')) {
    e.preventDefault();
    wsGo(b.dataset.wsv);
  }
});
document.addEventListener('keydown', (e) => {
  const b = e.target.closest && e.target.closest('.wst');
  if (!b) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    WS.cycle(e.key === 'ArrowRight' ? 1 : -1);
    const n = document.querySelector('#wstabs .wst.on, #wstabs2 .wst.on');
    if (n) n.focus();
  }
});

/* ---------- keyboard: Ctrl/Alt+1..8, Ctrl+Tab, Tab, Ctrl+K ---------- */
document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing) return;
    if (mode === 'dash') {
      wsDashKey(e);
      return;
    }
    if (!WS.on || mode !== 'editor' || !proj) return;
    const k = e.key || '',
      code = e.code || '',
      typing = wsTyping(e.target),
      dlg = document.querySelector('.modal'),
      pal = document.querySelector('.ws-pal');
    const mod = WS_MAC ? e.metaKey : e.ctrlKey;
    if (mod && !e.altKey && !e.shiftKey && k.toLowerCase() === 'k' && !dlg) {
      e.preventDefault();
      e.stopPropagation();
      wsPalette();
      return;
    }
    if (pal) return;
    const dm = /^(?:Digit|Numpad)([1-8])$/.exec(code);
    if (dm) {
      const n = +dm[1],
        id = WS_VIEWS[n - 1][0],
        mods = (e.ctrlKey ? 1 : 0) + (e.metaKey ? 1 : 0) + (e.altKey ? 1 : 0);
      const chord =
        !e.shiftKey &&
        mods === 1 &&
        (e.ctrlKey || e.metaKey || (e.altKey && !WS_MAC && code.startsWith('Digit')));
      if (chord || (!mods && !e.shiftKey && !typing && !dlg)) {
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        wsGo(id);
        return;
      }
    }
    if (k === 'Tab' && e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      WS.cycle(e.shiftKey ? -1 : 1);
      return;
    }
    if (
      (k === 'PageDown' || k === 'PageUp') &&
      e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.shiftKey
    ) {
      e.preventDefault();
      e.stopPropagation();
      WS.cycle(k === 'PageDown' ? 1 : -1);
      return;
    }
    if (dlg) return;
    const a = document.activeElement,
      idle =
        !a ||
        a === document.body ||
        a.classList.contains('wsv') ||
        a.id === 'wsmain' ||
        (a.classList && a.classList.contains('cv-stage'));
    if (k === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && idle) {
      e.preventDefault();
      WS.cycle(e.shiftKey ? -1 : 1);
      return;
    }
    if (!typing) {
      if (mod && !e.altKey && k.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? WSD.redo() : WSD.undo();
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && k.toLowerCase() === 'y') {
        e.preventDefault();
        WSD.redo();
        return;
      }
    }
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && k === '?') {
      e.preventDefault();
      wsKeys();
      return;
    }
    if (!typing) {
      const v = WS.views[WS.tab];
      if (v && v.onKey && v.onKey(e) === true) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  },
  true,
);

/* ---------- recent projects (for the switcher and the palette) ---------- */
function wsRecentAdd() {
  try {
    const list = JSON.parse(store.get('aau:recent') || '[]').filter((r) => r.i !== proj.id);
    list.unshift({ c: proj.code, i: proj.id, t: proj.title, tm: proj.team || '' });
    store.set('aau:recent', JSON.stringify(list.slice(0, 14)));
  } catch {}
}
const wsRecent = () => {
  try {
    return JSON.parse(store.get('aau:recent') || '[]');
  } catch {
    return [];
  }
};

/* ---------- the projects of the home page / team (for links from tasks and the canvas, and the
   sidebar) ---------- */
let wsWant = null,
  wsTeams = null, // the teams you are in, from the last dashboard load
  wsDash = null,
  wsDashFor = null,
  wsDashBusy = false;
const wsScopeKey = () => (proj && proj.ws ? proj.team || '' : scope || '');
function wsProjects() {
  const k = wsScopeKey();
  if (typeof dd !== 'undefined' && dd && (dd.team ? dd.team.code : '') === k)
    return (dd.docs || []).slice().sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  if (wsDash && wsDashFor === k) return wsDash;
  return null;
}
async function wsDashLoad() {
  const k = wsScopeKey();
  if (wsDashBusy || (wsDash && wsDashFor === k && Date.now() - wsDashLoad.at < 20000)) return;
  wsDashBusy = true;
  try {
    const r = await api('GET', 'dash' + (k ? '?team=' + encodeURIComponent(k) : ''));
    wsDash = (r.docs || []).slice().sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    if (Array.isArray(r.teams)) wsTeams = r.teams;
    wsDashFor = k;
    wsDashLoad.at = Date.now();
    if (WS.on) {
      wsRenderSide();
      WS.changed({ projects: 1 });
    }
  } catch {
  } finally {
    wsDashBusy = false;
  }
}
wsDashLoad.at = 0;
/* a project in a task or on the canvas is stored as "project:CODE|Title" */
const wsProjRef = (code, title) =>
  'project:' +
  code +
  '|' +
  String(title || 'Project')
    .replace(/[\r\n]/g, ' ')
    .slice(0, 80);
// whether project `p` ({ code, old }) is the one that `code` names, also by a code it had before
const codeIs = (p, code) => p.code === code || (p.old || []).includes(code);
const wsIsProjRef = (n) => /^project:[A-Za-z0-9]{4,16}\|/.test(String(n || ''));
const wsProjParts = (n) => {
  const m = /^project:([A-Za-z0-9]{4,16})\|(.*)$/.exec(String(n || ''));
  return m ? { code: m[1], title: m[2] } : null;
};
function wsOpenProjectRef(n) {
  const p = wsProjParts(n);
  if (!p) return;
  openProject(p.code).catch((x) => toast(x.message || 'That project could not be opened'));
}
/* where a tab leads: Projects is the dashboard, every other tab is a view of the workspace of this
   home page or team */
function wsGo(id) {
  if (mode === 'dash') {
    if (id === 'projects') {
      homeOn = false;
      qnTab = false;
      loadDash();
      return;
    }
    openWorkspace(id);
    return;
  }
  if (!proj || !proj.ws) return;
  if (id === 'projects') {
    showDash();
    return;
  }
  WS.show(id);
}
function wsDashKey(e) {
  if (document.querySelector('.modal') || wsTyping(e.target)) return;
  // Tab / Shift+Tab with nothing focused (or Ctrl+Tab) go on from Projects to Canvas / Surveys,
  // like they move between the views of the workspace
  // (not on the Dashboard, Favorites or Quick notes: those have no tabs)
  if (typeof dd === 'undefined' || !dd || !onTeamPage()) return;
  if (e.key === 'Tab' && !e.altKey && !e.metaKey) {
    const a = document.activeElement;
    if (e.ctrlKey || !a || a === document.body) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) wsGo(e.shiftKey ? WS_REAL[WS_REAL.length - 1] : WS_REAL[0]);
      return;
    }
  }
  const dm = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || '');
  if (!dm) return;
  const mods = (e.ctrlKey ? 1 : 0) + (e.metaKey ? 1 : 0) + (e.altKey ? 1 : 0),
    mod = WS_MAC ? e.metaKey : e.ctrlKey;
  if (e.shiftKey || mods !== 1 || !(mod || (e.altKey && !WS_MAC))) return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) wsGo(WS_VIEWS[+dm[1] - 1][0]);
}
/* ---------- sidebar (Canvas, Tasks, Timeline, Calendar, Surveys) ---------- */
// The menu under the workspace's name: My workspace and each of your teams. Picking one opens
// that workspace on the same tab (Canvas stays Canvas, Tasks stays Tasks).
async function wsScopeMenu(anchor) {
  let teams = typeof dd !== 'undefined' && dd && Array.isArray(dd.teams) ? dd.teams : wsTeams;
  if (!teams) {
    try {
      teams = (await api('GET', 'dash')).teams || [];
      wsTeams = teams;
    } catch {
      teams = [];
    }
  }
  const here = proj.team || '';
  const v = await wsMenu(
    anchor,
    [
      { v: 'me', t: 'My workspace', sub: 'Only you can see it', ic: 'user', on: !here },
      { sep: 1 },
      { hdr: 1, t: 'Teams' },
      ...teams.map((t) => ({
        v: 't:' + t.code,
        t: t.name,
        lead: teamAvatarHtml(t, 22),
        on: t.code === here,
      })),
      ...(teams.length ? [] : [{ t: 'You are not in a team yet', disabled: true }]),
    ],
    { w: 280, search: teams.length > 8 },
  );
  if (!v) return;
  const code = v === 'me' ? '' : v.slice(2);
  if (code === here) return;
  setScope(code);
  openWorkspace(WS.tab || 'canvas');
}
function wsRenderSide() {
  const el = $('wside');
  if (!el || !proj || !proj.ws || $('wsroot').hidden) return;
  const st = el.scrollTop,
    up = WSD.upcoming(8),
    can = WS.canEdit(),
    projs = wsProjects();
  const row = (e) => {
    const c =
      e.k === 'ev'
        ? e.item.h == null
          ? 212
          : e.item.h
        : e.k === 'ms'
          ? 275
          : (WSD.col(e.item.col) || {}).h;
    const late = e.late;
    return (
      `<button type="button" class="ws-row" data-wsa="open-item" data-id="${esc(e.id)}">` +
      `<i class="ws-dot ws-tone" style="${wsTone(c == null ? -1 : c)}"></i>` +
      `<span class="ws-rt">${esc(e.title || '(untitled)')}</span><small class="${late ? 'late' : ''}">` +
      `${late ? 'Overdue' : esc(wsRel(e.s))}</small></button>`
    );
  };
  const tm = proj.team
    ? typeof dd !== 'undefined' && dd && dd.team && dd.team.code === proj.team
      ? dd.team
      : wsTeamInfo && wsTeamInfo.code === proj.team
        ? wsTeamInfo
        : (wsTeams || []).find((t) => t.code === proj.team) || null
    : null;
  // the workspace you are in; a click opens the list of your other workspaces (wsScopeMenu)
  const head =
    `<button type="button" class="ws-proj ws-scope" data-wsa="scope" aria-haspopup="menu" ` +
    `title="Switch to another team's workspace">` +
    (tm
      ? `${teamAvatarHtml(tm, 32)}` +
        `<span class="ws-ptxt"><b>${esc(tm.name)}</b><small>Team workspace</small></span>`
      : `<span class="ws-pico">` +
        esc(((me && me.name) || '?').trim().slice(0, 1).toUpperCase()) +
        `</span><span class="ws-ptxt"><b>` +
        (proj.team ? 'Team workspace' : 'My workspace') +
        `</b><small>` +
        (proj.team ? 'Shared with the team' : 'Only you can see this') +
        `</small></span>`) +
    `${wsIc('chev', 16, 'ws-scv')}</button>`;
  const pl =
    projs === null
      ? '<p class="ws-none">Loading…</p>'
      : projs.length
        ? projs
            .slice(0, 40)
            .map(
              (p) =>
                `<button type="button" class="ws-row" draggable="true" data-wsa="open-proj" data-c="${esc(p.code)}" data-t="` +
                `${esc(p.title)}" title="Open ${esc(p.title)}">` +
                `${wsIc('docs', 16, 'ws-ri')}<span class="ws-rt">` +
                `${esc(p.title || 'Untitled')}</span></button>`,
            )
            .join('') +
          (projs.length > 40
            ? `<button type="button" class="ws-row dim" data-wsa="all-proj">` +
              `<span class="ws-rt">All ${projs.length} projects…</span></button>`
            : '')
        : '<p class="ws-none">No projects here yet.</p>';
  el.innerHTML =
    head +
    (can
      ? `<div class="ws-new"><button type="button" data-wsa="new-task">` +
        `${wsIc('plus', 15)}Task</button>` +
        `<button type="button" data-wsa="new-note">${wsIc('plus', 15)}` +
        `Note</button><button type="button" data-wsa="new-event">` +
        `${wsIc('plus', 15)}Event</button></div>`
      : '') +
    `<button type="button" class="ws-standup" data-wsa="standup"` +
    `${WS.synced ? '' : ' disabled'}><span class="ws-standi">` +
    `${wsIc('play', 14)}</span><span class="ws-ptxt">` +
    `<b>Start the stand-up</b><small>Today's tasks as slides</small></span>` +
    `</button>` +
    `<div class="ws-sec"><div class="ws-st"><span>Projects</span>` +
    `<button type="button" class="ws-ib" data-wsa="all-proj" title="All projects" aria-label="All projects">` +
    `${wsIc('projects', 16)}</button></div>${pl}</div>` +
    `<div class="ws-sec"><div class="ws-st"><span>Coming up</span></div>` +
    (!WS.synced
      ? '<p class="ws-none">Loading…</p>'
      : up.length
        ? up.map(row).join('')
        : '<p class="ws-none">Nothing scheduled. Give a task a date, or add an event, ' +
          'and it shows up here.</p>') +
    `</div>` +
    `<div class="ws-foot"><button type="button" data-wsa="feed">` +
    `${wsIc('rss', 15)}Calendar feed</button>` +
    `<button type="button" data-wsa="keys">${wsIc('kbd', 15)}` +
    `Shortcuts</button></div>`;
  el.scrollTop = st;
  if (typeof fillAvatars === 'function') fillAvatars(el);
}
$('wside').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-wsa]');
  if (!b) return;
  const a = b.dataset.wsa;
  if (a === 'scope') wsScopeMenu(b);
  else if (a === 'open-proj') openProject(b.dataset.c).catch((x) => toast(x.message));
  else if (a === 'all-proj') showDash();
  else if (a === 'open-item') WS.openItem(b.dataset.id);
  else if (a === 'new-task') wsNew('task');
  else if (a === 'new-note') wsNew('note');
  else if (a === 'new-event') wsNew('ev');
  else if (a === 'feed') wsFeedDialog();
  else if (a === 'keys') wsKeys();
  else if (a === 'standup') WSU.open();
});
$('wside').addEventListener('dragstart', (e) => {
  const r = e.target.closest('[data-wsa="open-proj"]');
  if (!r) return;
  const ref = wsProjRef(r.dataset.c, r.dataset.t);
  e.dataTransfer.setData('application/x-aau-file', ref);
  e.dataTransfer.setData('text/plain', r.dataset.t || '');
  e.dataTransfer.effectAllowed = 'copy';
});
async function wsSwitchProject(anchor) {
  const projs = wsProjects() || [];
  const v = await wsMenu(
    anchor,
    [
      { hdr: 1, t: 'Projects' },
      ...projs.map((r) => ({ v: r.code, t: r.title, ic: 'docs' })),
      ...(projs.length ? [] : [{ hdr: 1, t: 'No projects here yet' }]),
      { sep: 1 },
      { v: '__all', t: 'All projects…', ic: 'grid' },
    ],
    { w: 260, search: projs.length > 6 },
  );
  if (v === '__all') showDash();
  else if (v) openProject(v).catch((x) => toast(x.message));
}
/* quick create from anywhere */
function wsNew(kind, preset) {
  if (!WS.canEdit()) return toast('You can only look at this workspace');
  if (kind === 'note') {
    WS.show('canvas');
    setTimeout(() => {
      if (typeof WCV !== 'undefined') WCV.newNote();
    }, 30);
    return;
  }
  return wsItemDialog(null, Object.assign({ k: kind }, preset || {}));
}
