/*
 * Timeline (WTL): a Gantt chart of the same tasks and milestones.
 */

const WTL = (function () {
  const RH = 36,
    ZOOM = { day: 34, week: 13, month: 4.2 };
  let host = null,
    zoom = 'week',
    grp = false,
    auto = true,
    drag = null,
    suppress = 0,
    cur = null,
    keepL = null,
    keepT = 0,
    lastA = null,
    lastZ = '';
  try {
    const z = localStorage.getItem('aau:ws:tlzoom');
    if (ZOOM[z]) zoom = z;
    grp = localStorage.getItem('aau:ws:tlgrp') === '1';
    auto = localStorage.getItem('aau:ws:tlauto') !== '0';
  } catch {}
  const sv = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  };
  const ppd = () => ZOOM[zoom];
  const spanOf = (it) => WSL.spanOf(it);
  /* ---- what is on screen ---- */
  function model() {
    const items = WSD.items().filter((i) => (i.k === 'task' || i.k === 'ms') && WS.pass(i)),
      spans = new Map(),
      t = WD.today();
    let lo = null,
      hi = null;
    for (const it of items) {
      const sp = spanOf(it);
      if (sp) {
        spans.set(it.id, sp);
        if (lo == null || sp.s < lo) lo = sp.s;
        if (hi == null || sp.e > hi) hi = sp.e;
      }
    }
    let a = lo && lo < t ? lo : t,
      b = hi && hi > t ? hi : t;
    a = WD.add(a, -14);
    b = WD.add(b, 45);
    const need = zoom === 'day' ? 70 : zoom === 'week' ? 150 : 420;
    if (WD.diff(a, b) < need) b = WD.add(a, need);
    if (zoom === 'month') {
      a = a.slice(0, 8) + '01';
      b = WD.add(WD.addMonths(b.slice(0, 8) + '01', 1), -1);
    } else {
      a = WD.weekStart(a);
      b = WD.add(WD.weekStart(b), 6);
    }
    return { items, spans, a, b, days: WD.diff(a, b) + 1 };
  }
  function rowsOf(m) {
    const cols = WSD.cfg().cols,
      key = (i) => {
        const s = m.spans.get(i.id);
        return s ? s.s : '9999';
      };
    const cmp = (x, y) =>
      key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : (x.title || '').localeCompare(y.title || '');
    const rows = [];
    if (grp) {
      for (const c of cols) {
        const L = m.items.filter((i) => i.k === 'task' && WSD.colOf(i).id === c.id).sort(cmp);
        rows.push({ g: c, n: L.length });
        L.forEach((it) => rows.push({ it }));
      }
      const ms = m.items.filter((i) => i.k === 'ms').sort(cmp);
      if (ms.length) {
        rows.push({ g: { n: 'Milestones', h: 275 }, n: ms.length });
        ms.forEach((it) => rows.push({ it }));
      }
    } else {
      const sc = m.items.filter((i) => m.spans.has(i.id)).sort(cmp),
        un = m.items.filter((i) => !m.spans.has(i.id)).sort(cmp);
      sc.forEach((it) => rows.push({ it }));
      if (un.length) {
        rows.push({
          g: { n: 'Unscheduled', h: -1, hint: 'Drag across a row in the chart to give it dates' },
          n: un.length,
        });
        un.forEach((it) => rows.push({ it }));
      }
    }
    return rows;
  }
  const xOf = (d, a, p) => WD.diff(a, d) * p;
  function ticks(m, p) {
    const top = [],
      bot = [],
      lines = [],
      t = WD.today();
    const months = () => {
      for (let ms = m.a.slice(0, 8) + '01'; WD.diff(ms, m.b) >= 0; ms = WD.addMonths(ms, 1)) {
        const nx = WD.addMonths(ms, 1),
          s0 = ms < m.a ? m.a : ms,
          e0 = WD.add(nx, -1) > m.b ? m.b : WD.add(nx, -1);
        top.push({
          x: xOf(s0, m.a, p),
          w: (WD.diff(s0, e0) + 1) * p,
          l: wsFmtD(ms, { month: 'long', year: 'numeric' }),
          ls: wsFmtD(ms, { month: 'short' }),
        });
      }
    };
    if (zoom === 'day') {
      months();
      for (let i = 0; i < m.days; i++) {
        const d = WD.add(m.a, i);
        bot.push({
          x: i * p,
          w: p,
          l: String(+d.slice(8)),
          s: wsFmtD(d, { weekday: 'narrow' }),
          we: WD.dow(d) > 4,
          today: d === t,
        });
        lines.push(i * p);
      }
    } else if (zoom === 'week') {
      months();
      for (let d = m.a; WD.diff(d, m.b) >= 0; d = WD.add(d, 7)) {
        const x = xOf(d, m.a, p);
        bot.push({
          x,
          w: 7 * p,
          l: 'W' + WD.isoWeek(d),
          s: String(+d.slice(8)),
          cur: WD.diff(d, t) >= 0 && WD.diff(d, t) < 7,
        });
        lines.push(x);
      }
    } else {
      for (let y = +m.a.slice(0, 4); y <= +m.b.slice(0, 4); y++) {
        const s0 = y + '-01-01' < m.a ? m.a : y + '-01-01',
          e0 = y + '-12-31' > m.b ? m.b : y + '-12-31';
        top.push({ x: xOf(s0, m.a, p), w: (WD.diff(s0, e0) + 1) * p, l: String(y) });
      }
      for (let ms = m.a; WD.diff(ms, m.b) >= 0; ms = WD.addMonths(ms, 1)) {
        const nx = WD.addMonths(ms, 1),
          e0 = WD.add(nx, -1) > m.b ? m.b : WD.add(nx, -1),
          x = xOf(ms, m.a, p);
        bot.push({
          x,
          w: (WD.diff(ms, e0) + 1) * p,
          l: wsFmtD(ms, { month: 'short' }),
          cur: ms.slice(0, 7) === t.slice(0, 7),
        });
        lines.push(x);
      }
    }
    return { top, bot, lines };
  }
  /* ---- the bars ---- */
  function barHtml(it, sp, i, m, p) {
    const x = xOf(sp.s, m.a, p),
      w = (WD.diff(sp.s, sp.e) + 1) * p,
      y = i * RH + 7,
      t = WD.today(),
      late = !it.done && sp.e < t;
    const lbl = esc(it.title || '(untitled)'),
      tip = esc(
        (it.title || '(untitled)') +
          ' — ' +
          wsFmtD(sp.s) +
          (sp.e !== sp.s ? ' → ' + wsFmtD(sp.e) : '') +
          (it.prog | 0 && it.k === 'task' ? ' · ' + (it.prog | 0) + '%' : ''),
      );
    const can = WS.canEdit();
    if (it.k === 'ms') {
      return (
        `<div class="tl-bar tl-ms${it.done ? ' done' : ''} ws-tone" ` +
        `style="${wsTone(wsHue(it))};left:${x + p / 2 - 10}px;top:${y - 1}px" ` +
        `data-id="${esc(it.id)}" tabindex="0" title="${tip}">` +
        `<i class="tl-dia"></i><span class="tl-lbl">${lbl}</span>` +
        (can
          ? '<i class="tl-dh" data-a="dh" title="Drag to another item: it will wait for this milestone">' +
            '</i>'
          : '') +
        `</div>`
      );
    }
    const pr = Math.max(0, Math.min(100, it.prog | 0));
    return (
      `<div class="tl-bar tl-tk${it.done ? ' done' : ''}${late ? ' late' : ''} ws-tone${w < 70 ? ' narrow' : ''}` +
      `" style="${wsTone(wsHue(it))};left:${x}px;width:${w}px;top:${y}px" ` +
      `data-id="${esc(it.id)}" tabindex="0" ` +
      `title="${tip}"><i class="tl-pf" style="width:${it.done ? 100 : pr}%"></i>` +
      `<span class="tl-bt">${lbl}</span>` +
      (can
        ? `<i class="tl-rl" data-a="rl"></i><i class="tl-rr" data-a="rr"></i>` +
          `<i class="tl-pk" data-a="pk" style="left:${it.done ? 100 : pr}%" ` +
          `title="Drag to set progress">` +
          `</i>` +
          `<i class="tl-dh" data-a="dh" title="Drag to another task: it will wait for this one">` +
          `</i>`
        : '') +
      (w < 70 ? `<span class="tl-lbl">${lbl}</span>` : '') +
      `</div>`
    );
  }
  function depPath(a, b, ia, ib, p, m, ov) {
    const sa = (ov && ov.get(a.id)) || m.spans.get(a.id),
      sb = (ov && ov.get(b.id)) || m.spans.get(b.id);
    if (!sa || !sb) return '';
    const x1 = a.k === 'ms' ? xOf(sa.s, m.a, p) + p / 2 + 10 : xOf(WD.add(sa.e, 1), m.a, p),
      x2 = b.k === 'ms' ? xOf(sb.s, m.a, p) + p / 2 - 10 : xOf(sb.s, m.a, p);
    const y1 = ia * RH + RH / 2,
      y2 = ib * RH + RH / 2,
      g = 9;
    let d;
    const bad = (a.k === 'ms' ? sa.e : WD.add(sa.e, 1)) > sb.s && !(b.k === 'ms' && sb.s >= sa.e);
    if (x2 >= x1 + g * 2) d = `M${x1} ${y1}H${x1 + g}V${y2}H${x2}`;
    else {
      const ym = y2 > y1 ? y1 + RH / 2 : y1 - RH / 2;
      d = `M${x1} ${y1}H${x1 + g}V${ym}H${x2 - g}V${y2}H${x2}`;
    }
    return (
      `<g class="tl-dp${bad ? ' bad' : ''}" data-from="${esc(a.id)}" data-to="${esc(b.id)}">` +
      `<path class="tl-hit" d="${d}" data-a="dep"/><path class="tl-ln" d="${d}"/>` +
      `<path class="tl-ar" d="M${x2} ${y2}l-6-3.5v7z"/></g>`
    );
  }
  function depsHtml(ov) {
    const { m, rows, idx } = cur,
      p = ppd();
    let h = '';
    for (const r of rows) {
      if (!r.it) continue;
      const it = r.it;
      for (const d of it.deps || []) {
        const a = m.items.find((x) => x.id === d);
        if (!a || !idx.has(a.id)) continue;
        h += depPath(a, it, idx.get(a.id), idx.get(it.id), p, m, ov);
      }
    }
    return h;
  }
  // the row of a group (a column of the board) in the list on the left
  const groupRow = (g, n) =>
    `<div class="tl-lr tl-gh${g.hint ? ' un' : ''}" style="height:${RH}px">` +
    (g.h >= 0 && g.id ? `<i class="ws-dot ws-tone" style="${wsTone(g.h)}"></i>` : '') +
    `<b>${esc(g.n)}</b><em>${n}</em></div>`;
  // the row of a task or milestone in the list
  function itemRow(it) {
    const pr = it.pri | 0;
    return (
      `<div class="tl-lr" style="height:${RH}px" data-id="${esc(it.id)}">` +
      (it.k === 'ms'
        ? '<i class="tl-ldia"></i>'
        : `<button type="button" class="tl-ck${it.done ? ' on' : ''}" data-a="ck" aria-label="` +
          (it.done ? 'Mark as not done' : 'Mark as done') +
          `">${wsIc('check', 11)}</button>`) +
      `<span class="tl-ti${it.done ? ' done' : ''}">` +
      `${esc(it.title || '(untitled)')}</span>` +
      (pr >= 3
        ? `<i class="tl-pri p${pr}" title="${esc(WS_PRI[pr][1])} priority">` +
          `${wsIc('flag', 12)}</i>`
        : '') +
      `<span class="tl-ppl">` +
      (it.who || [])
        .slice(0, 2)
        .map((w) => wsAvatar(w, 18))
        .join('') +
      `</span></div>`
    );
  }
  // the two lines with dates above the bars; `tk`: from ticks()
  function dateHead(tk) {
    const day = (c) =>
      zoom === 'day'
        ? `<small>${esc(c.s)}</small><b>${esc(c.l)}</b>`
        : `<b>${esc(c.l)}</b>${zoom === 'week' ? `<small>${esc(c.s)}</small>` : ''}`;
    const top = (c) =>
      `<div class="tl-c" style="left:${c.x}px;width:${c.w}px"><span>` +
      `${esc(c.w < 90 && c.ls ? c.ls : c.l)}</span></div>`;
    const bottom = (c) =>
      `<div class="tl-c${c.we ? ' we' : ''}${c.today ? ' today' : ''}${c.cur ? ' cur' : ''}" ` +
      `style="left:${c.x}px;width:${c.w}px">${day(c)}</div>`;
    return (
      `<div class="tl-tier">${tk.top.map(top).join('')}</div>` +
      `<div class="tl-tier b${zoom === 'day' ? ' d' : ''}">${tk.bot.map(bottom).join('')}</div>`
    );
  }
  // the bars (or "Drag to schedule" for a task without dates) and the bands of the groups
  function chartRow(r, i) {
    const { m, p } = cur,
      at = `top:${i * RH}px;height:${RH}px`;
    if (r.g) return { band: `<div class="tl-gb" style="${at}"></div>`, bar: '' };
    const span = m.spans.get(r.it.id);
    let bar = '';
    if (span) bar = barHtml(r.it, span, i, m, p);
    else if (WS.canEdit())
      bar =
        `<div class="tl-uns" style="${at}" data-id="${esc(r.it.id)}" data-a="new">` +
        `<span>Drag to schedule</span></div>`;
    return { band: '', bar };
  }
  // `tx`: where today is, in pixels (null when it is not in these dates)
  function bodyHtml(tx) {
    const { m, rows, p } = cur,
      W = Math.round(m.days * p),
      H = Math.max(rows.length * RH, 60),
      n = rows.filter((r) => r.it).length,
      tk = ticks(m, p),
      parts = rows.map(chartRow);
    return (
      `<div class="tl-scroll" style="--rh:${RH}px;--ppd:${p}px;--lw:var(--tlw,280px)">` +
      `<div class="tl-grid" style="width:calc(var(--lw) + ${W}px)">` +
      `<div class="tl-corner"><span>${n} item${n === 1 ? '' : 's'}</span></div>` +
      `<div class="tl-head" style="width:${W}px">${dateHead(tk)}` +
      (tx != null ? `<i class="tl-tpill" style="left:${tx}px">Today</i>` : '') +
      `</div>` +
      `<div class="tl-list">` +
      rows.map((r) => (r.g ? groupRow(r.g, r.n) : itemRow(r.it))).join('') +
      `</div><div class="tl-chart${zoom === 'month' ? ' mo' : ''}" ` +
      `style="width:${W}px;height:${H}px">${parts.map((x) => x.band).join('')}` +
      tk.lines.map((x) => `<i class="tl-vl" style="left:${x}px"></i>`).join('') +
      (tx != null ? `<i class="tl-today" style="left:${tx - 1}px"></i>` : '') +
      parts.map((x) => x.bar).join('') +
      `<svg class="tl-deps" width="${W}" height="${H}">${depsHtml()}</svg></div>` +
      (rows.length
        ? ''
        : `<div class="tl-none"><b>Nothing to plan yet</b>` +
          `<p>Tasks with a start date and a due date, and milestones, appear here as ` +
          `bars.</p></div>`) +
      `</div></div>`
    );
  }
  // shows on the buttons above the timeline what is on
  function paintButtons() {
    const on = (sel, yes) => {
      const b = host.querySelector(sel);
      if (b) b.classList.toggle('on', yes);
    };
    host
      .querySelectorAll('[data-zoom]')
      .forEach((b) => b.classList.toggle('on', b.dataset.zoom === zoom));
    on('[data-a="grp"]', grp);
    on('[data-a="auto"]', auto);
    on('[data-a="filter"]', WS.filterActive());
    const dot = host.querySelector('[data-a="filter"] .ws-filtdot');
    if (dot) dot.hidden = !WS.filterActive();
  }
  function draw() {
    if (!host) return;
    const body = host.querySelector('.tl-body');
    if (!body) return;
    const old = body.querySelector('.tl-scroll');
    if (old) {
      if (keepL == null) keepL = old.scrollLeft;
      keepT = old.scrollTop;
    }
    const m = model(),
      rows = rowsOf(m),
      p = ppd(),
      idx = new Map(); // which row each task is in
    rows.forEach((r, i) => {
      if (r.it) idx.set(r.it.id, i);
    });
    cur = { m, rows, idx, p };
    // Keeps the same days in view, also when the timeline starts on another day than before. The
    // first time, and after zooming, it goes to today.
    const first = lastA == null || lastZ !== zoom;
    if (!first && lastA !== m.a && keepL != null) keepL += WD.diff(m.a, lastA) * p;
    lastA = m.a;
    lastZ = zoom;
    const t = WD.today(),
      tx = WD.diff(m.a, t) >= 0 && WD.diff(t, m.b) >= 0 ? xOf(t, m.a, p) + p / 2 : null;
    body.innerHTML = bodyHtml(tx);
    const sc = body.querySelector('.tl-scroll');
    if (first || keepL == null)
      sc.scrollLeft =
        tx == null ? 0 : Math.max(0, tx - Math.min(260, (sc.clientWidth || 900) * 0.3));
    else sc.scrollLeft = keepL;
    sc.scrollTop = keepT;
    keepL = sc.scrollLeft;
    paintButtons();
    fillAvatars(body);
  }
  /* ---- scheduling: when a task moves, whatever waits for it moves along (never backwards) ---- */
  function wsPushed(over) {
    const items = new Map(WSD.items().map((i) => [i.id, i])),
      sp = (id) => over.get(id) || spanOf(items.get(id));
    let guard = 0,
      ch = true;
    while (ch && guard++ < 60) {
      ch = false;
      for (const it of items.values()) {
        if ((it.k !== 'task' && it.k !== 'ms') || !(it.deps || []).length) continue;
        const s = sp(it.id);
        if (!s) continue;
        let need = null;
        for (const d of it.deps) {
          const pi = items.get(d),
            ps = pi && sp(d);
          if (!ps) continue;
          const e = pi.k === 'ms' || it.k === 'ms' ? ps.e : WD.add(ps.e, 1);
          if (need == null || e > need) need = e;
        }
        if (need && s.s < need) {
          const dd = WD.diff(s.s, need);
          over.set(it.id, { s: need, e: WD.add(s.e, dd) });
          ch = true;
        }
      }
    }
    return over;
  }
  function descendants(id) {
    const items = WSD.items(),
      out = new Set([id]);
    let ch = true;
    while (ch) {
      ch = false;
      for (const it of items)
        if (!out.has(it.id) && (it.deps || []).some((x) => out.has(x))) {
          out.add(it.id);
          ch = true;
        }
    }
    return out;
  }
  const only = (over, id) => {
    const ok = descendants(id);
    for (const k of [...over.keys()]) if (!ok.has(k)) over.delete(k);
    return over;
  };
  function wouldCycle(pred, succ) {
    const items = new Map(WSD.items().map((i) => [i.id, i])),
      seen = new Set(),
      q = [pred];
    while (q.length) {
      const x = q.pop();
      if (x === succ) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const d of (items.get(x) || {}).deps || []) q.push(d);
    }
    return false;
  }
  function commit(over) {
    if (!over.size) return;
    WSD.batch(() => {
      for (const [id, s] of over) {
        const it = WSD.item(id);
        if (!it) continue;
        if (it.k === 'ms') WSD.setItem(id, { due: s.s });
        else {
          const p = { due: s.e };
          if (it.start || s.s !== s.e) p.start = s.s;
          else p.start = null;
          WSD.setItem(id, p);
        }
      }
    });
  }
  /* ---- dragging ---- */
  let tipN = null;
  const tipEl = () => {
    if (!tipN) {
      tipN = document.createElement('div');
      tipN.className = 'tl-tip';
      tipN.hidden = true;
      document.body.appendChild(tipN);
    }
    return tipN;
  };
  const dateLbl = (s) => wsFmtD(s, { day: 'numeric', month: 'short' });
  function place() {
    const d = drag;
    if (!d || !d.go) return;
    const { m, p } = cur;
    let over = new Map();
    const body = host.querySelector('.tl-chart');
    if (d.kind === 'dh') {
      const r = body.getBoundingClientRect(),
        el = d.el.getBoundingClientRect(),
        x1 = el.left - r.left + el.width / 2,
        y1 = el.top - r.top + el.height / 2;
      let svg = body.querySelector('.tl-deps');
      let t = svg.querySelector('.tl-tmp');
      if (!t) {
        t = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        t.setAttribute('class', 'tl-tmp');
        svg.appendChild(t);
      }
      t.setAttribute('d', `M${x1} ${y1}L${d.px - r.left} ${d.py - r.top}`);
      const hit = document.elementFromPoint(d.px, d.py),
        bar = hit && hit.closest('.tl-bar,.tl-lr[data-id]');
      d.tgt = bar && bar.dataset.id !== d.id ? bar.dataset.id : null;
      body.querySelectorAll('.tl-bar.tgt').forEach((x) => x.classList.remove('tgt'));
      if (d.tgt) {
        const e = body.querySelector('.tl-bar[data-id="' + CSS.escape(d.tgt) + '"]');
        if (e) e.classList.add('tgt');
      }
      return;
    }
    const dd = Math.round((d.px - d.x) / p);
    d.dd = dd;
    if (d.kind === 'pk') {
      const b = d.el.getBoundingClientRect(),
        v = Math.max(0, Math.min(100, Math.round(((d.px - b.left) / b.width) * 20) * 5));
      d.prog = v;
      d.el.querySelector('.tl-pf').style.width = v + '%';
      d.el.querySelector('.tl-pk').style.left = v + '%';
      {
        const tip = tipEl();
        tip.hidden = false;
        tip.textContent = v + '%';
        tip.style.left = d.px + 14 + 'px';
        tip.style.top = d.py - 30 + 'px';
      }
      return;
    }
    let s = d.sp.s,
      e = d.sp.e;
    if (d.kind === 'move') {
      s = WD.add(s, dd);
      e = WD.add(e, dd);
    } else if (d.kind === 'rl') {
      s = WD.add(s, dd);
      if (s > e) s = e;
    } else if (d.kind === 'rr') {
      e = WD.add(e, dd);
      if (e < s) e = s;
    } else if (d.kind === 'new') {
      const a = d.d0,
        b = WD.add(m.a, Math.floor((d.px - body.getBoundingClientRect().left) / p));
      s = a < b ? a : b;
      e = a < b ? b : a;
    }
    over.set(d.id, { s, e });
    if (auto && d.kind !== 'new') over = only(wsPushed(over), d.id);
    d.over = over;
    for (const [id, sp] of over) {
      const el = body.querySelector('.tl-bar[data-id="' + CSS.escape(id) + '"]'),
        it = m.items.find((x) => x.id === id);
      if (el && it) {
        if (it.k === 'ms') el.style.left = xOf(sp.s, m.a, p) + p / 2 - 10 + 'px';
        else {
          el.style.left = xOf(sp.s, m.a, p) + 'px';
          el.style.width = (WD.diff(sp.s, sp.e) + 1) * p + 'px';
        }
      }
    }
    if (d.kind === 'new') {
      let g = body.querySelector('.tl-gh2');
      if (!g) {
        g = document.createElement('div');
        g.className = 'tl-gh2';
        body.appendChild(g);
      }
      const row = cur.idx.get(d.id);
      g.style.cssText = `left:${xOf(s, m.a, p)}px;width:${(WD.diff(s, e) + 1) * p}px;top:${row * RH + 7}px`;
    }
    const me = over.get(d.id),
      tip = tipEl();
    tip.hidden = false;
    tip.textContent =
      dateLbl(me.s) +
      (me.e !== me.s ? ' – ' + dateLbl(me.e) : '') +
      ' · ' +
      (WD.diff(me.s, me.e) + 1) +
      ' d' +
      (over.size > 1 ? ' · moves ' + (over.size - 1) + ' more' : '');
    tip.style.left = d.px + 14 + 'px';
    tip.style.top = d.py - 34 + 'px';
    const svg = body.querySelector('.tl-deps');
    svg.innerHTML = depsHtml(over);
  }
  function loop() {
    const d = drag;
    if (!d || !d.go) return;
    cancelAnimationFrame(d.raf);
    const step = () => {
      if (drag !== d || !d.go) return;
      const sc = host.querySelector('.tl-scroll');
      if (!sc) return;
      const r = sc.getBoundingClientRect();
      let dx = 0;
      if (d.px > r.right - 60) dx = 14;
      else if (
        d.px <
        r.left + (parseFloat(getComputedStyle(sc).getPropertyValue('--lw')) || 280) + 40
      )
        dx = -14;
      if (dx) {
        const b = sc.scrollLeft;
        sc.scrollLeft += dx;
        const real = sc.scrollLeft - b;
        d.x -= real;
        keepL = sc.scrollLeft;
        place();
        d.raf = requestAnimationFrame(step);
      }
    };
    d.raf = requestAnimationFrame(step);
  }
  document.addEventListener('pointerdown', (e) => {
    if (
      !host ||
      WS.tab !== 'timeline' ||
      e.button > 0 ||
      !WS.canEdit() ||
      drag ||
      wsFloatCur ||
      !host.contains(e.target)
    )
      return;
    const bar = e.target.closest('.tl-bar'),
      un = e.target.closest('.tl-uns');
    if (bar) {
      const id = bar.dataset.id,
        it = WSD.item(id),
        sp = cur && cur.m.spans.get(id);
      if (!it || !sp) return;
      const a = e.target.closest('[data-a]'),
        kind = a ? a.dataset.a : 'move';
      if (kind === 'ck') return;
      drag = {
        kind,
        id,
        el: a && kind === 'dh' ? a : bar,
        bar,
        x: e.clientX,
        y: e.clientY,
        px: e.clientX,
        py: e.clientY,
        go: false,
        sp: { ...sp },
        touch: e.pointerType !== 'mouse',
      };
      if (drag.touch) {
        const st = drag;
        st.timer = setTimeout(() => {
          if (drag === st) begin();
        }, 330);
      }
      return;
    }
    if (un) {
      const body = host.querySelector('.tl-chart'),
        r = body.getBoundingClientRect(),
        p = cur.p;
      drag = {
        kind: 'new',
        id: un.dataset.id,
        x: e.clientX,
        y: e.clientY,
        px: e.clientX,
        py: e.clientY,
        go: false,
        sp: { s: WD.today(), e: WD.today() },
        d0: WD.add(cur.m.a, Math.floor((e.clientX - r.left) / p)),
        touch: e.pointerType !== 'mouse',
      };
      if (drag.touch) drag = null;
    }
  });
  function begin() {
    const d = drag;
    if (!d || d.go) return;
    d.go = true;
    document.body.classList.add('tl-dragging');
    if (d.bar) d.bar.classList.add('drag');
    if (navigator.vibrate && d.touch)
      try {
        navigator.vibrate(8);
      } catch {}
  }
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
        if (dist > 3) begin();
        else return;
      }
      e.preventDefault();
      d.px = e.clientX;
      d.py = e.clientY;
      place();
      loop();
    },
    { passive: false },
  );
  function endDrag() {
    const d = drag;
    drag = null;
    if (!d) return null;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.raf);
    document.body.classList.remove('tl-dragging');
    if (tipN) tipN.hidden = true;
    if (d.bar) d.bar.classList.remove('drag');
    if (host) {
      host.querySelectorAll('.tl-bar.tgt').forEach((x) => x.classList.remove('tgt'));
      const g = host.querySelector('.tl-gh2');
      if (g) g.remove();
    }
    return d;
  }
  document.addEventListener('pointerup', () => {
    const d = endDrag();
    if (!d) return;
    if (!d.go) return;
    suppress = Date.now() + 250;
    try {
      if (d.kind === 'dh') {
        if (d.tgt) {
          const a = WSD.item(d.id),
            b = WSD.item(d.tgt);
          if (a && b && !(b.deps || []).includes(a.id)) {
            if (wouldCycle(a.id, b.id))
              toast('That would make the tasks wait for each other in a circle');
            else {
              WSD.batch(() => {
                WSD.setItem(b.id, { deps: [...(b.deps || []), a.id] });
              });
              if (auto) commit(only(wsPushed(new Map()), b.id));
              toast(
                '"' + (b.title || 'Untitled') + '" now waits for "' + (a.title || 'Untitled') + '"',
              );
            }
          }
        }
      } else if (d.kind === 'pk') {
        if (d.prog != null) WSD.setItem(d.id, { prog: d.prog });
      } else if (d.over) commit(d.over);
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
  document.addEventListener('click', async (e) => {
    if (!host || WS.tab !== 'timeline' || !host.contains(e.target)) return;
    const b = e.target.closest('[data-a]'),
      a = b && b.dataset.a;
    const bz = e.target.closest('[data-zoom]');
    if (bz) {
      setZoom(bz.dataset.zoom);
      return;
    }
    if (a === 'today') {
      toToday();
      return;
    }
    if (a === 'filter') {
      wsFilterPanel(b);
      return;
    }
    if (a === 'grp') {
      grp = !grp;
      sv('aau:ws:tlgrp', grp ? '1' : '0');
      keepL = null;
      draw();
      return;
    }
    if (a === 'auto') {
      auto = !auto;
      sv('aau:ws:tlauto', auto ? '1' : '0');
      draw();
      toast(
        auto
          ? 'Tasks that wait for a moved task move along with it'
          : 'Moving a task no longer moves the tasks that wait for it',
      );
      return;
    }
    if (a === 'new' && b.classList.contains('wsbtn')) {
      const t = WD.today();
      wsItemDialog(null, { k: 'task', start: t, due: WD.add(t, 3) });
      return;
    }
    if (a === 'ck') {
      const row = b.closest('[data-id]'),
        it = row && WSD.item(row.dataset.id);
      if (!it || !WS.canEdit()) return;
      const cols = WSD.cfg().cols,
        dc = cols.find((c) => c.dn);
      if (it.done) WSD.moveTask(it.id, (cols.find((c) => !c.dn) || cols[0]).id, 1e9);
      else if (dc) WSD.moveTask(it.id, dc.id, 1e9);
      else WSD.setItem(it.id, { done: Date.now(), prog: 100 });
      return;
    }
    if (a === 'dep') {
      const g = b.closest('.tl-dp');
      if (!g || !WS.canEdit()) return;
      const v = await wsMenu(
        { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0 },
        [{ v: 'rm', t: 'Remove this dependency', ic: 'trash', danger: true }],
        { w: 220 },
      );
      if (v === 'rm') {
        const to = WSD.item(g.dataset.to);
        if (to) WSD.setItem(to.id, { deps: (to.deps || []).filter((x) => x !== g.dataset.from) });
      }
      return;
    }
    if (Date.now() < suppress) return;
    const bar = e.target.closest('.tl-bar'),
      row = e.target.closest('.tl-lr[data-id]');
    if (bar) {
      wsItemDialog(bar.dataset.id);
      return;
    }
    if (row && !e.target.closest('button')) {
      wsItemDialog(row.dataset.id);
      return;
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!host || WS.tab !== 'timeline' || !e.target.closest) return;
      const el = e.target.closest('.tl-bar');
      if (el && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        wsItemDialog(el.dataset.id);
      }
    },
    true,
  );
  document.addEventListener('input', (e) => {
    if (host && WS.tab === 'timeline' && e.target.matches && e.target.matches('input[data-a="q"]'))
      WS.setFilter({ q: e.target.value });
  });
  function setZoom(z) {
    const sc = host && host.querySelector('.tl-scroll');
    let centerDay = null;
    if (sc && cur) {
      centerDay = WD.add(
        cur.m.a,
        Math.round(
          (sc.scrollLeft +
            sc.clientWidth / 2 -
            (parseFloat(getComputedStyle(sc).getPropertyValue('--lw')) || 280)) /
            cur.p,
        ),
      );
    }
    zoom = z;
    sv('aau:ws:tlzoom', z);
    lastZ = '';
    lastA = null;
    keepL = null;
    draw();
    const s2 = host.querySelector('.tl-scroll');
    if (s2 && centerDay && cur) {
      const lw = parseFloat(getComputedStyle(s2).getPropertyValue('--lw')) || 280;
      s2.scrollLeft = Math.max(0, WD.diff(cur.m.a, centerDay) * cur.p - s2.clientWidth / 2 + lw);
      keepL = s2.scrollLeft;
    }
  }
  // `top`: how far down to go as well
  function toDay(day, top) {
    const sc = host.querySelector('.tl-scroll');
    if (!sc || !cur) return;
    const x = WD.diff(cur.m.a, day) * cur.p,
      to = { left: Math.max(0, x - Math.min(260, sc.clientWidth * 0.3)), behavior: 'smooth' };
    if (top != null) to.top = top;
    sc.scrollTo(to);
    setTimeout(() => {
      keepL = sc.scrollLeft;
    }, 400);
  }
  const toToday = () => toDay(WD.today());
  // from the side bar: goes to a task or milestone, and lights it up for a moment
  function find(id) {
    const sp = spanOf(WSD.item(id));
    if (!host || !cur || !sp) return;
    const sc = host.querySelector('.tl-scroll'),
      i = cur.idx.get(id);
    if (i == null) return toast('The filter hides this one');
    toDay(sp.s, Math.max(0, i * RH - sc.clientHeight / 3));
    const bar = sc.querySelector(`.tl-bar[data-id="${CSS.escape(id)}"]`);
    if (!bar) return;
    bar.classList.add('found');
    setTimeout(() => bar.classList.remove('found'), 1600);
  }
  /* ---- a task without dates, dragged here from the side bar: it starts on that day ---- */
  // the days it gets: three for a task (as a new one has here), one for a milestone
  function dropDays(e) {
    const ref = host && WS.tab === 'timeline' && WS.canEdit() && WSB.held(),
      it = ref && WSD.item(ref.replace(/^item:/, '')),
      over = it && cur && e.target.closest && e.target.closest('.tl-scroll');
    if (!over || e.target.closest('.tl-list,.tl-corner')) return null;
    const r = host.querySelector('.tl-chart').getBoundingClientRect(),
      s = WD.add(cur.m.a, Math.floor((e.clientX - r.left) / cur.p));
    return { it, s, e: it.k === 'ms' ? s : WD.add(s, 2), y: e.clientY - r.top };
  }
  function dropGhost(d) {
    const chart = host && host.querySelector('.tl-chart');
    if (!chart) return;
    let g = chart.querySelector('.tl-gh2');
    if (!d) return g && g.remove();
    if (!g) {
      g = document.createElement('div');
      g.className = 'tl-gh2';
      chart.appendChild(g);
    }
    const at = Math.max(0, Math.min(cur.rows.length, Math.floor(d.y / RH)));
    g.style.left = xOf(d.s, cur.m.a, cur.p) + 'px';
    g.style.width = (WD.diff(d.s, d.e) + 1) * cur.p + 'px';
    g.style.top = at * RH + 7 + 'px';
    g.textContent = dateLbl(d.s);
  }
  document.addEventListener('dragover', (e) => {
    if (!WSB.held() || WS.tab !== 'timeline') return;
    const d = dropDays(e);
    dropGhost(d);
    if (!d) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', (e) => {
    const d = dropDays(e);
    if (!d) return;
    e.preventDefault();
    dropGhost(null);
    WSD.stop();
    commit(new Map([[d.it.id, d]]));
    toast(`"${d.it.title || 'Untitled'}" starts ${dateLbl(d.s)}`);
  });
  document.addEventListener('dragend', () => dropGhost(null));
  function render(h) {
    host = h;
    h.innerHTML =
      `<div class="ws-bar">` +
      `<h2>Timeline</h2>` +
      `<span class="ws-seg" role="group" aria-label="Zoom">` +
      `<button type="button" data-zoom="day">Days</button>` +
      `<button type="button" data-zoom="week">Weeks</button>` +
      `<button type="button" data-zoom="month">Months</button></span>` +
      `<button type="button" class="wsbtn" data-a="today">Today</button>` +
      `<span class="sp"></span>` +
      `<span class="ws-search">${wsIc('search', 15)}` +
      `<input type="search" data-a="q" placeholder="Search" ` +
      `value="${esc(WS.filter.q)}" aria-label="Search the timeline"></span>` +
      `<button type="button" class="wsbtn" data-a="filter">` +
      `${wsIc('filter', 15)}Filter<i class="ws-filtdot" hidden></i></button>` +
      `<button type="button" class="wsbtn" data-a="grp" title="Group the rows by status">` +
      `${wsIc('tasks', 15)}<span class="lbl">Group</span></button>` +
      `<button type="button" class="wsbtn" data-a="auto" ` +
      `title="When a task moves, the tasks that wait for it move too">${wsIc('dep', 15)}` +
      `<span class="lbl">Auto-shift</span>` +
      `</button>` +
      (WS.canEdit()
        ? `<button type="button" class="wsbtn pri" data-a="new">${wsIc('plus', 15)}` +
          `<span class="lbl">New task</span></button>`
        : '') +
      `</div><div class="tl-body"></div>`;
    keepL = null;
    lastA = null;
    draw();
  }
  return {
    render,
    find,
    reset() {
      drag = null;
      keepL = null;
      lastA = null;
    },
    update() {
      if (drag && drag.go) return;
      draw();
    },
    onShow() {
      draw();
    },
    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key.toLowerCase();
      if (k === 't') {
        toToday();
        return true;
      }
      if (k === 'd') {
        setZoom('day');
        return true;
      }
      if (k === 'w') {
        setZoom('week');
        return true;
      }
      if (k === 'm') {
        setZoom('month');
        return true;
      }
      if (k === 'n') {
        const t = WD.today();
        wsItemDialog(null, { k: 'task', start: t, due: WD.add(t, 3) });
        return true;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const sc = host && host.querySelector('.tl-scroll');
        if (sc) {
          sc.scrollBy({
            left: (e.key === 'ArrowLeft' ? -1 : 1) * 7 * cur.p * (zoom === 'month' ? 4 : 1),
            behavior: 'smooth',
          });
          setTimeout(() => {
            keepL = sc.scrollLeft;
          }, 400);
          return true;
        }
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
  };
})();
WS.register({
  id: 'timeline',
  render: WTL.render,
  update: WTL.update,
  onKey: WTL.onKey,
  reset: WTL.reset,
  onShow: WTL.onShow,
});
