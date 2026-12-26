/*
 * The workspace (Canvas, Tasks, Timeline, Calendar and Surveys around the Typst
 * editor) starts here: its icons and colours, people (names and pictures for
 * assignees), and the shared store. Tasks, milestones, events, canvas cards and
 * connections live inside the project's Yjs document, so everyone sees a change
 * at once.
 */

const WSL = WSLIB,
  WD = WSLIB.WD;
const WS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
const WSI = {
  canvas:
    '<rect x="3" y="4" width="8" height="6" rx="1.6"/>' +
    '<rect x="13" y="14" width="8" height="6" rx="1.6"/>' +
    '<path d="M11 7h2.5a3 3 0 0 1 3 3v4"/>',
  docs: '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19M8.5 13h7M8.5 16.5h5"/>',
  tasks:
    '<rect x="3.5" y="4" width="5" height="16" rx="1.5"/>' +
    '<rect x="10" y="4" width="5" height="10" rx="1.5"/>' +
    '<rect x="16.5" y="4" width="4" height="13" rx="1.5"/>',
  timeline:
    '<rect x="3.5" y="4.5" width="9" height="3.6" rx="1.3"/>' +
    '<rect x="8" y="10.2" width="9" height="3.6" rx="1.3"/>' +
    '<rect x="12" y="15.9" width="8.5" height="3.6" rx="1.3"/>',
  calendar:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m14.5 6-6 6 6 6"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  note: '<path d="M5 4h14v10l-5 6H5z"/><path d="M14 20v-5a1 1 0 0 1 1-1h5"/>',
  text: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',
  image:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/>' +
    '<circle cx="9" cy="10" r="1.7"/>' +
    '<path d="m4 17 5-4.5 3.5 3L16 12l4 4.5"/>',
  link:
    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>' +
    '<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  group:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2" stroke-dasharray="3 3"/><path d="M3.5 9.5h7"/>',
  todo:
    '<rect x="3.5" y="4.5" width="6" height="6" rx="1.5"/>' +
    '<path d="m4.9 7.6 1.3 1.3 2.3-2.5M13 7.5h7.5"/>' +
    '<rect x="3.5" y="13.5" width="6" height="6" rx="1.5"/><path d="M13 16.5h7.5"/>',
  task: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>',
  ms: '<path d="M12 3.5 20.5 12 12 20.5 3.5 12z"/>',
  event:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/>',
  flag: '<path d="M5 21V4M5 4.5h11l-2 3.5 2 3.5H5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  tag:
    '<path d="M3.5 12.2V4.5h7.7l9 9a1.6 1.6 0 0 1 0 2.2l-5.5 5.5a1.6 1.6 0 0 1-2.2 0z"/>' +
    '<circle cx="8" cy="9" r="1.3"/>',
  clip: '<path d="m20 11-8.2 8.2a5 5 0 0 1-7-7L13.5 3.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5L14.6 7"/>',
  filter: '<path d="M4 5h16l-6.2 7.2V19l-3.6-2v-4.8z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/>',
  copy:
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/>' +
    '<path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12"/>',
  redo: '<path d="m15 7 4.5 4.5L15 16M19 11.5H9.5a5 5 0 0 0 0 10H12"/>',
  hand:
    '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10V4.8a1.5 1.5 0 0 1 3 0V11M14 10.5V6.6a1.5 1.5 0 ' +
    '0 1 3 0V13M17 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.7-2.3L4.6 14.8a1.6 1.6 ' +
    '0 0 1 2.4-2.1L8 14"/>',
  cursor: '<path d="m5 3.5 13.5 7.2-5.6 1.7L10.8 18z"/>',
  fit:
    '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 ' +
    '0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  rss: '<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6" cy="18" r="1.4"/>',
  repeat:
    '<path d="M17 3.5 20.5 7 17 10.5M3.5 11V9a2 2 0 0 1 2-2h15M7 20.5 3.5 17 7 13.5M20.5 13v2a2 2 0 0 1-2 2h-15"/>',
  projects:
    '<rect x="4" y="4" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4"/>',
  grid:
    '<rect x="4" y="4" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4"/>' +
    '<rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4"/>',
  kbd:
    '<rect x="2.5" y="6" width="19" height="12" rx="2.4"/>' +
    '<path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  surveys:
    '<rect x="4.5" y="3.5" width="15" height="17.5" rx="2.4"/>' +
    '<path d="M8.5 3.5V2.5h7v1M8.5 9.5h.01M8.5 13.5h.01M8.5 17.5h.01M11.5 9.5h4M11.5 13.5h4M11.5 17.5h2.5"/>',
  dep: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8.2 6H13a3 3 0 0 1 3 3v6.8"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  stats: '<path d="M4 20h16M6.5 20v-6M11 20V8M15.5 20v-9M20 20V4"/>',
  sources:
    '<path d="M12 6.2C10 4.7 7.3 4.2 3.5 4.5v13.6c3.8-.3 6.5.2 8.5 1.7 ' +
    '2-1.5 4.7-2 8.5-1.7V4.5c-3.8-.3-6.5.2-8.5 1.7z"/>' +
    '<path d="M12 6.2v13.6"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17h.01"/>',
};
const wsIc = (n, s, cls) =>
  `<svg class="wsi${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"` +
  (s ? ` style="width:${s}px;height:${s}px"` : '') +
  `>${WSI[n] || ''}</svg>`;
const WS_VIEWS = [
  ['projects', 'Projects'],
  ['canvas', 'Canvas'],
  ['tasks', 'Tasks'],
  ['timeline', 'Timeline'],
  ['calendar', 'Calendar'],
  ['surveys', 'Surveys'],
  ['stats', 'Stats'],
  ['sources', 'Sources'],
];
/* the views that need the hidden workspace of the home page / a team (Projects is the dashboard
   itself) */
const WS_REAL = WS_VIEWS.map((v) => v[0]).filter((id) => id !== 'projects');
const WS_HUES = [8, 28, 44, 142, 172, 212, 245, 275, 330, -1];
const WS_PRI = [
  ['0', 'No priority'],
  ['1', 'Low'],
  ['2', 'Medium'],
  ['3', 'High'],
  ['4', 'Urgent'],
];
const wsTone = (h) => (h < 0 || h == null ? '--h:220;--s:7%' : '--h:' + h + ';--s:72%');
const wsDeb = (fn, ms) => {
  let t = 0;
  const f = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  f.now = (...a) => {
    clearTimeout(t);
    fn(...a);
  };
  f.cancel = () => clearTimeout(t);
  return f;
};
const wsId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const wsSame = (a, b) =>
  a === b || (a && b && typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));
const wsTyping = (el) =>
  !!(
    el &&
    (el.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ||
      (el.closest && el.closest('.cm-editor')))
  );
const wsKbd = (s) =>
  WS_MAC ? s.replace('Ctrl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧') : s;

/* ---------- people (names and pictures for assignees) ---------- */
const WSP = new Map();
let wsTeamInfo = null;
const wsPerson = (e) => WSP.get(e) || { email: e, name: String(e || '?').split('@')[0] };
const wsAvatar = (e, s) => {
  const p = wsPerson(e);
  return avatarHtml({ name: p.name, email: p.email, ah: p.ah, av: p.av }, s);
};
async function wsPeopleLoad() {
  WSP.clear();
  if (me) WSP.set(me.email, { email: me.email, name: me.name, ah: me.ah, av: me.av });
  const code = proj && proj.team;
  if (code) {
    try {
      const r = await api('GET', 'dash?team=' + encodeURIComponent(code));
      if (r && r.team && proj && proj.team === code) {
        wsTeamInfo = r.team;
        (r.team.members || []).forEach((m) => WSP.set(m.email, m));
      }
    } catch {}
  }
  if (WS.on) {
    WS.changed({ people: 1 });
    if (typeof wsRenderSide === 'function') wsRenderSide();
  }
}
function wsPeopleList() {
  const out = new Map(WSP);
  for (const it of WSD.items())
    for (const w of it.who || []) if (!out.has(w)) out.set(w, wsPerson(w));
  return [...out.values()].sort((a, b) =>
    a.email === (me && me.email)
      ? -1
      : b.email === (me && me.email)
        ? 1
        : String(a.name).localeCompare(b.name),
  );
}

// the one place where a text changed: from `at`, `cut` characters became `add`
function wsDiff(was, to) {
  const max = Math.min(was.length, to.length);
  let a = 0,
    b = 0;
  while (a < max && was[a] === to[a]) a++;
  while (b < max - a && was[was.length - 1 - b] === to[to.length - 1 - b]) b++;
  // (never between the two halves of an emoji)
  if (a && /[\ud800-\udbff]/.test(was[a - 1])) a--;
  if (b && /[\udc00-\udfff]/.test(was[was.length - b])) b--;
  return { at: a, cut: was.length - a - b, add: to.slice(a, to.length - b) };
}

/* ---------- the shared store: tasks, milestones, events, canvas cards and connections live inside
   the project's Yjs document ---------- */
const WSD = (function () {
  const ORIGIN = { wsTx: 1 };
  const S = {
    items: new Map(),
    cards: new Map(),
    edges: new Map(),
    cfg: {},
    svs: new Map(),
    qs: new Map(),
    srcs: new Map(),
  };
  let y = null,
    mI = null,
    mC = null,
    mE = null,
    mG = null,
    mS = null,
    mQ = null,
    mR = null,
    um = null,
    obs = [];
  const subs = new Set();
  const DEF_COLS = [
    { id: 'todo', n: 'To do', h: 215 },
    { id: 'doing', n: 'In progress', h: 38 },
    { id: 'done', n: 'Done', h: 145, dn: true },
  ];
  const snap = (id, m) => {
    const o = m.toJSON();
    o.id = id;
    return o;
  };
  const normItem = (o) => {
    for (const k of ['tags', 'deps', 'who', 'att', 'cl']) if (!Array.isArray(o[k])) o[k] = [];
    return o;
  };
  function rebuild() {
    S.items.clear();
    S.cards.clear();
    S.edges.clear();
    S.svs.clear();
    S.qs.clear();
    S.srcs.clear();
    mR.forEach((m, id) => S.srcs.set(id, snap(id, m)));
    mS.forEach((m, id) => S.svs.set(id, snap(id, m)));
    mQ.forEach((m, id) => S.qs.set(id, snap(id, m)));
    mI.forEach((m, id) => S.items.set(id, normItem(snap(id, m))));
    mC.forEach((m, id) => S.cards.set(id, snap(id, m)));
    mE.forEach((m, id) => S.edges.set(id, snap(id, m)));
    S.cfg = mG.toJSON();
  }
  const emit = (ch) => {
    for (const f of [...subs]) {
      try {
        f(ch);
      } catch (e) {
        console.error(e);
      }
    }
  };
  function watch(kind, map, store, norm) {
    const f = (evs, tr) => {
      const ids = new Set();
      for (const ev of evs) {
        if (ev.target === map) ev.keys.forEach((_, k) => ids.add(k));
        else if (ev.path && ev.path.length) ids.add(ev.path[0]);
      }
      for (const id of ids) {
        const m = map.get(id);
        if (m) {
          const o = snap(id, m);
          store.set(id, norm ? norm(o) : o);
        } else store.delete(id);
      }
      emit({ [kind]: ids, local: tr.local, origin: tr.origin === ORIGIN ? 'me' : 'remote' });
    };
    map.observeDeep(f);
    obs.push(() => map.unobserveDeep(f));
  }
  function attach(doc) {
    detach();
    y = doc;
    mI = y.getMap('wsItems');
    mC = y.getMap('wsCards');
    mE = y.getMap('wsEdges');
    mG = y.getMap('wsCfg');
    mS = y.getMap('wsSv');
    mQ = y.getMap('wsQs');
    mR = y.getMap('wsSrc');
    um = new Y.UndoManager([mI, mC, mE, mG, mS, mQ, mR], {
      trackedOrigins: new Set([ORIGIN]),
      captureTimeout: 500,
    });
    rebuild();
    watch('items', mI, S.items, normItem);
    watch('cards', mC, S.cards);
    watch('edges', mE, S.edges);
    watch('svs', mS, S.svs);
    watch('qs', mQ, S.qs);
    watch('srcs', mR, S.srcs);
    const fg = () => {
      S.cfg = mG.toJSON();
      emit({ cfg: 1, local: false });
    };
    mG.observe(fg);
    obs.push(() => mG.unobserve(fg));
    um.on('stack-item-added', () => emit({ undo: 1 }));
    um.on('stack-item-popped', () => emit({ undo: 1 }));
  }
  function detach() {
    obs.forEach((f) => {
      try {
        f();
      } catch {}
    });
    obs = [];
    if (um) {
      try {
        um.destroy();
      } catch {}
      um = null;
    }
    y = null;
    mI = mC = mE = mG = mS = mQ = mR = null;
    S.items.clear();
    S.cards.clear();
    S.edges.clear();
    S.svs.clear();
    S.qs.clear();
    S.srcs.clear();
    S.cfg = {};
  }
  const can = () => !!(y && proj && proj.canEdit);
  const tx = (fn) => {
    if (!can()) return false;
    y.transact(fn, ORIGIN);
    return true;
  };
  const put = (map, id, f) =>
    tx(() => {
      const m = new Y.Map();
      for (const k in f) if (f[k] !== undefined && f[k] !== null) m.set(k, f[k]);
      map.set(id, m);
    });
  const patch = (map, id, f) =>
    tx(() => {
      const m = map.get(id);
      if (!m) return;
      for (const k in f) {
        const v = f[k];
        if (v === undefined || v === null) {
          if (m.has(k)) m.delete(k);
        } else if (!wsSame(m.get(k), v)) m.set(k, v);
      }
    });
  const cfg = () => {
    const c = S.cfg || {};
    return {
      cols: Array.isArray(c.cols) && c.cols.length ? c.cols : DEF_COLS,
      tags: Array.isArray(c.tags) ? c.tags : [],
      tz: c.tz || '',
      guests: !!c.guests,
      wip: c.wip || {},
      mlog: c.mlog && c.mlog.c ? c.mlog : null, // the project with the meeting log (meetings.js)
      stats: c.stats && typeof c.stats === 'object' ? c.stats : {}, // see stats.js
    };
  };
  const sortTasks = () => {
    const ci = new Map(cfg().cols.map((c, i) => [c.id, i]));
    return [...S.items.values()]
      .filter((i) => i.k === 'task')
      .sort(
        (a, b) =>
          (ci.has(a.col) ? ci.get(a.col) : 99) - (ci.has(b.col) ? ci.get(b.col) : 99) ||
          (a.ord || 0) - (b.ord || 0) ||
          String(a.id).localeCompare(b.id),
      );
  };
  function colOf(it) {
    const cs = cfg().cols;
    return cs.find((c) => c.id === it.col) || cs[0];
  }
  function lastOrd(col) {
    let m = 0;
    for (const i of S.items.values())
      if (i.k === 'task' && i.col === col && (i.ord || 0) > m) m = i.ord || 0;
    return m + 1024;
  }
  return {
    attach,
    detach,
    can,
    tx,
    cfg,
    /* the next change starts a new undo step instead of joining the previous one (used for adding,
       moving and deleting things) */
    stop() {
      if (um) um.stopCapturing();
    },
    on(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
    ready: () => !!y,
    setCfg(p) {
      tx(() => {
        for (const k in p) {
          if (p[k] === undefined) mG.delete(k);
          else if (!wsSame(mG.get(k), p[k])) mG.set(k, p[k]);
        }
      });
    },
    items: () => [...S.items.values()],
    item: (id) => S.items.get(id),
    tasks: sortTasks,
    colOf,
    col: (id) => cfg().cols.find((c) => c.id === id),
    addItem(f) {
      const id = wsId();
      const o = Object.assign({ by: me && me.email, at: Date.now() }, f);
      if (o.k === 'task') {
        if (!o.col || !cfg().cols.some((c) => c.id === o.col)) o.col = cfg().cols[0].id;
        if (o.ord == null) o.ord = lastOrd(o.col);
      }
      for (const k of Object.keys(o))
        if (o[k] === '' || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
      return put(mI, id, o) ? id : null;
    },
    setItem(id, f) {
      return patch(mI, id, f);
    },
    // Text several people can type in at once: kept as shared text, of which only what changed is
    // sent. (It was a plain string before, and still is until somebody types in it.)
    typeItem(id, k, text) {
      return tx(() => {
        const m = mI.get(id),
          t = m && m.get(k);
        if (!m || String(t == null ? '' : t) === text) return;
        if (!(t instanceof Y.Text)) return m.set(k, new Y.Text(text));
        const { at, cut, add } = wsDiff(t.toString(), text);
        if (cut) t.delete(at, cut);
        if (add) t.insert(at, add);
      });
    },
    delItem(id) {
      tx(() => {
        mI.delete(id);
        for (const [oid, m] of mI.entries()) {
          const d = m.get('deps');
          if (Array.isArray(d) && d.includes(id))
            m.set(
              'deps',
              d.filter((x) => x !== id),
            );
        }
        for (const [cid, c] of mC.entries())
          if (c.get('ref') === id) WSD.delCard(cid);
          // and the item it is in a to-do list on the canvas (see todo-lists.js)
          else if (c.get('type') === 'todo')
            for (const k of [...c.keys()])
              if (k.startsWith('r:') && (c.get(k) || {}).ref === id) c.delete(k);
      });
    },
    colTasks: (colId) => sortTasks().filter((t) => (colOf(t) || {}).id === colId),
    moveTask(id, colId, idx) {
      tx(() => {
        const it = S.items.get(id);
        if (!it) return;
        const col = cfg().cols.find((c) => c.id === colId);
        if (!col) return;
        const L = WSD.colTasks(colId).filter((t) => t.id !== id);
        idx = Math.max(0, Math.min(idx == null ? L.length : idx, L.length));
        let ords = L.map((t) => t.ord || 0),
          prev = ords[idx - 1],
          next = ords[idx];
        if (prev != null && next != null && Math.abs(next - prev) < 1e-3) {
          /* the gap has become too small: spread the whole column out again (S.items is stale
             inside this transaction, so work from the local list) */
          ords = L.map((t, i) => (i + 1) * 1024);
          L.forEach((t, i) => patch(mI, t.id, { ord: ords[i] }));
          prev = ords[idx - 1];
          next = ords[idx];
        }
        const ord =
          prev != null && next != null
            ? (prev + next) / 2
            : prev != null
              ? prev + 1024
              : next != null
                ? next - 1024
                : 1024;
        const p = { col: colId, ord };
        if (col.dn && !it.done) {
          p.done = Date.now();
          p.prog = 100;
        } else if (!col.dn && it.done) {
          p.done = null;
          if ((it.prog | 0) === 100) p.prog = 0;
        }
        patch(mI, id, p);
      });
    },
    // ticks a task off (it moves to the done column), or back on
    tick(id) {
      const it = S.items.get(id),
        cols = cfg().cols,
        dc = cols.find((c) => c.dn);
      if (!it) return;
      if (it.done) WSD.moveTask(id, (cols.find((c) => !c.dn) || cols[0]).id, 1e9);
      else if (dc) WSD.moveTask(id, dc.id, 1e9);
      else WSD.setItem(id, { done: Date.now(), prog: 100 });
    },
    cards: () => [...S.cards.values()],
    card: (id) => S.cards.get(id),
    addCard(f) {
      const id = wsId();
      return put(mC, id, Object.assign({ z: Date.now() % 1e9 }, f)) ? id : null;
    },
    setCard(id, f) {
      return patch(mC, id, f);
    },
    delCards(ids) {
      tx(() => {
        const s = new Set(ids);
        ids.forEach((id) => mC.delete(id));
        for (const [eid, e] of mE.entries())
          if (s.has(e.get('fromNode')) || s.has(e.get('toNode'))) mE.delete(eid);
      });
    },
    delCard(id) {
      WSD.delCards([id]);
    },
    edges: () => [...S.edges.values()],
    edge: (id) => S.edges.get(id),
    addEdge(f) {
      const id = wsId();
      return put(mE, id, f) ? id : null;
    },
    setEdge(id, f) {
      return patch(mE, id, f);
    },
    delEdge(id) {
      tx(() => mE.delete(id));
    },
    batch: tx,
    /* surveys: the settings of a survey and its questions (the answers of respondents are kept by
       the server) */
    svs: () =>
      [...S.svs.values()].sort(
        (a, b) => (a.ord || 0) - (b.ord || 0) || String(a.id).localeCompare(b.id),
      ),
    sv: (id) => S.svs.get(id),
    addSv(f, qs) {
      const id = 's' + wsId();
      let ord = 0;
      for (const v of S.svs.values()) ord = Math.max(ord, v.ord || 0);
      return tx(() => {
        put(mS, id, Object.assign({ by: me && me.email, at: Date.now(), ord: ord + 1024 }, f));
        (qs || []).forEach((q, i) =>
          put(mQ, 'q' + wsId() + i, Object.assign({ sv: id, ord: (i + 1) * 1024 }, q)),
        );
      })
        ? id
        : null;
    },
    setSv(id, f) {
      return patch(mS, id, f);
    },
    /* removing a survey cannot be undone (its answers on the server go with it), so this is
       deliberately not an undo step */
    delSv(id) {
      if (!can()) return false;
      y.transact(() => {
        for (const [qid, m] of [...mQ.entries()]) if (m.get('sv') === id) mQ.delete(qid);
        mS.delete(id);
      });
      return true;
    },
    svQs: (sid) =>
      [...S.qs.values()]
        .filter((q) => q.sv === sid)
        .sort((a, b) => (a.ord || 0) - (b.ord || 0) || String(a.id).localeCompare(b.id)),
    allQs: () => [...S.qs.values()],
    q: (id) => S.qs.get(id),
    addQ(sid, f, afterId) {
      const L = WSD.svQs(sid),
        i = afterId ? L.findIndex((q) => q.id === afterId) : L.length - 1,
        prev = L[i],
        next = L[i + 1];
      const ord =
          prev && next
            ? ((prev.ord || 0) + (next.ord || 0)) / 2
            : prev
              ? (prev.ord || 0) + 1024
              : 1024,
        id = 'q' + wsId();
      return put(mQ, id, Object.assign({ sv: sid, ord }, f)) ? id : null;
    },
    setQ(id, f) {
      return patch(mQ, id, f);
    },
    delQ(id) {
      tx(() => mQ.delete(id));
    },
    /* put question id so that it comes right before beforeId (or last) */
    moveQ(id, beforeId) {
      tx(() => {
        const q = S.qs.get(id);
        if (!q) return;
        const L = WSD.svQs(q.sv).filter((x) => x.id !== id);
        const i = beforeId ? L.findIndex((x) => x.id === beforeId) : L.length;
        const prev = L[i - 1],
          next = L[i];
        let ord =
          prev && next
            ? ((prev.ord || 0) + (next.ord || 0)) / 2
            : prev
              ? (prev.ord || 0) + 1024
              : next
                ? (next.ord || 0) - 1024
                : 1024;
        if (prev && next && Math.abs((next.ord || 0) - (prev.ord || 0)) < 1e-3) {
          L.forEach((x, k) => patch(mQ, x.id, { ord: (k + 1) * 1024 }));
          ord = (i + 0.5) * 1024;
        }
        patch(mQ, id, { ord });
      });
    },
    /* sources (sources.js): { type, key, f: the BibTeX fields, tags, by, at }, and next to them
       's:<email>' = 1 (reading) or 2 (read), and 'n:<id>' = a note { by, at, p: page, t: text }.
       Each of those is a key of its own, so two people never overwrite each other's. */
    srcs: () => [...S.srcs.values()],
    src: (id) => S.srcs.get(id),
    addSrcs(list) {
      const ids = [];
      return tx(() => {
        for (const f of list) {
          const id = wsId() + ids.length;
          put(mR, id, Object.assign({ by: me && me.email, at: Date.now() }, f));
          ids.push(id);
        }
      })
        ? ids
        : null;
    },
    setSrc(id, f) {
      return patch(mR, id, f);
    },
    delSrcs(ids) {
      tx(() => ids.forEach((id) => mR.delete(id)));
    },
    undo() {
      if (um && um.undoStack.length) um.undo();
    },
    redo() {
      if (um && um.redoStack.length) um.redo();
    },
    canUndo: () => !!(um && um.undoStack.length),
    canRedo: () => !!(um && um.redoStack.length),
    stopUndo: () => {
      if (um) um.stopCapturing();
    },
    hold: (ms) => {
      if (um) um.captureTimeout = ms || 500;
    },
    occ: (a, b) => WSL.occurrences([...S.items.values()], a, b),
    overdue() {
      const t = WD.today();
      return sortTasks().filter((i) => !i.done && i.due && i.due < t);
    },
    refsOf(name) {
      return {
        items: [...S.items.values()].filter((i) =>
          (i.att || []).some((a) => a.t === 'file' && a.n === name),
        ),
        cards: [...S.cards.values()].filter((c) => c.type === 'file' && c.file === name),
      };
    },
    upcoming(n) {
      const t = WD.today(),
        out = [];
      for (const e of WSL.occurrences([...S.items.values()], WD.add(t, -60), WD.add(t, 45))) {
        const it = e.item;
        if (e.done || it.done) continue;
        const end = WD.day(e.e);
        if (e.k === 'ev' ? end < t : end < t && e.k === 'task') {
          if (e.k === 'task') out.push({ ...e, late: true });
          continue;
        }
        if (e.k === 'ms' && end < t) continue;
        out.push(e);
      }
      out.sort(
        (a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || (a.s < b.s ? -1 : a.s > b.s ? 1 : 0),
      );
      return out.slice(0, n || 8);
    },
  };
})();
