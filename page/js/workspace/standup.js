/*
 * The stand-up: a slideshow that goes through the day's tasks, milestones and
 * events, for a team's daily meeting.
 */

const WSU = (function () {
  let o = null,
    list = [],
    at = 0,
    t0 = 0,
    tS = 0,
    tickT = 0,
    redrawT = 0,
    unsub = null,
    prevFocus = null,
    shown = '',
    sx = null;
  const msOf = (d) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).getTime();
  const prevWorkday = (t) => {
    let d = WD.add(t, -1);
    while (WD.dow(d) >= 5) d = WD.add(d, -1);
    return d;
  };
  const nextWorkday = (t) => {
    let d = WD.add(t, 1);
    while (WD.dow(d) >= 5) d = WD.add(d, 1);
    return d;
  };
  const mmss = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ':' + WD.p2(s % 60);
  };
  const cut = (s, n) => {
    s = String(s || '(untitled)');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };
  const byDue = (a, b) =>
    (a.due || '9999') < (b.due || '9999')
      ? -1
      : (a.due || '9999') > (b.due || '9999')
        ? 1
        : (b.pri | 0) - (a.pri | 0);
  const space = () => {
    const tm =
      proj && proj.team
        ? typeof dd !== 'undefined' && dd && dd.team && dd.team.code === proj.team
          ? dd.team
          : wsTeamInfo && wsTeamInfo.code === proj.team
            ? wsTeamInfo
            : null
        : null;
    return tm ? tm.name : proj && proj.team ? 'Team workspace' : 'My workspace';
  };

  /* everything the slides need, worked out from the shared store */
  function gather() {
    const t = WD.today(),
      since = prevWorkday(t),
      wk = WD.add(t, 7),
      first = (WSD.cfg().cols[0] || {}).id;
    const items = WSD.items(),
      byId = new Map(items.map((i) => [i.id, i])),
      tasks = WSD.tasks();
    const d = { t, since, sinceMs: msOf(since), wk, tasks };
    d.waits = (it) =>
      (it.deps || []).map((id) => byId.get(id)).filter((x) => x && x.k === 'task' && !x.done);
    d.late = (it) => !it.done && !!it.due && it.due < t;
    /* "working on": started (moved past the first column, some progress, or its dates have begun)
       or already late */
    d.doing = (it) =>
      !it.done &&
      (d.late(it) ||
        (WSD.colOf(it) || {}).id !== first ||
        (it.prog | 0) > 0 ||
        (!!it.start && it.start <= t));
    d.soon = (it) => !it.done && !d.doing(it) && !!it.due && it.due <= wk;
    d.fresh = (it) => !!it.done && +it.done >= d.sinceMs;
    d.open = tasks.filter((i) => !i.done);
    d.overdue = d.open.filter(d.late).sort(byDue);
    d.blocked = d.open.filter((i) => d.waits(i).length).sort(byDue);
    const asDue = (e) => (e.k === 'task' ? { ...e, s: e.item.due, allday: true } : e),
      bySt = (a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0);
    d.today = WSD.occ(t, t)
      .filter((e) => e.k !== 'task' || (!e.done && e.item.due === t))
      .map(asDue)
      .sort(bySt);
    d.week = WSD.occ(WD.add(t, 1), wk)
      .filter((e) => e.k !== 'task' || (!e.done && e.item.due > t && e.item.due <= wk))
      .filter((e) => e.k !== 'ms' || !e.item.done)
      .map(asDue)
      .sort(bySt);
    d.nextMs =
      items
        .filter(
          (i) =>
            i.k === 'ms' &&
            !i.done &&
            WD.validDay(WD.day(i.due || i.start)) &&
            WD.day(i.due || i.start) >= t,
        )
        .sort((a, b) => (WD.day(a.due || a.start) < WD.day(b.due || b.start) ? -1 : 1))[0] || null;
    return d;
  }

  /* one task as a row: coloured dot (or a tick), title, and what matters about it right now */
  function task(it, d, who) {
    const h = (WSD.colOf(it) || {}).h,
      ch = [];
    if (it.done) {
      const r = wsRel(WD.fromDate(new Date(+it.done)));
      ch.push(`<span class="su-c ok">${esc(r === 'Today' ? 'Today' : r)}</span>`);
    } else {
      if (d.late(it)) {
        const n = WD.diff(it.due, d.t);
        ch.push(`<span class="su-c bad">${n === 1 ? '1 day late' : n + ' days late'}</span>`);
      } else if (it.due) {
        const r = wsRel(it.due);
        ch.push(
          `<span class="su-c${it.due === d.t ? ' now' : ''}">Due ` +
            esc(r === 'Today' || r === 'Tomorrow' ? r.toLowerCase() : r) +
            `</span>`,
        );
      }
      const w = d.waits(it);
      if (w.length)
        ch.push(
          `<span class="su-c warn" title="` +
            esc('Waiting on ' + w.map((x) => x.title || '(untitled)').join(', ')) +
            `">Waiting on ${esc(cut(w[0].title, 28))}` +
            (w.length > 1 ? ' +' + (w.length - 1) : '') +
            `</span>`,
        );
      if ((it.prog | 0) > 0 && (it.prog | 0) < 100)
        ch.push(`<span class="su-c">${it.prog | 0}%</span>`);
      else if (it.cl && it.cl.length)
        ch.push(`<span class="su-c">${it.cl.filter((x) => x.d).length}/${it.cl.length}</span>`);
    }
    const av =
      who && (it.who || []).length
        ? `<span class="su-av">${it.who
            .slice(0, 3)
            .map((e) => wsAvatar(e, 22))
            .join('')}</span>`
        : '';
    const mark = it.done
      ? `<span class="su-ck">${wsIc('check', 13)}</span>`
      : `<i class="ws-dot ws-tone" style="${wsTone(h == null ? -1 : h)}"></i>`;
    return (
      `<button type="button" class="su-t${it.done ? ' dn' : ''}" data-id="${esc(it.id)}" title="Open">` +
      `${mark}<span class="su-tt">${esc(it.title || '(untitled)')}</span>` +
      `${ch.join('')}${av}</button>`
    );
  }
  /* an event, milestone or deadline from the calendar */
  function occ(e, withDay) {
    const it = e.item,
      h = e.k === 'ev' ? (it.h == null ? 212 : it.h) : e.k === 'ms' ? 275 : (WSD.colOf(it) || {}).h;
    const tm = e.allday
      ? ''
      : WD.time(e.s) +
        (WD.time(e.e) && WD.day(e.e) === WD.day(e.s) && WD.time(e.e) !== WD.time(e.s)
          ? '–' + WD.time(e.e)
          : '');
    const when = withDay ? wsRel(e.s) + (tm ? ' ' + WD.time(e.s) : '') : tm || '';
    const kind =
      e.k === 'ms' ? 'Milestone' : e.k === 'task' ? 'Deadline' : WSL.EVK[it.ek] || 'Event';
    const mark =
      e.k === 'ms'
        ? `<span class="su-ms ws-tone" style="${wsTone(h)}">${wsIc('ms', 13)}</span>`
        : `<i class="ws-dot ws-tone" style="${wsTone(h == null ? -1 : h)}"></i>`;
    return (
      `<button type="button" class="su-t" data-id="${esc(e.id)}" title="Open">` +
      `${mark}` +
      (when ? `<span class="su-when">${esc(when)}</span>` : '') +
      `<span class="su-tt">${esc(e.title || '(untitled)')}` +
      (it.loc ? ` <small>${esc(it.loc)}</small>` : '') +
      `</span><span class="su-c">${esc(kind)}</span></button>`
    );
  }
  function box(title, ic, rows, none, max) {
    max = max || 7;
    const more = rows.length - max;
    return (
      `<section class="su-col"><h3>${wsIc(ic, 15)}<span>${esc(title)}</span>` +
      (rows.length ? `<span class="su-n">${rows.length}</span>` : '') +
      `</h3>` +
      (rows.length
        ? rows.slice(0, max).join('') + (more > 0 ? `<p class="su-more">and ${more} more</p>` : '')
        : `<p class="su-none">${esc(none)}</p>`) +
      `</section>`
    );
  }
  const head = (k, h, sub, extra) =>
    `<div class="su-k">${k}</div><div class="su-hrow"><h1 class="su-h">${h}` +
    `</h1>${extra || ''}</div>` +
    (sub ? `<p class="su-sub">${sub}</p>` : '');
  const stat = (n, l, cls) =>
    `<div class="su-stat${cls ? ' ' + cls : ''}"><b>${n}</b><span>${esc(l)}</span></div>`;

  function build() {
    const d = gather(),
      S = [],
      sp = space(),
      day = wsFmtD(d.t, { weekday: 'long', day: 'numeric', month: 'long' });
    const sinceL = WD.diff(d.since, d.t) === 1 ? 'yesterday' : wsFmtD(d.since, { weekday: 'long' });
    const kick = (t) =>
      `${wsIc('play', 13)}<span>Stand-up</span><span class="su-dim">· ${esc(t)}</span>`;

    /* 1. cover */
    const ms = d.nextMs,
      msD = ms ? WD.diff(d.t, WD.day(ms.due || ms.start)) : 0;
    const msTxt = ms
      ? `<span class="su-ms ws-tone" style="${wsTone(275)}">${wsIc('ms', 13)}` +
        `</span> ${esc(ms.title || 'Milestone')} ` +
        (msD === 0 ? 'is today' : msD === 1 ? 'is tomorrow' : 'in ' + msD + ' days')
      : 'A quick round: what got done, what is next, and what is in the way.';
    const nEv = d.today.filter((e) => e.k === 'ev').length;
    S.push({
      key: 'cover',
      label: 'Overview',
      html:
        `<div class="su-s su-cover">${head(kick(sp), esc(day), msTxt)}<div class="su-stats">` +
        stat(d.tasks.filter(d.fresh).length, 'done since ' + sinceL) +
        stat(d.open.filter(d.doing).length, 'in progress') +
        stat(d.open.filter((i) => i.due === d.t).length, 'due today') +
        stat(d.overdue.length, 'overdue', d.overdue.length ? 'bad' : '') +
        stat(nEv, nEv === 1 ? 'event today' : 'events today') +
        `</div></div>`,
    });

    /* 2. the calendar: today and the week ahead */
    S.push({
      key: 'today',
      label: 'Today',
      html:
        `<div class="su-s">${head(kick(day), 'Today and this week')}<div class="su-cols">` +
        box(
          'Today',
          'clock',
          d.today.map((e) => occ(e, false)),
          'Nothing on the calendar today.',
          9,
        ) +
        box(
          'Next 7 days',
          'calendar',
          d.week.map((e) => occ(e, true)),
          'No deadlines, milestones or events this week.',
          9,
        ) +
        `</div></div>`,
    });

    /* 3. what is stuck */
    if (d.overdue.length || d.blocked.length)
      S.push({
        key: 'stuck',
        label: 'Needs attention',
        html:
          `<div class="su-s">` +
          head(kick(day), 'Needs attention', 'Late tasks, and tasks that wait on another task.') +
          `<div class="su-cols">` +
          box(
            'Overdue',
            'flag',
            d.overdue.map((i) => task(i, d, true)),
            'Nothing is late.',
          ) +
          box(
            'Waiting on something',
            'dep',
            d.blocked.map((i) => task(i, d, true)),
            'Nothing is waiting.',
          ) +
          `</div></div>`,
      });

    /* 4. one slide per person: done, doing, next */
    for (const p of wsPeopleList()) {
      const mine = d.tasks.filter((i) => (i.who || []).includes(p.email));
      const done = mine.filter(d.fresh).sort((a, b) => b.done - a.done),
        now = mine.filter(d.doing).sort(byDue),
        next = mine.filter(d.soon).sort(byDue);
      const isMe = me && p.email === me.email,
        nm = esc(p.name || p.email);
      const who = `<span class="su-who">${wsAvatar(p.email, 52)}</span>`;
      const body =
        done.length || now.length || next.length
          ? `<div class="su-cols">` +
            box(
              'Done since ' + sinceL,
              'check',
              done.map((i) => task(i, d)),
              'Nothing marked done.',
            ) +
            box(
              'Working on',
              'task',
              now.map((i) => task(i, d)),
              'Nothing in progress.',
            ) +
            box(
              'Coming up',
              'calendar',
              next.map((i) => task(i, d)),
              'No deadlines this week.',
            ) +
            `</div>`
          : `<div class="su-empty"><b>Nothing on the board for ${isMe ? 'you' : nm}` +
            ` this week.</b><p>Add what ${isMe ? 'you are' : 'they are'}` +
            ` working on as a task, and it shows up here next time.</p></div>`;
      S.push({
        key: 'p:' + p.email,
        label: p.name || p.email,
        person: 1,
        html:
          `<div class="su-s">` +
          head(
            kick(day),
            who + `<span>${nm}${isMe ? ' <span class="su-dim">(you)</span>' : ''}</span>`,
            '',
            `<span class="su-spk" title="Time on this slide">${wsIc('clock', 14)}` +
              `<span data-spk>0:00</span></span>`,
          ) +
          `${body}</div>`,
      });
    }

    /* 5. nobody has these yet */
    const free = d.open
      .filter((i) => !(i.who || []).length && (d.doing(i) || d.soon(i)))
      .sort(byDue);
    if (free.length)
      S.push({
        key: 'free',
        label: 'Nobody yet',
        html:
          `<div class="su-s">` +
          head(
            kick(day),
            'Nobody has these yet',
            'In progress or due this week, but not given to anyone. Who takes them?',
          ) +
          `<div class="su-cols su-one">` +
          box(
            'Not assigned',
            'user',
            free.map((i) => task(i, d)),
            '',
            14,
          ) +
          `</div></div>`,
      });

    /* 6. the end */
    S.push({
      key: 'end',
      label: 'Done',
      html:
        `<div class="su-s su-cover">` +
        head(
          kick(sp),
          'That is the stand-up',
          'Took <span data-total>0:00</span>. Next one: ' +
            esc(wsFmtD(nextWorkday(d.t), { weekday: 'long' })) +
            '.',
        ) +
        `<div class="su-endb">` +
        `<button type="button" class="su-btn pri" data-a="x">${wsIc('check', 16)}` +
        `Finish</button><button type="button" class="su-btn" data-a="again">` +
        `${wsIc('repeat', 16)}Start over</button></div></div>`,
    });
    return S;
  }

  function tick() {
    if (!o) return;
    const n = Date.now();
    o.querySelectorAll('[data-total]').forEach((e) => (e.textContent = mmss(n - t0)));
    o.querySelectorAll('[data-spk]').forEach((e) => {
      e.textContent = mmss(n - tS);
      const s = e.closest('.su-spk');
      if (s) s.classList.toggle('long', n - tS > 120000);
    });
  }
  function paint(quiet) {
    if (!o) return;
    const s = list[at];
    if (!s) return;
    const main = o.querySelector('.su-main');
    if (!quiet || s.html !== shown) {
      const f = document.activeElement,
        fid = quiet && f && main.contains(f) && f.dataset ? f.dataset.id : null;
      main.classList.toggle('quiet', !!quiet);
      main.innerHTML = s.html;
      shown = s.html;
      if (!quiet) main.scrollTop = 0;
      if (typeof fillAvatars === 'function') fillAvatars(main);
      if (fid) {
        const n = main.querySelector('[data-id="' + CSS.escape(fid) + '"]');
        if (n) n.focus({ preventScroll: true });
      }
    }
    o.querySelector('.su-dots').innerHTML = list
      .map(
        (x, i) =>
          `<button type="button" class="su-dot${i === at ? ' on' : ''}" data-go="${i}" title="${esc(x.label)}` +
          `" aria-label="Slide ${i + 1}: ${esc(x.label)}"` +
          `${i === at ? ' aria-current="step"' : ''}></button>`,
      )
      .join('');
    o.querySelector('.su-pg').style.width = (100 * (at + 1)) / list.length + '%';
    o.querySelector('.su-pos').textContent = at + 1 + ' / ' + list.length;
    o.querySelector('[data-a=prev]').disabled = at === 0;
    o.querySelector('[data-a=next]').disabled = at === list.length - 1;
    tick();
  }
  function go(i, force) {
    i = Math.max(0, Math.min(list.length - 1, i));
    if (i === at && !force) return;
    at = i;
    tS = Date.now();
    paint();
  }
  function redraw() {
    if (!o) return;
    if (!WS.on || !proj || !WSD.ready()) {
      close();
      return;
    }
    const k = list[at] && list[at].key;
    list = build();
    const i = list.findIndex((s) => s.key === k);
    if (i >= 0) at = i;
    else {
      at = Math.min(at, list.length - 1);
      tS = Date.now();
    }
    paint(true);
  }
  function fs() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    const r = document.documentElement;
    if (r.requestFullscreen)
      r.requestFullscreen().catch(() => toast('Full screen is not available here'));
    else toast('Full screen is not available here');
  }
  const fsc = () => {
    const b = o && o.querySelector('[data-a=fs]');
    if (b) b.classList.toggle('on', !!document.fullscreenElement);
  };
  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !o || !o.contains(b)) return;
    if (b.dataset.go != null) go(+b.dataset.go);
    else if (b.dataset.id) WS.openItem(b.dataset.id);
    else {
      const a = b.dataset.a;
      if (a === 'next') go(at + 1);
      else if (a === 'prev') go(at - 1);
      else if (a === 'x') close();
      else if (a === 'fs') fs();
      else if (a === 'again') {
        t0 = Date.now();
        go(0, true);
      }
    }
  }
  /* keys go to the slides, not to the workspace behind them; a task opened from a slide (or its
     menus) handles its own keys */
  function kd(e) {
    if (!o || e.isComposing) return;
    if (document.querySelector('.modal,.ws-pop,.ws-pal')) return;
    const k = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.stopPropagation();
      return;
    }
    if (k === 'Tab') {
      const f = [...o.querySelectorAll('button:not([disabled])')],
        i = f.indexOf(document.activeElement);
      if (f.length && (e.shiftKey ? i <= 0 : i < 0 || i === f.length - 1)) {
        e.preventDefault();
        f[e.shiftKey ? f.length - 1 : 0].focus();
      }
      e.stopPropagation();
      return;
    }
    let hit = true;
    if (k === 'Escape') close();
    else if (k === ' ' && e.shiftKey) go(at - 1);
    else if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') go(at + 1);
    else if (k === 'ArrowLeft' || k === 'PageUp') go(at - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(list.length - 1);
    else if (k === 'f' || k === 'F') fs();
    else hit = false;
    e.stopPropagation();
    if (hit) e.preventDefault();
  }
  function open() {
    if (!WS.on || !proj || !WSD.ready()) return;
    if (o) {
      o.focus();
      return;
    }
    if (!WS.synced) {
      toast('One moment: the workspace is still loading');
      return;
    }
    prevFocus = document.activeElement;
    o = document.createElement('div');
    o.className = 'su';
    o.tabIndex = -1;
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-label', 'Stand-up');
    o.innerHTML =
      `<div class="su-pg"></div><div class="su-main"></div><div class="su-bar">` +
      `<span class="su-time" title="Time so far">${wsIc('clock', 14)}` +
      `<span data-total>0:00</span></span>` +
      `<div class="su-dots"></div><span class="su-pos" aria-live="polite"></span>` +
      `<button type="button" class="su-btn ic" data-a="prev" title="Previous (←)" aria-label="Previous">` +
      `${wsIc('left', 18)}</button>` +
      `<button type="button" class="su-btn pri" data-a="next" title="Next (→ or Space)">` +
      `<span class="lbl">Next</span>${wsIc('right', 16)}</button>` +
      `<button type="button" class="su-btn ic" data-a="fs" title="Full screen (F)" aria-label="Full screen">` +
      `${wsIc('fit', 17)}</button>` +
      `<button type="button" class="su-btn ic" data-a="x" title="Close (Esc)" aria-label="Close">` +
      `${wsIc('x', 17)}</button></div>`;
    document.body.appendChild(o);
    document.body.classList.add('su-on');
    o.addEventListener('click', onClick);
    o.addEventListener('pointerdown', (e) => {
      sx = e.pointerType === 'touch' && !e.target.closest('.su-bar') ? e.clientX : null;
    });
    o.addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 70) go(at + (dx < 0 ? 1 : -1));
    });
    window.addEventListener('keydown', kd, true);
    document.addEventListener('fullscreenchange', fsc);
    unsub = WSD.on(() => {
      clearTimeout(redrawT);
      redrawT = setTimeout(redraw, 200);
    });
    t0 = tS = Date.now();
    list = build();
    at = 0;
    shown = '';
    paint();
    tickT = setInterval(tick, 1000);
    o.focus();
  }
  function close() {
    if (!o) return;
    clearInterval(tickT);
    clearTimeout(redrawT);
    if (unsub) {
      unsub();
      unsub = null;
    }
    window.removeEventListener('keydown', kd, true);
    document.removeEventListener('fullscreenchange', fsc);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    o.remove();
    o = null;
    list = [];
    shown = '';
    document.body.classList.remove('su-on');
    try {
      if (prevFocus && prevFocus.isConnected && prevFocus.focus) prevFocus.focus();
    } catch {}
  }
  return { open, close, isOpen: () => !!o };
})();
