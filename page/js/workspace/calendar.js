/*
 * Calendar (WCAL): month, week and day views of tasks, milestones and events
 * (and the list of meetings, which is in meetings.js),
 * and the dialog for the calendar feed that other calendar apps can subscribe
 * to.
 */

Object.assign(WSI, {
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  copy2: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  off: '<path d="M5 5l14 14M10 6.5A7 7 0 0 1 19 12M6.5 10A7 7 0 0 0 12 19"/>',
});
const WCAL = (function () {
  const HOUR = 48,
    SNAP = 15,
    LANE = 21;
  let host = null,
    drag = null,
    suppress = 0,
    rowH = 0,
    keep = null,
    again = false,
    mode = 'month',
    anchor = WD.today();
  try {
    const m = localStorage.getItem('aau:ws:calmode');
    if (m === 'month' || m === 'week' || m === 'day' || m === 'log') mode = m;
  } catch {}
  const D = (s) => String(s).slice(0, 10),
    isT = (s) => String(s).length > 10;
  const lastDay = (e) =>
    !e.allday && D(e.e) !== D(e.s) && WD.mins(e.e) === 0 ? WD.add(D(e.e), -1) : D(e.e);
  const tot = (s) => WD.num(s) * 1440 + (isT(s) ? WD.mins(s) : 0);
  const shift = (s, dd, dm) => {
    if (!isT(s)) return WD.add(s, dd);
    const t = tot(s) + dd * 1440 + dm,
      d = Math.floor(t / 1440);
    return WD.mk(WD.str(d), t - d * 1440);
  };
  const snap = (m) => Math.round(m / SNAP) * SNAP;
  const nowMin = () => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  };
  const small = () => !!(window.matchMedia && matchMedia('(max-width:640px)').matches);
  function span() {
    if (mode === 'log') return { from: WD.today(), to: WD.today() };
    if (mode === 'day') return { from: anchor, to: anchor };
    if (mode === 'week') {
      const s = WD.weekStart(anchor);
      return { from: s, to: WD.add(s, 6) };
    }
    const first = anchor.slice(0, 8) + '01',
      last = WD.add(WD.addMonths(first, 1), -1);
    return { from: WD.weekStart(first), to: WD.add(WD.weekStart(last), 6) };
  }
  const daysOf = (sp) => {
    const a = [];
    for (let d = sp.from; WD.diff(d, sp.to) >= 0 && a.length < 8; d = WD.add(d, 1)) a.push(d);
    return a;
  };
  function title() {
    if (mode === 'log') return 'Meetings';
    if (mode === 'month') return wsFmtD(anchor, { month: 'long', year: 'numeric' });
    if (mode === 'day')
      return wsFmtD(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const s = span(),
      o = { day: 'numeric', month: 'short', year: 'numeric' },
      dt = (x) => new Date(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10));
    try {
      return new Intl.DateTimeFormat(undefined, o).formatRange(dt(s.from), dt(s.to));
    } catch {
      return wsFmtD(s.from, { day: 'numeric', month: 'short' }) + ' \u2013 ' + wsFmtD(s.to, o);
    }
  }
  const entries = (sp) => WSD.occ(sp.from, sp.to).filter((e) => WS.pass(e.item));
  /* ---- rows of bars (the month weeks and the all-day strip) ---- */
  function packRow(list, ws, n, barsOnly) {
    const we = WD.add(ws, n - 1),
      segs = [];
    for (const e of list) {
      const s = D(e.s),
        l = lastDay(e);
      if (l < ws || s > we) continue;
      const a = WD.diff(ws, s),
        b = WD.diff(ws, l),
        bar = !!(e.allday || s !== l);
      if (barsOnly && !e.allday) continue;
      segs.push({ e, c0: Math.max(0, a), c1: Math.min(n - 1, b), cl: a < 0, cr: b > n - 1, bar });
    }
    segs.sort(
      (x, y) =>
        y.bar - x.bar ||
        y.c1 - y.c0 - (x.c1 - x.c0) ||
        x.c0 - y.c0 ||
        (x.e.s < y.e.s ? -1 : x.e.s > y.e.s ? 1 : 0) ||
        (x.e.title || '').localeCompare(y.e.title || ''),
    );
    const busy = [];
    for (const sg of segs) {
      const m = ((1 << (sg.c1 - sg.c0 + 1)) - 1) << sg.c0;
      let l = 0;
      while ((busy[l] || 0) & m) l++;
      busy[l] = (busy[l] || 0) | m;
      sg.l = l;
    }
    return { segs, lanes: busy.length };
  }
  function segHtml(sg) {
    const e = sg.e,
      it = e.item,
      k = e.k,
      done = k !== 'ev' && !!it.done,
      t = !e.allday && !sg.bar ? wsFmtT(WD.mins(e.s)) : '';
    const ico =
      k === 'ms'
        ? '<i class="cm-dia"></i>'
        : k === 'task'
          ? `<i class="cm-tk${done ? ' on' : ''}"></i>`
          : '';
    const rs =
      k !== 'ms' && sg.bar && !sg.cr && WS.canEdit() ? '<i class="cm-rs" data-a="rs"></i>' : '';
    const lbl = (e.title || '(untitled)') + (t ? ' · ' + t : '');
    return (
      `<div class="cm-ev ${sg.bar ? 'cmb' : 'cml'}${sg.cl ? ' cmL' : ''}${sg.cr ? ' cmR' : ''} k-${k}` +
      `${done ? ' done' : ''} ws-tone" style="${wsTone(wsHue(it))};grid-column:${sg.c0 + 1}/${sg.c1 + 2};grid-row:` +
      `${sg.l + 2}" data-id="${esc(e.id)}"` +
      `${e.rid ? ` data-rid="${esc(e.rid)}"` : ''} data-s="${esc(e.s)}" data-e="${esc(e.e)}" tabindex="0" title="` +
      `${esc(lbl)}">${ico}${t ? `<time>${t}</time>` : ''}<span class="cm-t">` +
      `${esc(e.title || '(untitled)')}</span>${rs}</div>`
    );
  }
  function rowItems(pk, maxL, ws) {
    const over = pk.lanes > maxL,
      vis = over ? maxL - 1 : maxL,
      hid = [];
    let h = '';
    for (const sg of pk.segs) {
      if (sg.l >= vis) {
        for (let c = sg.c0; c <= sg.c1; c++) hid[c] = (hid[c] || 0) + 1;
        continue;
      }
      h += segHtml(sg);
    }
    hid.forEach((k, c) => {
      if (k)
        h +=
          `<button type="button" class="cm-more" style="grid-column:${c + 1};grid-row:${vis + 2}" data-a="more" data-d="` +
          `${WD.add(ws, c)}">+${k} more</button>`;
    });
    return { html: h, vis: over ? maxL : pk.lanes };
  }
  /* ---- month ---- */
  function monthHtml(sp, list) {
    const weeks = (WD.diff(sp.from, sp.to) + 1) / 7,
      t = WD.today(),
      cur = anchor.slice(0, 7),
      rh = rowH || Math.max(96, Math.floor((innerHeight - 190) / weeks));
    const maxL = Math.max(1, Math.floor((rh - 26) / LANE));
    const dots = small();
    let h =
      `<div class="cm${dots ? ' dots' : ''}"><div class="cm-head"><span></span>` +
      [0, 1, 2, 3, 4, 5, 6]
        .map(
          (i) =>
            `<span class="${i > 4 ? 'we' : ''}">` +
            esc(wsFmtD(WD.add('2024-01-01', i), { weekday: 'short' })) +
            `</span>`,
        )
        .join('') +
      `</div><div class="cm-body">`;
    for (let w = 0; w < weeks; w++) {
      const ws = WD.add(sp.from, w * 7),
        pk = dots ? { segs: [], lanes: 0 } : packRow(list, ws, 7, false),
        r = rowItems(pk, maxL, ws);
      let cells = '',
        nums = '';
      for (let c = 0; c < 7; c++) {
        const d = WD.add(ws, c),
          isT2 = d === t;
        cells +=
          `<div class="cm-cell${isT2 ? ' today' : ''}${c > 4 ? ' we' : ''}${d.slice(0, 7) !== cur ? ' out' : ''}" data-d="` +
          `${d}"></div>`;
        nums +=
          `<button type="button" class="cm-dn${isT2 ? ' today' : ''}${d.slice(0, 7) !== cur ? ' out' : ''}` +
          `" style="grid-column:${c + 1};grid-row:1" data-a="godate" data-d="${d}" aria-label="` +
          esc(wsFmtD(d, { weekday: 'long', day: 'numeric', month: 'long' })) +
          `">` +
          (+d.slice(8) === 1 ? esc(wsFmtD(d, { day: 'numeric', month: 'short' })) : +d.slice(8)) +
          `</button>`;
      }
      let dd = '';
      if (dots)
        for (let c = 0; c < 7; c++) {
          const d = WD.add(ws, c),
            hit = list.filter((e) => D(e.s) <= d && lastDay(e) >= d);
          if (hit.length)
            dd += `<span class="cm-dots" style="grid-column:${c + 1};grid-row:2">${hit
              .slice(0, 4)
              .map((e) => `<i class="ws-tone" style="${wsTone(wsHue(e.item))}"></i>`)
              .join('')}</span>`;
        }
      h +=
        `<div class="cm-wk" data-ws="${ws}"><span class="cm-wn" title="Week ${WD.isoWeek(ws)}">` +
        `${WD.isoWeek(ws)}</span><div class="cm-bg">${cells}</div>` +
        `<div class="cm-gr" style="grid-template-rows:26px repeat(${Math.max(r.vis, 1)},${LANE}px)">` +
        `${nums}${dots ? dd : r.html}</div></div>`;
    }
    return h + '</div></div>';
  }
  /* ---- week and day ---- */
  function timedFor(list, d) {
    const out = [];
    for (const e of list) {
      if (e.allday) continue;
      const s = D(e.s),
        l = lastDay(e);
      if (d < s || d > l) continue;
      const a = d === s ? WD.mins(e.s) : 0;
      let b = D(e.e) === d ? WD.mins(e.e) : 1440;
      if (D(e.e) === d && b === 0 && s !== d) continue;
      if (b - a < 30) b = Math.min(1440, a + 30);
      out.push({ e, a, b, d });
    }
    out.sort((x, y) => x.a - y.a || y.b - x.b);
    const res = [];
    let cl = [],
      end = -1;
    const flush = () => {
      const cs = [];
      for (const x of cl) {
        let c = 0;
        while (cs[c] !== undefined && cs[c] > x.a) c++;
        cs[c] = x.b;
        x.c = c;
      }
      cl.forEach((x) => (x.n = cs.length));
      res.push(...cl);
      cl = [];
      end = -1;
    };
    for (const x of out) {
      if (cl.length && x.a >= end) flush();
      cl.push(x);
      end = Math.max(end, x.b);
    }
    flush();
    return res;
  }
  function evHtml(x) {
    const e = x.e,
      it = e.item,
      w = 100 / x.n,
      sameEnd = D(e.e) === x.d,
      lb = sameEnd ? WD.mins(e.e) : 1440;
    const rs = WS.canEdit() ? '<i class="cw-rs" data-a="rs"></i>' : '';
    return (
      `<div class="cw-ev ws-tone${x.b - x.a <= 45 ? ' sm' : ''}" style="${wsTone(wsHue(it))};top:${(x.a / 60) * HOUR}` +
      `px;height:${((x.b - x.a) / 60) * HOUR - 1}px;left:calc(${x.c * w}% + 1px);width:calc(${w}% - 3px)" data-id="` +
      `${esc(e.id)}"${e.rid ? ` data-rid="${esc(e.rid)}"` : ''} data-s="${esc(e.s)}" data-e="${esc(e.e)}` +
      `" tabindex="0" title="` +
      esc((e.title || '(untitled)') + ' · ' + wsFmtT(x.a) + '–' + wsFmtT(lb)) +
      `"><div class="cw-et">${esc(e.title || '(untitled)')}</div>` +
      `<div class="cw-etm">${wsFmtT(x.a)}–${wsFmtT(lb)}</div>` +
      (it.loc ? `<div class="cw-el">${esc(it.loc)}</div>` : '') +
      `${rs}</div>`
    );
  }
  function gridHtml(sp, list) {
    const ds = daysOf(sp),
      n = ds.length,
      t = WD.today();
    const pk = packRow(list, sp.from, n, true),
      maxL = mode === 'day' ? 8 : 4,
      r = rowItems(pk, maxL, sp.from),
      rows = Math.max(r.vis, 1);
    const head = ds
      .map(
        (d) =>
          `<button type="button" class="cw-dh${d === t ? ' today' : ''}${WD.dow(d) > 4 ? ' we' : ''}` +
          `" data-a="godate" data-d="${d}"><span>` +
          `${esc(wsFmtD(d, { weekday: 'short' }))}</span><b>${+d.slice(8)}</b>` +
          `</button>`,
      )
      .join('');
    const bg = ds
      .map(
        (d) =>
          `<div class="cw-adc${d === t ? ' today' : ''}${WD.dow(d) > 4 ? ' we' : ''}" data-d="${d}"></div>`,
      )
      .join('');
    const hours = Array.from(
      { length: 23 },
      (_, i) => `<span style="top:${(i + 1) * HOUR}px">${wsFmtT((i + 1) * 60)}</span>`,
    ).join('');
    const cols = ds
      .map(
        (d, i) =>
          `<div class="cw-col${d === t ? ' today' : ''}${WD.dow(d) > 4 ? ' we' : ''}" data-d="${d}" data-i="${i}">` +
          `${timedFor(list, d).map(evHtml).join('')}` +
          (d === t ? `<i class="cw-now" style="top:${(nowMin() / 60) * HOUR}px"></i>` : '') +
          `</div>`,
      )
      .join('');
    return (
      `<div class="cw" style="--n:${n};--hour:${HOUR}px">` +
      `<div class="cw-scroll"><div class="cw-top"><div class="cw-head">` +
      `<span class="cw-g">` +
      (mode === 'week' ? 'W' + WD.isoWeek(sp.from) : '') +
      `</span><div class="cw-hd">${head}</div></div>` +
      `<div class="cw-ad"><span class="cw-g">all-day</span><div class="cw-adw">` +
      `<div class="cw-adbg">${bg}</div>` +
      `<div class="cw-adg" style="grid-template-rows:repeat(${rows},${LANE}px);grid-template-columns:repeat(${n}` +
      `,minmax(0,1fr))">` +
      r.html.replace(/grid-row:(\d+)/g, (m, a) => 'grid-row:' + (+a - 1)) +
      `</div></div></div></div>` +
      `<div class="cw-body"><div class="cw-hours">${hours}</div><div class="cw-cols">${cols}</div></div></div></div>`
    );
  }
  function firstScroll(list, sp) {
    const t = WD.today();
    let m = 7 * 60;
    if (WD.diff(sp.from, t) >= 0 && WD.diff(t, sp.to) >= 0) m = Math.max(0, nowMin() - 150);
    else {
      const st = list.filter((e) => !e.allday).map((e) => WD.mins(e.s));
      if (st.length) m = Math.max(0, Math.min(...st) - 60);
    }
    return Math.max(0, (m / 60) * HOUR);
  }
  function draw() {
    if (!host) return;
    const b = host.querySelector('.cal-main');
    if (!b) return;
    const sc = b.querySelector('.cw-scroll');
    if (sc && keep == null) keep = sc.scrollTop;
    const isLog = mode === 'log';
    host.querySelector('.cal-nav').hidden = isLog;
    const nw = host.querySelector('.cal-new');
    if (nw) nw.textContent = isLog ? 'New meeting' : 'New event';
    const sp = span(),
      list = entries(sp);
    b.className = 'cal-main ' + mode;
    if (isLog) {
      const was = b.querySelector('.mt'),
        top = was ? was.scrollTop : 0;
      b.innerHTML = WSMT.html();
      b.querySelector('.mt').scrollTop = top;
    } else b.innerHTML = mode === 'month' ? monthHtml(sp, list) : gridHtml(sp, list);
    const tt = host.querySelector('.cal-title');
    if (tt) tt.textContent = title();
    host
      .querySelectorAll('[data-mode]')
      .forEach((x) => x.classList.toggle('on', x.dataset.mode === mode));
    const fb = host.querySelector('[data-a="filter"]');
    if (fb) {
      fb.classList.toggle('on', WS.filterActive());
      const d = fb.querySelector('.ws-filtdot');
      if (d) d.hidden = !WS.filterActive();
    }
    const s2 = b.querySelector('.cw-scroll');
    if (s2) {
      s2.scrollTop = keep == null ? firstScroll(list, sp) : keep;
      keep = s2.scrollTop;
    }
    if (mode === 'month' && !again) {
      const wk = b.querySelector('.cm-wk');
      if (wk && Math.abs(wk.clientHeight - rowH) > 5) {
        rowH = wk.clientHeight;
        again = true;
        try {
          draw();
        } finally {
          again = false;
        }
      }
    }
  }
  const setMode = (m) => {
    mode = m;
    keep = null;
    try {
      localStorage.setItem('aau:ws:calmode', m);
    } catch {}
    draw();
    // (the file in a project, if somebody's last change did not get there)
    if (m === 'log') WSMT.refresh();
  };
  const go = (d) => {
    if (mode === 'log') return;
    anchor = d;
    keep = null;
    draw();
  };
  const step = (n) =>
    go(
      mode === 'month'
        ? WD.addMonths(anchor.slice(0, 8) + '01', n)
        : WD.add(anchor, mode === 'week' ? 7 * n : n),
    );
  function newEvent(d, o) {
    const day =
      d ||
      (WD.diff(span().from, WD.today()) >= 0 && WD.diff(WD.today(), span().to) >= 0
        ? WD.today()
        : anchor);
    wsItemDialog(
      null,
      Object.assign({ k: 'ev', start: day + 'T09:00', end: day + 'T10:00' }, o || {}),
    );
  }
  /* ---- changing an event: repeats ask whether the whole series or just this one changes ---- */
  async function applyEv(it, rid, os, ns, ne) {
    if (it.rr && it.rr.f && rid) {
      const sc = await askChoice(
        'Change a repeating event',
        'Do you want to change only this event, or every event in the series?',
        [
          {
            v: 'one',
            t: 'Only this event',
            d: 'The rest of the series stays as it is',
            primary: true,
          },
          { v: 'all', t: 'All events in the series' },
        ],
      );
      if (!sc) return false;
      if (sc === 'one') {
        WSD.batch(() => {
          const cp = { ...it },
            lost = WSMT.split(it, rid, cp);
          WSD.setItem(it.id, { rr: { ...it.rr, x: [...(it.rr.x || []), rid] }, ...lost });
          delete cp.id;
          delete cp.rr;
          cp.start = ns;
          cp.end = ne;
          WSD.addItem(cp);
        });
        return true;
      }
      const dd = WD.diff(D(os), D(ns)),
        dm = isT(os) && isT(ns) ? WD.mins(ns) - WD.mins(os) : 0,
        dur = tot(ne) - tot(ns);
      const st = shift(it.start, dd, dm),
        rr = { ...it.rr };
      if (rr.d && dd) rr.d = rr.d.map((x) => (((x + dd) % 7) + 7) % 7).sort();
      if (rr.x && dd) rr.x = rr.x.map((x) => WD.add(x, dd));
      const en = isT(st) ? shift(st, 0, dur) : WD.add(st, Math.round(dur / 1440));
      WSD.setItem(it.id, { start: st, end: en, rr, ...WSMT.shift(it, dd) });
      return true;
    }
    WSD.setItem(it.id, { start: ns, end: ne });
    return true;
  }
  async function moveBar(st, dd) {
    const it = WSD.item(st.id);
    if (!it || !dd) return;
    if (it.k === 'task') {
      const p = {};
      if (it.start) p.start = WD.add(it.start, dd);
      if (it.due) p.due = WD.add(it.due, dd);
      WSD.setItem(it.id, p);
    } else if (it.k === 'ms') WSD.setItem(it.id, { due: WD.add(it.due || it.start, dd) });
    else await applyEv(it, st.rid, st.s, shift(st.s, dd, 0), shift(st.e, dd, 0));
  }
  async function resizeBar(st, nd) {
    const it = WSD.item(st.id);
    if (!it) return;
    if (it.k === 'task') {
      const p = { due: nd };
      if (!it.start) p.start = it.due || nd;
      WSD.setItem(it.id, p);
    } else if (it.k === 'ev') {
      const ne = isT(st.e) ? nd + 'T' + WD.time(st.e) : nd;
      await applyEv(it, st.rid, st.s, st.s, ne);
    }
  }
  /* ---- pointer: create, move and resize ---- */
  const colRects = () =>
    [...host.querySelectorAll('.cw-col')].map((c) => c.getBoundingClientRect());
  const colAt = (x) => {
    const r = colRects();
    if (!r.length) return 0;
    for (let i = 0; i < r.length; i++) if (x < r[i].right) return i;
    return r.length - 1;
  };
  const minAt = (y) => {
    const b = host.querySelector('.cw-cols');
    if (!b) return 0;
    return Math.max(0, Math.min(1440, ((y - b.getBoundingClientRect().top) / HOUR) * 60));
  };
  function cellAt(x, y) {
    const wks = [...host.querySelectorAll('.cm-wk')];
    if (!wks.length) return null;
    const wk =
      wks.find((w) => {
        const r = w.getBoundingClientRect();
        return y >= r.top && y < r.bottom;
      }) || (y < wks[0].getBoundingClientRect().top ? wks[0] : wks[wks.length - 1]);
    const bg = wk.querySelector('.cm-bg').getBoundingClientRect();
    return WD.add(
      wk.dataset.ws,
      Math.max(0, Math.min(6, Math.floor((x - bg.left) / (bg.width / 7)))),
    );
  }
  function stripAt(x) {
    const g = host.querySelector('.cw-adbg');
    if (!g || !g.children.length) return null;
    const r = g.getBoundingClientRect(),
      n = g.children.length;
    return g.children[Math.max(0, Math.min(n - 1, Math.floor((x - r.left) / (r.width / n))))]
      .dataset.d;
  }
  const dayAt = (d, x, y) => (d.inStrip ? stripAt(x) : cellAt(x, y));
  function mark(cls, from, to) {
    host
      .querySelectorAll('.cm-cell.' + cls + ',.cw-adc.' + cls)
      .forEach((c) => c.classList.remove(cls));
    if (!from) return;
    const a = from <= to ? from : to,
      b = from <= to ? to : from;
    host.querySelectorAll('.cm-cell,.cw-adc').forEach((c) => {
      if (c.dataset.d >= a && c.dataset.d <= b) c.classList.add(cls);
    });
  }
  function begin() {
    const d = drag;
    if (!d || d.go) return;
    d.go = true;
    document.body.classList.add('cal-dragging');
    if (d.kind === 'create') {
      const s = document.createElement('div');
      s.className = 'cw-sel';
      d.col.appendChild(s);
      d.sel = s;
      return;
    }
    if (d.cw) {
      d.col0 = colAt(d.x);
      d.el.classList.add('cal-mv');
      d.h0 = d.el.offsetHeight;
      d.w = (colRects()[0] || { width: 100 }).width;
      d.dur = tot(d.e) - tot(d.s);
      d.tm = d.el.querySelector('.cw-etm');
      return;
    }
    d.inStrip = !!d.el.closest('.cw-adg');
    d.d0 = dayAt(d, d.x, d.y);
    d.el.classList.add('cal-src');
    if (d.kind === 'move') {
      const r = d.el.getBoundingClientRect(),
        g = d.el.cloneNode(true);
      g.classList.add('cal-ghost');
      g.style.left = r.left + 'px';
      g.style.top = r.top + 'px';
      g.style.width = Math.min(r.width, 240) + 'px';
      g.style.height = r.height + 'px';
      document.body.appendChild(g);
      d.ghost = g;
      d.dx = Math.min(d.x - r.left, 120);
      d.dy = d.y - r.top;
    }
    if (navigator.vibrate && d.touch)
      try {
        navigator.vibrate(8);
      } catch {}
  }
  function scrollLoop() {
    const d = drag;
    if (!d || !d.go || !(d.cw || d.kind === 'create')) return;
    cancelAnimationFrame(d.raf);
    const step = () => {
      if (!drag || drag !== d || !d.go) return;
      const sc = host.querySelector('.cw-scroll');
      if (!sc) return;
      const r = sc.getBoundingClientRect();
      let dy = 0;
      if (d.py < r.top + 70) dy = -12;
      else if (d.py > r.bottom - 50) dy = 12;
      if (dy) {
        sc.scrollTop += dy;
        keep = sc.scrollTop;
        upd(d);
        d.raf = requestAnimationFrame(step);
      }
    };
    d.raf = requestAnimationFrame(step);
  }
  function upd(d) {
    if (d.kind === 'create') {
      const m0 = d.m0,
        m1 = Math.max(m0 + SNAP, Math.ceil(minAt(d.py) / SNAP) * SNAP);
      d.m1 = Math.min(1440, m1);
      d.sel.style.top = (m0 / 60) * HOUR + 'px';
      d.sel.style.height = ((d.m1 - m0) / 60) * HOUR + 'px';
      d.sel.textContent = wsFmtT(m0) + '–' + wsFmtT(d.m1);
      return;
    }
    if (d.cw) {
      const sc = host.querySelector('.cw-scroll'),
        dy = d.py - d.y + ((sc ? sc.scrollTop : 0) - d.sc0);
      let dm = snap((dy / HOUR) * 60),
        dd = 0;
      if (d.kind === 'move') {
        dd = colAt(d.px) - d.col0;
        d.el.style.transform = `translate(${dd * d.w}px,${(dm / 60) * HOUR}px)`;
        d.dd = dd;
        d.dm = dm;
        if (d.tm)
          d.tm.textContent =
            wsFmtT(((WD.mins(shift(d.s, 0, dm)) % 1440) + 1440) % 1440) +
            '–' +
            wsFmtT(((WD.mins(shift(d.e, 0, dm)) % 1440) + 1440) % 1440);
      } else {
        dm = Math.max(dm, -(d.dur - SNAP));
        d.el.style.height = Math.max((SNAP / 60) * HOUR, d.h0 + (dm / 60) * HOUR) + 'px';
        d.dm = dm;
        if (d.tm)
          d.tm.textContent =
            wsFmtT(WD.mins(d.s) % 1440) +
            '–' +
            wsFmtT(((WD.mins(shift(d.e, 0, dm)) % 1440) + 1440) % 1440);
      }
      return;
    }
    const t = dayAt(d, d.px, d.py);
    if (!t) return;
    d.tgt = t;
    if (d.kind === 'move') mark('tgt', t, t);
    else mark('rng', D(d.s), t < D(d.s) ? D(d.s) : t);
  }
  document.addEventListener('pointerdown', (e) => {
    if (
      !host ||
      WS.tab !== 'calendar' ||
      !host.contains(e.target) ||
      e.button > 0 ||
      !WS.canEdit() ||
      drag ||
      wsFloatCur
    )
      return;
    const el = e.target.closest('.cm-ev,.cw-ev');
    if (el && !e.target.closest('.cm-more')) {
      const st = {
        kind: e.target.closest('[data-a="rs"]') ? 'resize' : 'move',
        cw: el.classList.contains('cw-ev'),
        el,
        id: el.dataset.id,
        rid: el.dataset.rid || null,
        s: el.dataset.s,
        e: el.dataset.e,
        x: e.clientX,
        y: e.clientY,
        px: e.clientX,
        py: e.clientY,
        go: false,
        touch: e.pointerType !== 'mouse',
      };
      const sc = host.querySelector('.cw-scroll');
      st.sc0 = sc ? sc.scrollTop : 0;
      if (st.touch)
        st.timer = setTimeout(() => {
          if (drag === st) begin();
        }, 380);
      drag = st;
      return;
    }
    if (e.target.closest('button,input,select,textarea,a')) return;
    const col = e.target.closest('.cw-col');
    if (col && e.pointerType === 'mouse') {
      const sc = host.querySelector('.cw-scroll');
      drag = {
        kind: 'create',
        col,
        d: col.dataset.d,
        x: e.clientX,
        y: e.clientY,
        px: e.clientX,
        py: e.clientY,
        go: false,
        m0: Math.floor(minAt(e.clientY) / SNAP) * SNAP,
        sc0: sc ? sc.scrollTop : 0,
      };
    }
  });
  document.addEventListener(
    'pointermove',
    (e) => {
      const d = drag;
      if (!d) return;
      if (!d.go) {
        const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
        if (d.touch) {
          if (dist > 9) {
            clearTimeout(d.timer);
            drag = null;
          }
          return;
        }
        if (dist > 4) begin();
        else return;
      }
      e.preventDefault();
      d.px = e.clientX;
      d.py = e.clientY;
      if (d.ghost) {
        d.ghost.style.left = e.clientX - d.dx + 'px';
        d.ghost.style.top = e.clientY - d.dy + 'px';
      }
      upd(d);
      scrollLoop();
    },
    { passive: false },
  );
  function endDrag() {
    const d = drag;
    drag = null;
    if (!d) return null;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.raf);
    document.body.classList.remove('cal-dragging');
    if (d.ghost) d.ghost.remove();
    if (d.sel) d.sel.remove();
    if (d.el) {
      d.el.classList.remove('cal-src', 'cal-mv');
      d.el.style.transform = '';
      d.el.style.height = '';
    }
    mark('tgt');
    mark('rng');
    return d;
  }
  document.addEventListener('pointerup', async () => {
    const d = endDrag();
    if (!d) return;
    if (!d.go) {
      if (d.kind === 'create')
        newEvent(d.d, {
          start: d.d + 'T' + wsFmtT(d.m0),
          end: d.d + 'T' + wsFmtT(Math.min(d.m0 + 60, 1439)),
        });
      return;
    }
    suppress = Date.now() + 260;
    try {
      if (d.kind === 'create') {
        const m0 = d.m0,
          m1 = d.m1 && d.m1 > m0 ? d.m1 : m0 + 60;
        newEvent(d.d, {
          start: d.d + 'T' + wsFmtT(m0),
          end: d.d + 'T' + wsFmtT(Math.min(m1, 1439)),
        });
      } else if (d.cw) {
        const it = WSD.item(d.id);
        if (!it) return;
        if (d.kind === 'move') {
          if (d.dd || d.dm)
            await applyEv(
              it,
              d.rid,
              d.s,
              shift(d.s, d.dd || 0, d.dm || 0),
              shift(d.e, d.dd || 0, d.dm || 0),
            );
        } else if (d.dm) await applyEv(it, d.rid, d.s, d.s, shift(d.e, 0, d.dm));
      } else if (d.kind === 'move') {
        if (d.tgt && d.d0) await moveBar(d, WD.diff(d.d0, d.tgt));
      } else if (d.tgt) {
        const nd = d.tgt < D(d.s) ? D(d.s) : d.tgt;
        if (nd !== D(d.e)) await resizeBar(d, nd);
      }
    } finally {
      draw();
    }
  });
  document.addEventListener('pointercancel', () => {
    if (drag) {
      endDrag();
      draw();
    }
  });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (drag && drag.go) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && drag && drag.go) {
        e.stopPropagation();
        endDrag();
        draw();
      }
    },
    true,
  );
  /* ---- clicks ---- */
  document.addEventListener('click', (e) => {
    if (!host || WS.tab !== 'calendar' || !host.contains(e.target)) return;
    const b = e.target.closest('[data-a]'),
      a = b && b.dataset.a;
    if (a === 'side') {
      $('wsroot').classList.toggle('side-open');
      return;
    }
    if (a === 'prev') {
      step(-1);
      return;
    }
    if (a === 'next') {
      step(1);
      return;
    }
    if (a === 'today') {
      go(WD.today());
      return;
    }
    const bm = e.target.closest('[data-mode]');
    if (bm) {
      setMode(bm.dataset.mode);
      return;
    }
    if (a === 'filter') {
      wsFilterPanel(b);
      return;
    }
    if (a === 'feed') {
      wsFeedDialog();
      return;
    }
    if (a === 'new') {
      if (mode === 'log') WSMT.make();
      else newEvent();
      return;
    }
    if (a === 'more' || a === 'godate') {
      anchor = b.dataset.d;
      setMode('day');
      return;
    }
    if (mode === 'log' && WSMT.click(e)) return;
    if (Date.now() < suppress) return;
    const ev = e.target.closest('.cm-ev,.cw-ev');
    if (ev) {
      wsItemDialog(ev.dataset.id, { day: ev.dataset.rid || null });
      return;
    }
    const cell = e.target.closest('.cm-cell,.cw-adc');
    if (cell && WS.canEdit()) {
      if (small() && cell.classList.contains('cm-cell')) {
        anchor = cell.dataset.d;
        setMode('day');
        return;
      }
      newEvent(cell.dataset.d, { start: cell.dataset.d, end: cell.dataset.d, allday: true });
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!host || WS.tab !== 'calendar' || !e.target.closest) return;
      const el = e.target.closest('.cm-ev,.cw-ev');
      if (el && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        wsItemDialog(el.dataset.id, { day: el.dataset.rid || null });
      }
    },
    true,
  );
  document.addEventListener('input', (e) => {
    if (host && WS.tab === 'calendar' && e.target.matches && e.target.matches('input[data-a="q"]'))
      WS.setFilter({ q: e.target.value });
  });
  setInterval(() => {
    if (
      host &&
      WS.tab === 'calendar' &&
      !drag &&
      mode !== 'month' &&
      mode !== 'log' &&
      !document.querySelector('.modal')
    )
      draw();
  }, 60000);
  function render(h) {
    host = h;
    h.innerHTML =
      `<div class="ws-bar">` +
      `<button type="button" class="wsbtn gh sq ws-sidebtn" data-a="side" aria-label="Show sidebar">` +
      `${wsIc('menu')}</button><h2 class="cal-title"></h2>` +
      `<span class="cal-nav">` +
      `<button type="button" class="wsbtn sq" data-a="prev" aria-label="Previous">` +
      `${wsIc('left', 16)}</button>` +
      `<button type="button" class="wsbtn" data-a="today">Today</button>` +
      `<button type="button" class="wsbtn sq" data-a="next" aria-label="Next">` +
      `${wsIc('right', 16)}</button></span>` +
      `<span class="ws-seg" role="group" aria-label="View">` +
      `<button type="button" data-mode="month">Month</button>` +
      `<button type="button" data-mode="week">Week</button>` +
      `<button type="button" data-mode="day">Day</button>` +
      `<button type="button" data-mode="log" title="Agendas and what was said">Meetings</button></span>` +
      `<span class="sp"></span>` +
      `<span class="ws-search">${wsIc('search', 15)}` +
      `<input type="search" data-a="q" placeholder="Search" value="${esc(WS.filter.q)}` +
      `" aria-label="Search the calendar"></span>` +
      `<button type="button" class="wsbtn" data-a="filter">` +
      `${wsIc('filter', 15)}Filter<i class="ws-filtdot" hidden></i></button>` +
      `<button type="button" class="wsbtn" data-a="feed" title="Subscribe to this calendar in Google ` +
      `Calendar, Apple Calendar or Outlook">${wsIc('rss', 15)}` +
      `<span class="lbl">Feed</span></button>` +
      (WS.canEdit()
        ? `<button type="button" class="wsbtn pri" data-a="new">${wsIc('plus', 15)}` +
          `<span class="lbl cal-new">New event</span></button>`
        : '') +
      `</div><div class="cal-main"></div>`;
    keep = null;
    draw();
  }
  return {
    render,
    reset() {
      drag = null;
      keep = null;
    },
    update(ch) {
      if (drag && drag.go) return;
      draw();
    },
    onShow() {
      keep = null;
      rowH = 0;
      draw();
    },
    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key.toLowerCase();
      if (k === 't') {
        go(WD.today());
        return true;
      }
      if (k === 'm') {
        setMode('month');
        return true;
      }
      if (k === 'w') {
        setMode('week');
        return true;
      }
      if (k === 'd') {
        setMode('day');
        return true;
      }
      if (k === 'l') {
        setMode('log');
        return true;
      }
      if (e.key === 'ArrowLeft') {
        step(-1);
        return true;
      }
      if (e.key === 'ArrowRight') {
        step(1);
        return true;
      }
      if (k === 'n') {
        if (mode === 'log') WSMT.make();
        else newEvent();
        return true;
      }
      if (e.key === '/') {
        const q = host && host.querySelector('input[data-a="q"]');
        if (q) {
          q.focus();
          return true;
        }
      }
      return false;
    },
    showLog: () => setMode('log'),
    goto(d) {
      if (mode === 'log') mode = 'month';
      anchor = d;
      keep = null;
      if (host) draw();
    },
  };
})();
WS.register({
  id: 'calendar',
  render: WCAL.render,
  update: WCAL.update,
  onKey: WCAL.onKey,
  reset: WCAL.reset,
  onShow: WCAL.onShow,
});

/* ---------- the calendar feed ---------- */
async function wsFeedDialog() {
  if (!proj) return;
  if (!proj.canEdit) {
    toast('Only people who can edit this project can manage its calendar feed');
    return;
  }
  let st;
  try {
    st = await api('GET', 'cal/' + encodeURIComponent(proj.code));
  } catch (e) {
    toast(e.message || 'Could not load the calendar feed');
    return;
  }
  return wsDlg((c, done) => {
    const zones = (() => {
      try {
        return Intl.supportedValuesOf('timeZone');
      } catch {
        return ['Europe/Copenhagen', 'Europe/London', 'UTC', 'America/New_York', 'Asia/Tokyo'];
      }
    })();
    const guess = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return 'UTC';
      }
    })();
    const url = () => (st.path ? (st.base || location.origin) + st.path : '');
    const draw = () => {
      const tz = WSD.cfg().tz || guess,
        on = !!st.on,
        u = url();
      c.innerHTML =
        `<div class="ws-dh"><span class="ws-kind">${wsIc('rss', 16)}` +
        `Calendar feed</span><span class="sp"></span>` +
        `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
        `${wsIc('x')}</button></div>` +
        `<div class="ws-db" style="display:block;overflow:auto;padding:18px 22px 22px">` +
        `<p class="ws-lead">Show this project's deadlines, milestones and events ` +
        `in your own calendar app. It is a one-way feed: changes you make here appear ` +
        `in your calendar, nothing flows back.</p>` +
        (on
          ? `<div class="ws-sec2"><label>Your private link</label>` +
            `<div class="ws-urlrow"><input type="text" readonly value="${esc(u)}` +
            `" data-a="url" aria-label="Calendar feed link">` +
            `<button type="button" class="wsbtn pri" data-a="copy">` +
            `${wsIc('copy', 15)}Copy</button></div>` +
            `<p class="ws-hint">Anyone with this link can see the titles and dates of ` +
            `what is planned here, so treat it like a password. You can replace it at ` +
            `any time.</p></div>` +
            `<div class="ws-sec2"><label>Time zone of your plans</label>` +
            `<div class="ws-pv"><select data-a="tz" aria-label="Time zone">` +
            (zones.includes(tz) ? zones : [tz, ...zones])
              .map(
                (z) =>
                  `<option value="${esc(z)}"${z === tz ? ' selected' : ''}>` +
                  `${esc(z.replace(/_/g, ' '))}</option>`,
              )
              .join('') +
            `</select></div>` +
            `<p class="ws-hint">Times in the workspace are wall-clock times. This tells ` +
            `your calendar which time zone they belong to.</p></div>` +
            `<div class="ws-sec2"><label>Add it to your calendar</label><div class="ws-how">` +
            `<details open><summary>Google Calendar</summary><ol>` +
            `<li>Open Google Calendar on a computer.</li>` +
            `<li>Next to <b>Other calendars</b> choose <b>+</b>, then <b>From URL</b>.</li>` +
            `<li>Paste the link and choose <b>Add calendar</b>.</li></ol>` +
            `<p class="ws-hint">Google refreshes subscribed calendars by itself, usually ` +
            `within a few hours and sometimes up to a day. It cannot be forced.</p>` +
            `</details>` +
            `<details><summary>Apple Calendar</summary><ol>` +
            `<li>Choose <b>File</b>, then <b>New Calendar Subscription</b>.</li>` +
            `<li>Paste the link and choose <b>Subscribe</b>.</li></ol></details>` +
            `<details><summary>Outlook</summary><ol>` +
            `<li>Choose <b>Add calendar</b>, then <b>Subscribe from web</b>.</li>` +
            `<li>Paste the link and choose <b>Import</b>.</li></ol></details></div>` +
            `</div>` +
            `<div class="ws-foot2"><a class="wsbtn" href="${esc(st.path)}" download="workspace.ics">` +
            `${wsIc('download', 15)}Download .ics file</a><span class="sp"></span>` +
            `<button type="button" class="wsbtn" data-a="regen">${wsIc('repeat', 15)}` +
            `New link</button><button type="button" class="wsbtn dg" data-a="off">` +
            `${wsIc('off', 15)}Turn off</button></div>`
          : `<div class="ws-empty2">${wsIc('rss', 28)}<b>The feed is off</b>` +
            `<p>Turn it on to get a private link that Google Calendar, Apple Calendar ` +
            `and Outlook can subscribe to.</p>` +
            `<button type="button" class="wsbtn pri" data-a="on">Turn on the calendar ` +
            `feed</button></div>`) +
        `</div>`;
    };
    const call = async (a) => {
      try {
        st = await api('POST', 'cal/' + encodeURIComponent(proj.code), { action: a });
      } catch (e) {
        toast(e.message || 'That did not work');
        return false;
      }
      return true;
    };
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') return done(null);
      if (a === 'url') {
        b.select && b.select();
        return;
      }
      if (a === 'on') {
        if (!WSD.cfg().tz) WSD.setCfg({ tz: guess });
        if (await call('enable')) draw();
        return;
      }
      if (a === 'copy') {
        const u = url();
        try {
          await navigator.clipboard.writeText(u);
          toast('Link copied');
        } catch {
          const i = c.querySelector('input[data-a=url]');
          if (i) {
            i.focus();
            i.select();
            toast('Press Ctrl+C to copy the link');
          }
        }
        return;
      }
      if (a === 'regen') {
        if (
          (await askConfirm(
            'Create a new link?',
            'The old link stops working. Calendars that use it will need the new one.',
            { ok: 'Create new link' },
          )) &&
          (await call('regen'))
        )
          draw();
        return;
      }
      if (a === 'off') {
        if (
          (await askConfirm(
            'Turn off the feed?',
            'The link stops working. You can turn it on again later with a new link.',
            { ok: 'Turn off', danger: true },
          )) &&
          (await call('off'))
        )
          draw();
        return;
      }
    });
    c.addEventListener('focusin', (e) => {
      if (e.target.matches && e.target.matches('input[data-a=url]')) e.target.select();
    });
    c.addEventListener('change', (e) => {
      if (e.target.dataset.a === 'tz') {
        WSD.setCfg({ tz: e.target.value });
        toast('Time zone saved');
      }
    });
    draw();
  }, 'ws-itemdlg ws-narrow');
}
