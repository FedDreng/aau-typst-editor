/*
 * The dialog for a task, milestone or event, and the tag manager.
 */

const WS_EVK = [
  ['lecture', 'Lecture', 212],
  ['exam', 'Exam', 8],
  ['meeting', 'Meeting', 142],
  ['other', 'Other', 275],
];
const WS_REP = [
  ['', 'Does not repeat'],
  ['d', 'Every day'],
  ['w', 'Every week'],
  ['2w', 'Every 2 weeks'],
  ['m', 'Every month'],
  ['y', 'Every year'],
];
const WS_WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const wsEvHue = (it) =>
  it.h != null ? it.h : (WS_EVK.find((x) => x[0] === it.ek) || WS_EVK[3])[2];
function wsHue(it) {
  if (!it) return -1;
  if (it.k === 'ev') return wsEvHue(it);
  if (it.k === 'ms') return it.h != null ? it.h : 275;
  if (it.h != null) return it.h;
  const c = WSD.colOf(it);
  return c && c.h != null ? c.h : 212;
}
const wsKindName = (k) => (k === 'task' ? 'Task' : k === 'ms' ? 'Milestone' : 'Event');
function wsDue(it) {
  if (!it.due) return null;
  const t = WD.today(),
    d = WD.diff(t, it.due);
  const cls = it.done ? 'ok' : d < 0 ? 'late' : d <= 1 ? 'soon' : '';
  return { cls, label: wsRel(it.due) };
}
function wsDraft(o) {
  const k = o.k || 'task',
    d = Object.assign({ k, title: '' }, o);
  if (k === 'task' && !d.col) d.col = WSD.cfg().cols[0].id;
  if (k === 'ev') {
    const t = WD.today();
    if (!d.start) {
      d.start = t + 'T09:00';
      d.end = t + 'T10:00';
    }
    if (!d.end) d.end = d.start;
    if (d.allday == null && d.start.length === 10) d.allday = true;
  }
  if (k === 'ms' && !d.due) d.due = o.start || WD.today();
  for (const x of ['tags', 'deps', 'who', 'att', 'cl']) if (!Array.isArray(d[x])) d[x] = [];
  return d;
}
const wsSwatches = (cur, attr) =>
  `<div class="ws-sw">` +
  WS_HUES.map(
    (h) =>
      `<button type="button" class="ws-swb ws-tone${cur === h ? ' on' : ''}" style="${wsTone(h)}" data-a="${attr}` +
      `" data-h="${h}" aria-label="Colour ${h}"></button>`,
  ).join('') +
  `</div>`;

function wsItemDialog(id, o) {
  o = o || {};
  if (id && !WSD.item(id)) return;
  const editing = !!id,
    draft = editing ? null : wsDraft(o),
    can = WS.canEdit(),
    cur = () => (editing ? WSD.item(id) || { k: 'task' } : draft);
  return wsDlg((c, done) => {
    let unsub = null,
      closed = false;
    const pend = new Set();
    const set = (p, quiet) => {
      if (!can) return;
      if (editing) WSD.setItem(id, p);
      else Object.assign(draft, p);
      if (!quiet) draw();
    };
    const flush = () => {
      const af = document.activeElement;
      if (af && af !== c && c.contains(af) && /^(INPUT|TEXTAREA)$/.test(af.tagName)) af.blur();
    };
    const fin = () => {
      if (closed) return;
      closed = true;
      if (unsub) unsub();
    };
    const close = (v) => {
      if (closed) return;
      flush();
      fin();
      done(v);
    };
    c._beforeClose = () => {
      flush();
      fin();
    };
    const attName = (a) => (a.t === 'proj' ? a.n : a.t === 'file' ? a.n : a.l || a.u);
    const missing = (a) =>
      a.t === 'file' && !(files && (files.has(a.n) || (assets && assets.has(a.n))));
    const projGone = (a) => {
      if (a.t !== 'proj') return false;
      const l = wsProjects();
      return !!l && !l.some((p) => codeIs(p, a.c));
    };
    const fieldsOf = (it) => {
      const k = it.k;
      if (k === 'task') {
        const col = WSD.col(it.col) || WSD.cfg().cols[0],
          pri = it.pri | 0,
          tags = WSD.cfg().tags;
        return (
          `<div class="ws-pr"><label>Status</label>` +
          `<button type="button" class="ws-pb ws-tone" style="${wsTone(col.h)}" data-a="col">` +
          `<i class="ws-dot"></i>${esc(col.n)}${wsIc('chev', 14)}</button></div>` +
          `<div class="ws-pr"><label>Priority</label>` +
          `<button type="button" class="ws-pb" data-a="pri">${wsIc('flag', 15)}` +
          `${esc(WS_PRI[pri][1])}${wsIc('chev', 14)}</button></div>` +
          `<div class="ws-pr"><label>Assignees</label><div class="ws-pv">` +
          ((it.who || []).length
            ? `<span class="ws-avs">` +
              it.who.map((w) => wsAvatar(w, 22)).join('') +
              `</span><span class="ws-pn">` +
              it.who.map((w) => esc(wsPerson(w).name.split(' ')[0])).join(', ') +
              `</span>`
            : '') +
          `<button type="button" class="wsbtn gh sq" data-a="who" title="Assign people" aria-label="Assign people">` +
          `${wsIc('plus', 15)}</button></div></div>` +
          `<div class="ws-pr"><label>Tags</label><div class="ws-pv ws-wrap">` +
          (it.tags || [])
            .map((t) => {
              const x = tags.find((y) => y.id === t);
              return x
                ? `<span class="ws-chip ws-tone" style="${wsTone(x.h)}">${esc(x.n)}</span>`
                : '';
            })
            .join('') +
          `<button type="button" class="wsbtn gh sq" data-a="tags" title="Add tags" aria-label="Add tags">` +
          `${wsIc('plus', 15)}</button></div></div>` +
          `<div class="ws-pr"><label>Start</label><div class="ws-pv">` +
          `<input type="date" data-f="start" value="${esc(it.start || '')}">` +
          (it.start
            ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="start" aria-label="Clear start date">` +
              `${wsIc('x', 14)}</button>`
            : '') +
          `</div></div>` +
          `<div class="ws-pr"><label>Due</label><div class="ws-pv">` +
          `<input type="date" data-f="due" value="${esc(it.due || '')}">` +
          (it.due
            ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="due" aria-label="Clear due date">` +
              `${wsIc('x', 14)}</button>`
            : '') +
          `</div></div>` +
          `<div class="ws-pr"><label>Progress</label><div class="ws-pv">` +
          `<input type="range" min="0" max="100" step="5" data-f="prog" value="${it.prog | 0}">` +
          `<span class="ws-pn">${it.prog | 0}%</span></div></div>`
        );
      }
      if (k === 'ms') {
        return (
          `<div class="ws-pr"><label>Date</label><div class="ws-pv">` +
          `<input type="date" data-f="due" value="${esc(it.due || '')}"></div>` +
          `</div>` +
          `<div class="ws-pr"><label>Status</label><div class="ws-pv">` +
          `<label class="ws-ck2"><input type="checkbox" data-f="msdone" ` +
          `${it.done ? 'checked' : ''}> Reached</label></div></div>` +
          `<div class="ws-pr"><label>Colour</label>${wsSwatches(wsHue(it), 'hue')}</div>`
        );
      }
      const st = it.start || '',
        en = it.end || st,
        ad = it.allday || st.length <= 10,
        rr = it.rr || {},
        wd = rr.d && rr.d.length ? rr.d : [WD.dow(WD.day(st) || WD.today())];
      return (
        `<div class="ws-pr"><label>Type</label>` +
        `<button type="button" class="ws-pb ws-tone" style="${wsTone(wsEvHue(it))}" data-a="ek">` +
        `<i class="ws-dot"></i>` +
        esc((WS_EVK.find((x) => x[0] === it.ek) || WS_EVK[3])[1]) +
        `${wsIc('chev', 14)}</button></div>` +
        `<div class="ws-pr"><label>All day</label><div class="ws-pv">` +
        `<label class="ws-ck2"><input type="checkbox" data-f="allday" ` +
        `${ad ? 'checked' : ''}> All-day event</label></div></div>` +
        `<div class="ws-pr"><label>Starts</label><div class="ws-pv">` +
        `<input type="date" data-f="sd" value="${esc(WD.day(st))}">` +
        (ad
          ? ''
          : `<input type="time" step="900" data-f="st" value="${esc(WD.time(st) || '09:00')}">`) +
        `</div></div>` +
        `<div class="ws-pr"><label>Ends</label><div class="ws-pv">` +
        `<input type="date" data-f="ed" value="${esc(WD.day(en))}">` +
        (ad
          ? ''
          : `<input type="time" step="900" data-f="et" value="${esc(WD.time(en) || '10:00')}">`) +
        `</div></div>` +
        `<div class="ws-pr"><label>Repeat</label>` +
        `<button type="button" class="ws-pb" data-a="rep">${wsIc('repeat', 15)}` +
        esc((WS_REP.find((x) => x[0] === (rr.f || '')) || WS_REP[0])[1]) +
        `${wsIc('chev', 14)}</button></div>` +
        (rr.f === 'w' || rr.f === '2w'
          ? `<div class="ws-pr"><label>On</label><div class="ws-wds">` +
            WS_WD.map(
              (l, i) =>
                `<button type="button" class="ws-wd${wd.includes(i) ? ' on' : ''}" data-a="wd" data-i="${i}">` +
                `${l}</button>`,
            ).join('') +
            `</div></div>`
          : '') +
        (rr.f
          ? `<div class="ws-pr"><label>Until</label><div class="ws-pv">` +
            `<input type="date" data-f="until" value="${esc(rr.u || '')}">` +
            (rr.u
              ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="until" aria-label="Repeat forever">` +
                `${wsIc('x', 14)}</button>`
              : '') +
            `</div></div>`
          : '') +
        `<div class="ws-pr"><label>Where</label><div class="ws-pv">` +
        `<input type="text" data-f="loc" value="${esc(it.loc || '')}" placeholder="Room or link">` +
        `</div></div>` +
        `<div class="ws-pr"><label>Colour</label>${wsSwatches(wsEvHue(it), 'hue')}</div>`
      );
    };
    const mainOf = (it) => {
      const k = it.k,
        att = it.att || [];
      let h = '';
      h +=
        `<textarea class="ws-ttl" data-f="title" rows="1" placeholder="` +
        (k === 'task'
          ? 'What needs to be done?'
          : k === 'ms'
            ? 'Name of the milestone'
            : 'Name of the event') +
        `" aria-label="Title" data-autofocus>${esc(it.title || '')}</textarea>`;
      h +=
        `<div class="ws-sec2"><label>Description</label>` +
        `<textarea class="ws-desc" data-f="desc" rows="3" placeholder="Add details. You can use **bold**, ` +
        `- lists and links." aria-label="Description">${esc(it.desc || '')}` +
        `</textarea></div>`;
      if (k === 'task') {
        const cl = it.cl || [],
          dn = cl.filter((x) => x.d).length;
        h +=
          `<div class="ws-sec2"><label>Checklist` +
          (cl.length ? ` <span class="ws-ct">${dn}/${cl.length}</span>` : '') +
          `</label>` +
          (cl.length
            ? `<div class="ws-bar2"><span style="width:${Math.round((100 * dn) / cl.length)}%">` +
              `</span></div>`
            : '') +
          `<div class="ws-cl">` +
          cl
            .map(
              (x) =>
                `<div class="ws-cli${x.d ? ' d' : ''}" data-cid="${esc(x.id)}">` +
                `<input type="checkbox" data-a="cltoggle" ${x.d ? 'checked' : ''}` +
                ` aria-label="Done">` +
                `<input type="text" class="ws-clt" data-a="cltext" value="${esc(x.t)}" aria-label="Item">` +
                `<button type="button" class="wsbtn gh sq" data-a="cldel" aria-label="Remove item">` +
                `${wsIc('x', 14)}</button></div>`,
            )
            .join('') +
          `</div>` +
          `<input type="text" class="ws-cladd" data-a="cladd" placeholder="Add an item and press Enter" ` +
          `aria-label="Add a checklist item"></div>`;
      }
      h +=
        `<div class="ws-sec2"><label>Attachments</label><div class="ws-atts">` +
        att
          .map(
            (a, i) =>
              `<span class="ws-att${missing(a) || projGone(a) ? ' miss' : ''}" title="` +
              esc(
                a.t === 'proj'
                  ? projGone(a)
                    ? 'This project no longer exists'
                    : 'Open the project'
                  : a.t === 'file'
                    ? missing(a)
                      ? 'This file no longer exists'
                      : 'Attached file'
                    : a.u,
              ) +
              `"><button type="button" class="ws-atb" data-a="openatt" data-i="${i}">` +
              wsIc(a.t === 'file' || a.t === 'proj' ? 'docs' : 'link', 15) +
              `<span>${esc(attName(a))}</span></button>` +
              `<button type="button" class="ws-atx" data-a="rmatt" data-i="${i}" aria-label="Remove">` +
              `${wsIc('x', 12)}</button></span>`,
          )
          .join('') +
        `<button type="button" class="wsbtn" data-a="att">${wsIc('clip', 15)}` +
        `Attach</button></div></div>`;
      if (k === 'task' || k === 'ms') {
        const deps = (it.deps || []).map((d) => WSD.item(d)).filter(Boolean),
          blocks = editing ? WSD.items().filter((x) => (x.deps || []).includes(id)) : [];
        h +=
          `<div class="ws-sec2"><label>Depends on</label><div class="ws-atts">` +
          deps
            .map(
              (d) =>
                `<span class="ws-att">` +
                `<button type="button" class="ws-atb" data-a="opendep" data-id="${esc(d.id)}">` +
                `${wsIc(d.k === 'ms' ? 'ms' : 'task', 15)}<span>` +
                `${esc(d.title || '(untitled)')}</span></button>` +
                `<button type="button" class="ws-atx" data-a="rmdep" data-id="${esc(d.id)}" aria-label="Remove">` +
                `${wsIc('x', 12)}</button></span>`,
            )
            .join('') +
          `<button type="button" class="wsbtn" data-a="dep">${wsIc('dep', 15)}` +
          `Add dependency</button></div>` +
          (blocks.length
            ? `<p class="ws-hint">Blocks: ` +
              blocks
                .map(
                  (b) =>
                    `<button type="button" class="ws-lnk" data-a="opendep" data-id="${esc(b.id)}">` +
                    `${esc(b.title || '(untitled)')}</button>`,
                )
                .join(', ') +
              `</p>`
            : '') +
          `</div>`;
      }
      return h;
    };
    function draw() {
      const it = cur(),
        af =
          document.activeElement && c.contains(document.activeElement)
            ? document.activeElement
            : null,
        key = af
          ? af.dataset.f
            ? '[data-f="' + af.dataset.f + '"]'
            : af.dataset.a
              ? '[data-a="' + af.dataset.a + '"]'
              : ''
          : '',
        pos = af && af.selectionStart != null ? af.selectionStart : null;
      const sc = c.querySelector('.ws-dm') ? c.querySelector('.ws-dm').scrollTop : 0;
      const own = it.by && WSP.get(it.by) ? WSP.get(it.by).name : (it.by || '').split('@')[0];
      c.innerHTML =
        `<div class="ws-dh"><span class="ws-kind">` +
        wsIc(it.k === 'task' ? 'task' : it.k === 'ms' ? 'ms' : 'event', 16) +
        `${wsKindName(it.k)}${editing ? '' : '<em>New</em>'}</span>` +
        `<span class="sp"></span>` +
        (editing && it.k === 'task'
          ? `<button type="button" class="wsbtn${it.done ? ' pri' : ''}" data-a="done">` +
            `${wsIc('check', 15)}${it.done ? 'Completed' : 'Mark complete'}</button>`
          : '') +
        `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
        `${wsIc('x')}</button></div>` +
        `<div class="ws-db"><div class="ws-dm">${mainOf(it)}</div><div class="ws-dp">${fieldsOf(it)}</div></div>` +
        `<div class="ws-df">` +
        (editing && can
          ? `<button type="button" class="wsbtn dg" data-a="delete">` +
            `${wsIc('trash', 15)}Delete</button>` +
            `<button type="button" class="wsbtn gh" data-a="dup">${wsIc('copy', 15)}` +
            `Duplicate</button>`
          : '') +
        (editing &&
        WS.visible().includes('canvas') &&
        typeof WCV !== 'undefined' &&
        (can || WCV.cardsOf('item', it.id).length)
          ? `<button type="button" class="wsbtn gh" data-a="oncanvas" title="` +
            (WCV.cardsOf('item', it.id).length
              ? 'Show where it is on the canvas'
              : 'Put it on the canvas') +
            `">${wsIc('canvas', 15)}` +
            (WCV.cardsOf('item', it.id).length ? 'On canvas' : 'Add to canvas') +
            `</button>`
          : '') +
        `<span class="sp"></span>` +
        (editing
          ? `<small class="ws-by">` +
            (own ? 'Created by ' + esc(own) + ' · ' : '') +
            (it.at ? esc(new Date(it.at).toLocaleDateString()) : '') +
            `</small>`
          : '') +
        (editing
          ? `<button type="button" class="wsbtn pri" data-a="close">Done</button>`
          : `<button type="button" class="wsbtn" data-a="close">Cancel</button>` +
            `<button type="button" class="wsbtn pri" data-a="create">Create ` +
            `${esc(wsKindName(it.k).toLowerCase())}</button>`) +
        `</div>`;
      if (!can)
        c.querySelectorAll('input,textarea,button[data-a]').forEach((x) => {
          if (!/close/.test(x.dataset.a || '')) x.disabled = true;
        });
      c.querySelectorAll('textarea.ws-ttl,textarea.ws-desc').forEach(fit);
      if (key) {
        const n = c.querySelector(key);
        if (n) {
          n.focus({ preventScroll: true });
          if (pos != null)
            try {
              n.setSelectionRange(pos, pos);
            } catch {}
        }
      }
      const m = c.querySelector('.ws-dm');
      if (m) m.scrollTop = sc;
    }
    function fit(t) {
      t.style.height = 'auto';
      t.style.height =
        Math.min(t.scrollHeight + 2, t.classList.contains('ws-ttl') ? 140 : 380) + 'px';
    }
    const rrSet = (p) => {
      const it = cur(),
        rr = Object.assign({}, it.rr || {}, p);
      if (!rr.f) return set({ rr: null });
      set({ rr });
    };
    const saveDates = (p) => set(p);
    /* text and date fields write when you leave them */
    c.addEventListener('input', (e) => {
      if (e.target.matches('textarea.ws-ttl,textarea.ws-desc')) fit(e.target);
      if (e.target.dataset.f === 'prog') {
        const s = e.target.parentElement.querySelector('.ws-pn');
        if (s) s.textContent = e.target.value + '%';
      }
    });
    c.addEventListener('change', (e) => {
      const t = e.target,
        f = t.dataset.f,
        a = t.dataset.a,
        it = cur();
      if (!can) return;
      if (a === 'cltext' || a === 'cltoggle') {
        const row = t.closest('[data-cid]');
        if (!row) return;
        set({
          cl: (it.cl || []).map((x) =>
            x.id === row.dataset.cid
              ? a === 'cltext'
                ? { ...x, t: t.value.trim() || x.t }
                : { ...x, d: t.checked ? 1 : 0 }
              : x,
          ),
        });
        return;
      }
      if (!f) return;
      if (f === 'title') {
        const v = t.value.trim();
        if (!v && editing) {
          t.value = it.title || '';
          return;
        }
        set({ title: v }, true);
        return;
      }
      if (f === 'desc') {
        set({ desc: t.value }, true);
        return;
      }
      if (f === 'loc') {
        set({ loc: t.value.trim() }, true);
        return;
      }
      if (f === 'prog') {
        set({ prog: +t.value });
        return;
      }
      if (f === 'start') {
        const v = t.value || null;
        const p = { start: v };
        if (v && it.due && v > it.due) p.due = v;
        set(p);
        return;
      }
      if (f === 'due') {
        const v = t.value || null;
        const p = { due: v };
        if (it.k === 'task' && v && it.start && v < it.start) p.start = v;
        set(p);
        return;
      }
      if (f === 'msdone') {
        set({ done: t.checked ? Date.now() : null });
        return;
      }
      if (f === 'allday') {
        const s = it.start || WD.today(),
          e2 = it.end || s;
        if (t.checked) set({ allday: true, start: WD.day(s), end: WD.day(e2) });
        else
          set({
            allday: null,
            start: WD.day(s) + 'T' + (WD.time(s) || '09:00'),
            end: WD.day(e2) + 'T' + (WD.time(e2) || '10:00'),
          });
        return;
      }
      if (f === 'sd' || f === 'st' || f === 'ed' || f === 'et') {
        const ad = it.allday || (it.start || '').length <= 10,
          tm = (x) => WD.mins('2000-01-01T' + x);
        let sd = WD.day(it.start || WD.today()),
          ed = WD.day(it.end || it.start || sd),
          stt = WD.time(it.start) || '09:00',
          ett = WD.time(it.end || it.start) || '10:00';
        if (f === 'sd') {
          const dur = WD.diff(sd, ed);
          sd = t.value || sd;
          ed = WD.add(sd, Math.max(0, dur));
        } else if (f === 'ed') ed = t.value || ed;
        else if (f === 'st') {
          const dm = tm(ett) - tm(stt) + WD.diff(sd, ed) * 1440;
          stt = t.value || stt;
          if (dm > 0) {
            const n = tm(stt) + dm;
            ed = WD.add(sd, Math.floor(n / 1440));
            ett = wsFmtT(n % 1440);
          }
        } else ett = t.value || ett;
        if (WD.diff(sd, ed) < 0) ed = sd;
        if (!ad && sd === ed && tm(ett) <= tm(stt)) ett = wsFmtT(Math.min(1439, tm(stt) + 60));
        set(ad ? { start: sd, end: ed } : { start: sd + 'T' + stt, end: ed + 'T' + ett });
        return;
      }
      if (f === 'until') {
        rrSet({ u: t.value || null });
        return;
      }
    });
    c.addEventListener('keydown', (e) => {
      const t = e.target;
      if (e.key === 'Enter' && t.dataset.a === 'cladd') {
        e.preventDefault();
        const v = t.value.trim();
        if (!v) return;
        set({ cl: [...(cur().cl || []), { id: wsId(), t: v }] });
        setTimeout(() => {
          const n = c.querySelector('[data-a="cladd"]');
          if (n) n.focus();
        }, 0);
        return;
      }
      if (e.key === 'Enter' && t.dataset.f === 'title') {
        e.preventDefault();
        if (!editing) {
          create();
        } else t.blur();
        return;
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (!editing) create();
        else close();
      }
    });
    function create() {
      flush();
      const tt = c.querySelector('[data-f="title"]'),
        dd = c.querySelector('[data-f="desc"]');
      if (tt) draft.title = tt.value;
      if (dd) draft.desc = dd.value;
      const it = cur();
      if (!String(it.title || '').trim()) {
        const t = c.querySelector('[data-f="title"]');
        if (t) {
          t.focus();
          t.classList.add('bad');
          setTimeout(() => t.classList.remove('bad'), 700);
        }
        return;
      }
      const nid = WSD.addItem(Object.assign({}, draft, { title: String(draft.title).trim() }));
      if (!nid) {
        toast('This project is view-only');
        return;
      }
      close(nid);
    }
    async function menuFor(a, btn) {
      const it = cur();
      if (a === 'col') {
        const v = await wsMenu(
          btn,
          WSD.cfg().cols.map((x) => ({ v: x.id, t: x.n, dot: x.h, on: x.id === it.col })),
          { w: 200 },
        );
        if (v && v !== it.col) {
          if (editing) WSD.moveTask(id, v, 1e9);
          else set({ col: v });
          draw();
        }
      } else if (a === 'pri') {
        const v = await wsMenu(
          btn,
          WS_PRI.map(([n, l]) => ({ v: n, t: l, on: (it.pri | 0) === +n, ic: 'flag' })),
          { w: 190 },
        );
        if (v !== undefined) set({ pri: +v || null });
      } else if (a === 'ek') {
        const v = await wsMenu(
          btn,
          WS_EVK.map((x) => ({ v: x[0], t: x[1], dot: x[2], on: (it.ek || 'other') === x[0] })),
          { w: 190 },
        );
        if (v) set({ ek: v });
      } else if (a === 'rep') {
        const v = await wsMenu(
          btn,
          WS_REP.map((x) => ({ v: x[0] || '-', t: x[1], on: ((it.rr && it.rr.f) || '') === x[0] })),
          { w: 210 },
        );
        if (v !== undefined) {
          const f = v === '-' ? '' : v;
          if (!f) set({ rr: null });
          else {
            const p = { f };
            if ((f === 'w' || f === '2w') && !(it.rr && it.rr.d))
              p.d = [WD.dow(WD.day(it.start || WD.today()))];
            rrSet(p);
          }
        }
      } else if (a === 'who') {
        wsMenu(
          btn,
          () =>
            wsPeopleList().map((p) => ({
              v: p.email,
              t: p.name,
              sub: p.email === (me && me.email) ? 'You' : '',
              on: (cur().who || []).includes(p.email),
              ic: 'user',
            })),
          {
            multi: true,
            w: 240,
            search: wsPeopleList().length > 7,
            onPick: (v) => {
              const w = cur().who || [];
              set({ who: w.includes(v) ? w.filter((x) => x !== v) : [...w, v] });
            },
          },
        );
      } else if (a === 'tags') {
        wsMenu(
          btn,
          () => [
            ...WSD.cfg().tags.map((t) => ({
              v: t.id,
              t: t.n,
              dot: t.h,
              on: (cur().tags || []).includes(t.id),
            })),
            { sep: 1 },
            { v: '__new', t: 'New tag…', ic: 'plus' },
            ...(WSD.cfg().tags.length ? [{ v: '__manage', t: 'Manage tags…', ic: 'tag' }] : []),
          ],
          {
            multi: true,
            w: 220,
            onPick: async (v) => {
              if (v === '__new') {
                wsFloatClose();
                const t = await wsNewTag();
                if (t) set({ tags: [...(cur().tags || []), t.id] });
              } else if (v === '__manage') {
                wsFloatClose();
                await wsTagsDialog();
                draw();
              } else {
                const w = cur().tags || [];
                set({ tags: w.includes(v) ? w.filter((x) => x !== v) : [...w, v] });
              }
            },
          },
        );
      } else if (a === 'att') {
        wsDashLoad();
        wsMenu(
          btn,
          () => {
            const at = cur().att || [],
              pl = wsProjects() || [];
            return [
              { hdr: 1, t: 'Projects' },
              ...pl.map((p) => ({
                v: 'p:' + p.code,
                t: p.title || 'Untitled',
                ic: 'docs',
                on: at.some((x) => x.t === 'proj' && codeIs(p, x.c)),
              })),
              ...(pl.length
                ? []
                : [
                    {
                      hdr: 1,
                      t: wsProjects() === null ? 'Loading projects…' : 'No projects here yet',
                    },
                  ]),
              { sep: 1 },
              { v: '__link', t: 'Add a link…', ic: 'link' },
            ];
          },
          {
            multi: true,
            w: 260,
            search: (wsProjects() || []).length > 8,
            onPick: async (v) => {
              if (v === '__link') {
                wsFloatClose();
                const u = await askText('Add a link', { placeholder: 'https://…', ok: 'Add' });
                if (!u) return;
                let url = u.trim();
                if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
                try {
                  new URL(url);
                } catch {
                  return toast('That does not look like a link');
                }
                const l = await askText('Name for the link', {
                  value: new URL(url).hostname.replace(/^www\./, ''),
                  ok: 'Save',
                });
                set({
                  att: [
                    ...(cur().att || []),
                    { t: 'link', u: url, l: (l || new URL(url).hostname).slice(0, 80) },
                  ],
                });
                return;
              }
              const code = v.slice(2),
                at = cur().att || [],
                pr = (wsProjects() || []).find((p) => p.code === code);
              const same = (x) => x.t === 'proj' && codeIs(pr || { code }, x.c);
              set({
                att: at.some(same)
                  ? at.filter((x) => !same(x))
                  : [
                      ...at,
                      { t: 'proj', c: code, n: ((pr && pr.title) || 'Project').slice(0, 80) },
                    ],
              });
            },
          },
        );
      } else if (a === 'dep') {
        const others = WSD.items().filter(
          (x) =>
            (x.k === 'task' || x.k === 'ms') &&
            x.id !== id &&
            !(it.deps || []).includes(x.id) &&
            !(editing && (x.deps || []).includes(id)),
        );
        const v = await wsMenu(
          btn,
          others.map((x) => ({
            v: x.id,
            t: x.title || '(untitled)',
            sub: wsKindName(x.k) + (x.due ? ' · ' + wsRel(x.due) : ''),
            ic: x.k === 'ms' ? 'ms' : 'task',
          })),
          { w: 280, search: true },
        );
        if (v) set({ deps: [...(cur().deps || []), v] });
      }
    }
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]');
      if (!b || b.matches('input[type=text],input[type=checkbox]')) return;
      const a = b.dataset.a,
        it = cur();
      if (a === 'close') {
        close(null);
        return;
      }
      if (!can && a !== 'openatt' && a !== 'opendep') return;
      if (a === 'create') return create();
      if (a === 'done') {
        const cols = WSD.cfg().cols,
          dc = cols.find((x) => x.dn);
        if (it.done) {
          const back = cols.find((x) => !x.dn) || cols[0];
          WSD.moveTask(id, back.id, 1e9);
        } else if (dc) WSD.moveTask(id, dc.id, 1e9);
        else WSD.setItem(id, { done: Date.now(), prog: 100 });
        draw();
        return;
      }
      if (a === 'delete') {
        if (
          await askConfirm(
            'Delete this ' + wsKindName(it.k).toLowerCase() + '?',
            it.k === 'ev' && it.rr && it.rr.f
              ? 'All repeats of this event are deleted too.'
              : 'It is removed for everyone in this project. You can undo it with ' +
                  wsKbd('Ctrl') +
                  '+Z.',
            { ok: 'Delete', danger: true },
          )
        ) {
          WSD.delItem(id);
          close(null);
        }
        return;
      }
      if (a === 'oncanvas') {
        close(null);
        setTimeout(() => WCV.addItem(it.id), 30);
        return;
      }
      if (a === 'dup') {
        const cp = { ...it };
        delete cp.id;
        delete cp.done;
        delete cp.ord;
        cp.title = (it.title || '') + ' (copy)';
        const nid = WSD.addItem(cp);
        close(null);
        if (nid) setTimeout(() => wsItemDialog(nid), 30);
        return;
      }
      if (a === 'clear') {
        const f = b.dataset.f;
        if (f === 'until') rrSet({ u: null });
        else set({ [f]: null });
        return;
      }
      if (a === 'hue') {
        set({ h: +b.dataset.h });
        return;
      }
      if (a === 'wd') {
        const i = +b.dataset.i,
          rr = it.rr || {},
          d = new Set(rr.d && rr.d.length ? rr.d : [WD.dow(WD.day(it.start || WD.today()))]);
        if (d.has(i)) {
          if (d.size > 1) d.delete(i);
        } else d.add(i);
        rrSet({ d: [...d].sort() });
        return;
      }
      if (a === 'cldel') {
        const row = b.closest('[data-cid]');
        set({ cl: (it.cl || []).filter((x) => x.id !== row.dataset.cid) });
        return;
      }
      if (a === 'rmatt') {
        set({ att: (it.att || []).filter((_, i) => i !== +b.dataset.i) });
        return;
      }
      if (a === 'rmdep') {
        set({ deps: (it.deps || []).filter((x) => x !== b.dataset.id) });
        return;
      }
      if (a === 'openatt') {
        const at = (it.att || [])[+b.dataset.i];
        if (!at) return;
        if (at.t === 'link') {
          window.open(at.u, '_blank', 'noopener,noreferrer');
        } else if (at.t === 'proj') {
          close(null);
          openProject(at.c).catch((x) => toast(x.message || 'That project could not be opened'));
        } else if (!missing(at)) {
          close(null);
        }
        return;
      }
      if (a === 'opendep') {
        close(null);
        setTimeout(() => wsItemDialog(b.dataset.id), 30);
        return;
      }
      menuFor(a, b);
    });
    if (editing)
      unsub = WSD.on((ch) => {
        if (closed) return;
        if (ch.items && ch.items.has(id)) {
          if (!WSD.item(id)) return close(null);
          const af = document.activeElement;
          if (
            af &&
            c.contains(af) &&
            /^(INPUT|TEXTAREA)$/.test(af.tagName) &&
            af.type !== 'checkbox'
          )
            return;
          draw();
        }
      });
    draw();
    const t = c.querySelector('[data-f="title"]');
    if (t && !editing) {
      t.focus();
    }
  }, 'ws-itemdlg');
}

/* ---------- tags ---------- */
async function wsNewTag() {
  const n = await askText('New tag', { placeholder: 'Research, Writing, Figures…', ok: 'Create' });
  if (!n) return null;
  const tags = WSD.cfg().tags,
    used = new Set(tags.map((t) => t.h)),
    h = WS_HUES.filter((x) => x >= 0).find((x) => !used.has(x));
  const t = { id: wsId(), n: n.trim().slice(0, 30), h: h == null ? WS_HUES[tags.length % 9] : h };
  WSD.setCfg({ tags: [...tags, t] });
  return t;
}
function wsTagsDialog() {
  return wsDlg((c, done) => {
    const draw = () => {
      const tags = WSD.cfg().tags;
      c.innerHTML =
        `<div class="ws-dh"><span class="ws-kind">${wsIc('tag', 16)}Tags</span>` +
        `<span class="sp"></span>` +
        `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
        `${wsIc('x')}</button></div>` +
        `<div class="ws-db" style="display:block;padding:16px 20px;overflow:auto">` +
        (tags.length
          ? tags
              .map(
                (t) =>
                  `<div class="ws-tgr" data-id="${esc(t.id)}"><span class="ws-tone" style="${wsTone(t.h)}">` +
                  `<i class="ws-dot"></i></span><input type="text" value="${esc(t.n)}" data-a="rename" aria-label="Tag name">` +
                  `<div class="ws-sw">` +
                  WS_HUES.map(
                    (h) =>
                      `<button type="button" class="ws-swb ws-tone${t.h === h ? ' on' : ''}" style="${wsTone(h)}" data-a="hue" data-h="` +
                      `${h}" aria-label="Colour"></button>`,
                  ).join('') +
                  `</div>` +
                  `<button type="button" class="wsbtn gh sq dg" data-a="del" aria-label="Delete tag">` +
                  `${wsIc('trash', 15)}</button></div>`,
              )
              .join('')
          : '<p class="ws-none">No tags yet.</p>') +
        `<button type="button" class="wsbtn" data-a="new" style="margin-top:10px">` +
        `${wsIc('plus', 15)}New tag</button></div>`;
    };
    c.addEventListener('change', (e) => {
      const r = e.target.closest('[data-id]');
      if (!r || e.target.dataset.a !== 'rename') return;
      const v = e.target.value.trim();
      WSD.setCfg({
        tags: WSD.cfg().tags.map((t) => (t.id === r.dataset.id ? { ...t, n: v || t.n } : t)),
      });
      draw();
    });
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const r = b.closest('[data-id]'),
        a = b.dataset.a;
      if (a === 'close') return done(null);
      if (a === 'hue') {
        WSD.setCfg({
          tags: WSD.cfg().tags.map((t) => (t.id === r.dataset.id ? { ...t, h: +b.dataset.h } : t)),
        });
        draw();
      } else if (a === 'del') {
        if (
          !(await askConfirm('Delete this tag?', 'It is removed from every task that uses it.', {
            ok: 'Delete',
            danger: true,
          }))
        )
          return;
        const tid = r.dataset.id;
        WSD.batch(() => {
          WSD.setCfg({ tags: WSD.cfg().tags.filter((t) => t.id !== tid) });
          WSD.items().forEach((i) => {
            if ((i.tags || []).includes(tid))
              WSD.setItem(i.id, { tags: i.tags.filter((x) => x !== tid) });
          });
        });
        draw();
      } else if (a === 'new') {
        await wsNewTag();
        draw();
      }
    });
    draw();
  }, 'ws-itemdlg ws-narrow');
}
