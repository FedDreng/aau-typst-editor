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
/* the quick choices for a date; gives the new date, null for none, or undefined for no change */
async function wsPickDue(btn, now) {
  const t = WD.today(),
    dow = WD.dow(t);
  const day = (n, name) => {
    const v = WD.add(t, n);
    return { v, t: name, sub: n > 1 ? wsFmtD(v) : '', ic: 'clock', on: now === v };
  };
  const v = await wsMenu(
    btn,
    [
      day(0, 'Today'),
      day(1, 'Tomorrow'),
      ...(dow < 3 ? [day(4 - dow, 'Friday')] : []),
      day(7 - dow, 'Next week'),
      { v: 'pick', t: 'Pick a date…', ic: 'event' },
      ...(now ? [{ sep: 1 }, { v: 'none', t: 'No date', ic: 'x' }] : []),
    ],
    { w: 190 },
  );
  if (v === 'none') return null;
  return v === 'pick' ? (await wsAskDay(now || t)) || undefined : v;
}
const wsAskDay = (v) =>
  wsDlg((c, done) => {
    c.innerHTML =
      `<b>Pick a date</b><input type="date" aria-label="Date" value="${esc(v)}">` +
      `<div class="row"><button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">Save</button></div>`;
    const i = c.querySelector('input'),
      ok = () => done(/^\d{4}-\d\d-\d\d$/.test(i.value) ? i.value : null);
    c.querySelector('[data-r=ok]').onclick = ok;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    i.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
    i.focus();
  });
/* who has it: who() gives the people now, save(list) keeps the new list */
const wsPickWho = (btn, who, save) =>
  wsMenu(
    btn,
    () =>
      wsPeopleList().map((p) => ({
        v: p.email,
        t: p.name + (me && p.email === me.email ? ' (you)' : ''),
        lead: wsAvatar(p.email, 20),
        on: who().includes(p.email),
      })),
    {
      w: 210,
      multi: true,
      onPick: (m) => {
        const w = who();
        save(w.includes(m) ? w.filter((x) => x !== m) : [...w, m]);
      },
    },
  );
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
/* The new start and end of an event after one of its fields changed: `f` is sd or st (the day or
   time it starts), or ed or et (when it ends). Moving the start moves the end along, so it takes as
   long as before. An event never ends before it starts. */
function wsEventTimes(it, f, value) {
  const allday = it.allday || (it.start || '').length <= 10,
    mins = (time) => WD.mins('2000-01-01T' + time);
  let day1 = WD.day(it.start || WD.today()),
    day2 = WD.day(it.end || it.start || day1),
    time1 = WD.time(it.start) || '09:00',
    time2 = WD.time(it.end || it.start) || '10:00';
  if (f === 'sd') {
    const days = Math.max(0, WD.diff(day1, day2));
    day1 = value || day1;
    day2 = WD.add(day1, days);
  } else if (f === 'st') {
    const long = mins(time2) - mins(time1) + WD.diff(day1, day2) * 1440;
    time1 = value || time1;
    if (long > 0) {
      const end = mins(time1) + long;
      day2 = WD.add(day1, Math.floor(end / 1440));
      time2 = wsFmtT(end % 1440);
    }
  } else if (f === 'ed') day2 = value || day2;
  else time2 = value || time2;
  if (WD.diff(day1, day2) < 0) day2 = day1;
  if (allday) return { start: day1, end: day2 };
  if (day1 === day2 && mins(time2) <= mins(time1))
    time2 = wsFmtT(Math.min(1439, mins(time1) + 60));
  return { start: day1 + 'T' + time1, end: day2 + 'T' + time2 };
}

/* The dialog. `id`: the item to open; without one it makes a new item, and `o` says what kind (and
   what it starts with). `o.day`: for a meeting that repeats, which day. */
function wsItemDialog(id, o) {
  o = o || {};
  if (id && !WSD.item(id)) return;
  const editing = !!id,
    draft = editing ? null : wsDraft(o),
    can = WS.canEdit(),
    cur = () => (editing ? WSD.item(id) || { k: 'task' } : draft);
  return wsDlg((c, done) => {
    let unsub = null,
      closed = false,
      // a meeting that repeats: the day it is about
      day = editing && WSMT.isMeeting(cur()) ? o.day || WSMT.near(cur()) : null;
    const rt = WSRT.bind(c, {
      can,
      fit: (t) => fit(t),
      get: (key) => textOf(key),
      put(key, text) {
        if (editing) WSD.typeItem(id, key, text);
        else draft[key] = text;
      },
      drawn: () => tasksIn(),
    });
    // each point of the agenda, or of what was said, can become a task
    const tasksIn = () => {
      if (!editing || !can || !meeting(cur())) return;
      c.querySelectorAll('.ws-rtv').forEach((v) => {
        if (!v.querySelector('.mt-task')) WSMT.taskButtons(v, id);
      });
    };
    // the day to show, once it is a meeting that repeats
    const findDay = () => {
      if (editing && !day && meeting(cur())) day = WSMT.near(cur());
      draw();
    };
    // The window shows what the task has. A part that is empty is a small "+" button until you
    // open it, and a part that has been shown stays for as long as the window is open.
    const open = new Set();
    const has = (part, full) => {
      if (full) open.add(part);
      return open.has(part);
    };
    const plus = (a, name, part) =>
      `<button type="button" class="ws-add" data-a="${a}"${part ? ` data-part="${part}"` : ''}>` +
      `${wsIc('plus', 13)}${name}</button>`;
    const adds = (l) =>
      can && l.some(Boolean) ? `<div class="ws-adds">${l.filter(Boolean).join('')}</div>` : '';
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

    /* ---- what it looks like (the parts are in item-dialog-view.js) ---- */
    const fieldsOf = (it) => {
      if (it.k === 'task') return wsTaskFields(it, { has, plus, adds });
      return it.k === 'ms' ? wsMilestoneFields(it) : wsEventFields(it);
    };
    /* a text with lists and so on (rich-text.js), and for a meeting the agenda and what was said */
    const meeting = (it) => it.k === 'ev' && WSMT.isMeeting(it);
    const textOf = (key) => {
      const it = cur();
      return (key.startsWith('ag:') ? WSMT.agenda(it, day) : it[key]) || '';
    };
    const part = (name, key, hint, extra = '') =>
      `<div class="ws-sec2"><label>${name}</label>` +
      WSRT.html({ key, name, hint, can, text: textOf(key), typing: rt.typing() }) +
      `${extra}</div>`;
    const dayRow = (it) => {
      const go = (n, name) =>
        `<button type="button" class="wsbtn gh sq" data-a="mday" data-n="${n}" ` +
        `aria-label="${name}"${WSMT.step(it, day, n) ? '' : ' disabled'}>` +
        `${wsIc(n < 0 ? 'left' : 'right', 16)}</button>`;
      return (
        `<div class="ws-mday">${go(-1, 'The time before')}<b>${esc(WSMT.dayName(day))}</b>` +
        `${go(1, 'The next time')}</div>`
      );
    };
    const notesOf = (it) => {
      const K = WSMT.keys(day),
        own = day && it[K.ag] != null && it[K.ag] !== (it.desc || '');
      let about = '';
      if (can && own)
        about =
          `<p class="ws-hint">Only for this day. ` +
          `<button type="button" class="ws-lnk" data-a="agall">Use it every time</button></p>`;
      else if (can && WSMT.repeats(it))
        about =
          `<p class="ws-hint">The same every time` +
          `${day ? ', until you change it here for this day' : ''}.</p>`;
      return (
        (day ? dayRow(it) : '') +
        part(
          'Agenda',
          K.ag,
          'What do you want to talk about? For example:\n- questions\n- the next deadline',
          about,
        ) +
        (editing
          ? part(
              'What was said',
              K.log,
              'Write down what was said, and what to do next. Everybody can type here at once.',
              `<p class="ws-hint"><button type="button" class="ws-lnk" data-a="mlog">` +
                `All meetings</button></p>`,
            )
          : '')
      );
    };
    const mainOf = (it) => {
      const k = it.k,
        ask = {
          task: 'What needs to be done?',
          ms: 'Name of the milestone',
          ev: 'Name of the event',
        };
      let h =
        `<textarea class="ws-ttl" data-f="title" rows="1" placeholder="${ask[k]}" ` +
        `aria-label="Title" data-autofocus>${esc(it.title || '')}</textarea>`;
      const meet = meeting(it),
        desc = meet || has('desc', it.desc);
      if (meet) h += notesOf(it);
      else if (desc)
        h += part('Description', 'desc', 'Add details. You can use **bold**, - lists and links.');

      const list = k === 'task' && has('cl', (it.cl || []).length);
      if (list) h += wsChecklistHtml(it);

      const atts = has('att', (it.att || []).length);
      if (atts) h += wsAttachmentsHtml(it);

      const deps = (it.deps || []).map((d) => WSD.item(d)).filter(Boolean),
        blocks = editing ? WSD.items().filter((x) => (x.deps || []).includes(id)) : [],
        links = k !== 'ev' && has('deps', deps.length || blocks.length);
      if (links) h += wsLinksHtml(deps, blocks);

      h += adds([
        !desc && plus('part', 'Description', 'desc'),
        k === 'task' && !list && plus('part', 'Checklist', 'cl'),
        !atts && plus('att', 'Attachment'),
        k !== 'ev' && !links && plus('dep', 'Depends on'),
      ]);
      return h;
    };
    const headOf = (it) =>
      `<div class="ws-dh"><span class="ws-kind">` +
      wsIc({ task: 'task', ms: 'ms' }[it.k] || 'event', 16) +
      `${wsKindName(it.k)}${editing ? '' : '<em>New</em>'}</span>` +
      `<span class="sp"></span>` +
      (editing && it.k === 'task'
        ? `<button type="button" class="wsbtn${it.done ? ' pri' : ''}" data-a="done">` +
          `${wsIc('check', 15)}${it.done ? 'Completed' : 'Mark complete'}</button>`
        : '') +
      `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
      `${wsIc('x')}</button></div>`;
    // the buttons at the bottom, for a new item and for one that exists
    const newFoot = (it) =>
      `<span class="sp"></span>` +
      `<button type="button" class="wsbtn" data-a="close">Cancel</button>` +
      `<button type="button" class="wsbtn pri" data-a="create">Create ` +
      `${esc(wsKindName(it.k).toLowerCase())}</button>`;
    const editFoot = (it) => {
      const by = it.by && WSP.get(it.by) ? WSP.get(it.by).name : (it.by || '').split('@')[0],
        placed = WCV.cardsOf('item', it.id).length;
      return (
        (can
          ? `<button type="button" class="wsbtn dg" data-a="delete">` +
            `${wsIc('trash', 15)}Delete</button>` +
            `<button type="button" class="wsbtn gh" data-a="dup">${wsIc('copy', 15)}` +
            `Duplicate</button>`
          : '') +
        (WS.visible().includes('canvas') && (can || placed)
          ? `<button type="button" class="wsbtn gh" data-a="oncanvas" title="` +
            `${placed ? 'Show where it is on the canvas' : 'Put it on the canvas'}">` +
            `${wsIc('canvas', 15)}${placed ? 'On canvas' : 'Add to canvas'}</button>`
          : '') +
        `<span class="sp"></span><small class="ws-by">` +
        (by ? 'Created by ' + esc(by) + ' · ' : '') +
        (it.at ? esc(new Date(it.at).toLocaleDateString()) : '') +
        `</small><button type="button" class="wsbtn pri" data-a="close">Done</button>`
      );
    };
    // Draws the whole window again. What you were in the middle of stays: the field with the
    // cursor, where the cursor is in it, and how far you had scrolled.
    function draw() {
      const it = cur(),
        now = c.contains(document.activeElement) ? document.activeElement : null,
        name = now && ['rt', 'f', 'a'].find((x) => now.dataset[x]),
        cursor = now && now.selectionStart,
        scrolled = (c.querySelector('.ws-dm') || { scrollTop: 0 }).scrollTop,
        same = name && `[data-${name}="${now.dataset[name]}"]`;
      c.innerHTML =
        headOf(it) +
        `<div class="ws-db"><div class="ws-dm">${mainOf(it)}</div>` +
        `<div class="ws-dp">${fieldsOf(it)}</div></div>` +
        `<div class="ws-df">${editing ? editFoot(it) : newFoot(it)}</div>`;
      if (!can)
        c.querySelectorAll('input,textarea,button[data-a]').forEach((x) => {
          if (!/close|mday|mlog/.test(x.dataset.a || '')) x.disabled = true;
        });
      c.querySelectorAll('textarea.ws-ttl,textarea.ws-desc').forEach(fit);
      tasksIn();
      const field = same && c.querySelector(same);
      if (field) {
        field.focus({ preventScroll: true });
        if (cursor != null)
          try {
            field.setSelectionRange(cursor, cursor);
          } catch {}
      }
      c.querySelector('.ws-dm').scrollTop = scrolled;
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
    /* ---- what you do ---- */
    // text and date fields write when you leave them
    c.addEventListener('input', (e) => {
      if (e.target.matches('textarea.ws-ttl,textarea.ws-desc')) fit(e.target);
      if (e.target.dataset.f === 'prog') {
        const s = e.target.parentElement.querySelector('.ws-pn');
        if (s) s.textContent = e.target.value + '%';
      }
    });
    // one line of the checklist
    const clChange = (t, change) => {
      const { cid } = t.closest('[data-cid]').dataset;
      set({ cl: (cur().cl || []).map((x) => (x.id === cid ? { ...x, ...change } : x)) });
    };
    const times = (t, it) => set(wsEventTimes(it, t.dataset.f, t.value));
    // What to do when a field changes, by its data-f (or data-a): `t` is the field, `it` the item.
    const onChange = {
      cltext: (t) => clChange(t, t.value.trim() ? { t: t.value.trim() } : {}),
      cltoggle: (t) => clChange(t, { d: t.checked ? 1 : 0 }),
      title(t, it) {
        const v = t.value.trim();
        if (v || !editing) set({ title: v }, true);
        else t.value = it.title || ''; // it always has a name
      },
      loc: (t) => set({ loc: t.value.trim() }, true),
      prog: (t) => set({ prog: +t.value }),
      // the start and the due date push each other along, so they stay in order
      start(t, it) {
        const v = t.value || null;
        set(v && it.due && v > it.due ? { start: v, due: v } : { start: v });
      },
      due(t, it) {
        const v = t.value || null,
          push = it.k === 'task' && v && it.start && v < it.start;
        set(push ? { due: v, start: v } : { due: v });
      },
      msdone: (t) => set({ done: t.checked ? Date.now() : null }),
      allday(t, it) {
        const s = it.start || WD.today(),
          e = it.end || s;
        if (t.checked) set({ allday: true, start: WD.day(s), end: WD.day(e) });
        else
          set({
            allday: null,
            start: WD.day(s) + 'T' + (WD.time(s) || '09:00'),
            end: WD.day(e) + 'T' + (WD.time(e) || '10:00'),
          });
      },
      // the day and time an event starts, and ends
      sd: times,
      st: times,
      ed: times,
      et: times,
      until: (t) => rrSet({ u: t.value || null }),
    };
    c.addEventListener('change', (e) => {
      const t = e.target,
        run = onChange[t.dataset.a] || onChange[t.dataset.f];
      if (can && run) run(t, cur());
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
      const tt = c.querySelector('[data-f="title"]');
      if (tt) draft.title = tt.value;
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
    // What the buttons do, by their data-a: `b` is the button, `it` the item. First the ones that
    // open a menu.
    const onClick = {
      async col(btn, it) {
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
      },
      async pri(btn, it) {
        const v = await wsMenu(
          btn,
          WS_PRI.map(([n, l]) => ({ v: n, t: l, on: (it.pri | 0) === +n, ic: 'flag' })),
          { w: 190 },
        );
        if (v !== undefined) set({ pri: +v || null });
      },
      // the kind of event
      async ek(btn, it) {
        const v = await wsMenu(
          btn,
          WS_EVK.map((x) => ({ v: x[0], t: x[1], dot: x[2], on: (it.ek || 'other') === x[0] })),
          { w: 190 },
        );
        if (v) {
          set({ ek: v }, true);
          findDay();
        }
      },
      async rep(btn, it) {
        const v = await wsMenu(
          btn,
          WS_REP.map((x) => ({ v: x[0] || '-', t: x[1], on: ((it.rr && it.rr.f) || '') === x[0] })),
          { w: 210 },
        );
        if (v !== undefined) {
          const f = v === '-' ? '' : v;
          if (editing) WSD.setItem(id, WSMT.repeat(it, !!f));
          if (!f) {
            day = null;
            set({ rr: null });
          } else {
            const p = { f };
            if ((f === 'w' || f === '2w') && !(it.rr && it.rr.d))
              p.d = [WD.dow(WD.day(it.start || WD.today()))];
            rrSet(p);
            findDay();
          }
        }
      },
      who(btn) {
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
      },
      tags(btn) {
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
      },
      att(btn) {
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
      },
      async dep(btn, it) {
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
      },

      close() {
        close(null);
      },
      create,
      async delete(b, it) {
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
      },
      dup(b, it) {
        const cp = WSMT.blank({ ...it });
        delete cp.id;
        delete cp.done;
        delete cp.ord;
        cp.title = (it.title || '') + ' (copy)';
        const nid = WSD.addItem(cp);
        close(null);
        if (nid) setTimeout(() => wsItemDialog(nid), 30);
      },
      oncanvas(b, it) {
        close(null);
        setTimeout(() => WCV.addItem(it.id), 30);
      },
      // to the "done" column and back
      done(b, it) {
        const cols = WSD.cfg().cols,
          dc = cols.find((x) => x.dn);
        if (it.done) {
          const back = cols.find((x) => !x.dn) || cols[0];
          WSD.moveTask(id, back.id, 1e9);
        } else if (dc) WSD.moveTask(id, dc.id, 1e9);
        else WSD.setItem(id, { done: Date.now(), prog: 100 });
        draw();
      },
      // an empty part that was hidden: show it, and start typing in it
      part(b) {
        open.add(b.dataset.part);
        draw();
        const at = { cl: '.ws-cladd', desc: '[data-rt="desc"]' }[b.dataset.part],
          f = c.querySelector(at || `[data-f="${b.dataset.part}"]`);
        if (f) f.focus();
      },
      hue(b) {
        set({ h: +b.dataset.h });
      },
      clear(b) {
        const f = b.dataset.f;
        if (f === 'until') rrSet({ u: null });
        else set({ [f]: null });
      },
      // the days of the week it repeats on (always at least one)
      wd(b, it) {
        const i = +b.dataset.i,
          rr = it.rr || {},
          d = new Set(rr.d && rr.d.length ? rr.d : [WD.dow(WD.day(it.start || WD.today()))]);
        if (d.has(i)) {
          if (d.size > 1) d.delete(i);
        } else d.add(i);
        rrSet({ d: [...d].sort() });
      },
      cldel(b, it) {
        const row = b.closest('[data-cid]');
        set({ cl: (it.cl || []).filter((x) => x.id !== row.dataset.cid) });
      },
      rmatt(b, it) {
        set({ att: (it.att || []).filter((_, i) => i !== +b.dataset.i) });
      },
      rmdep(b, it) {
        set({ deps: (it.deps || []).filter((x) => x !== b.dataset.id) });
      },
      openatt(b, it) {
        const at = (it.att || [])[+b.dataset.i];
        if (!at) return;
        if (at.t === 'link') {
          window.open(at.u, '_blank', 'noopener,noreferrer');
        } else if (at.t === 'proj') {
          close(null);
          openProject(at.c).catch((x) => toast(x.message || 'That project could not be opened'));
        } else if (!wsAttMissing(at)) {
          close(null);
        }
      },
      opendep(b) {
        close(null);
        setTimeout(() => wsItemDialog(b.dataset.id), 30);
      },
      // meetings: another day, the log, the same agenda every time, a point that becomes a task
      mday(b, it) {
        day = WSMT.step(it, day, +b.dataset.n) || day;
        draw();
      },
      mlog() {
        close(null);
        WS.show('calendar');
        WCAL.showLog();
      },
      agall(b, it) {
        set({ desc: WSMT.agenda(it, day), ['ag:' + day]: null });
      },
      totask(b, it) {
        const title = WSMT.itemText(b.closest('li')),
          there = WSMT.taskOf(id, title);
        if (there) {
          close(null);
          setTimeout(() => wsItemDialog(there.id), 30);
          return;
        }
        const on = WSMT.dayName(day || WD.day(it.start));
        WSD.addItem({ k: 'task', title, from: id, desc: `From ${it.title}, ${on}` });
        toast('Added to Tasks');
        draw();
      },
    };
    const LOOKING = ['close', 'mday', 'mlog', 'openatt', 'opendep']; // these change nothing
    c.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b || b.matches('input[type=text],input[type=checkbox]')) return;
      const a = b.dataset.a;
      if (onClick[a] && (can || LOOKING.includes(a))) onClick[a](b, cur());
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
          ) {
            rt.sync();
            return;
          }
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
