/*
 * Stats: how far the group has come, on one page. The time left until the deadline, how long the
 * report is (in AAU normal pages of 2400 characters) and how it grew, the tasks done and still to
 * do, who wrote how much and when, milestones, and every project's size, figures, sources,
 * comments and saved versions.
 *
 * Tasks and milestones come from the workspace (WSD). Project sizes and what each person typed come
 * from the server (/api/stats). The settings (when work started, the deadline, which project is the
 * report, a page goal, and whether pages are normal pages or the AAU template's main text pages)
 * are the workspace's `stats` setting, shared with the whole team.
 *
 * The charts are drawn here as SVG; every chart has a hover tooltip and the numbers are also on the
 * page as text.
 */

const WST = (function () {
  const PAGE = 2400; // characters in an AAU normal page (spaces included)
  let st = null, // the server's answer
    stErr = '',
    stAt = 0, // when it was fetched
    stFor = null, // for which team ('' = your own)
    loading = false;
  const pages = (chars) => (chars || 0) / PAGE;
  const fmt1 = (n) => (Math.round(n * 10) / 10).toLocaleString();
  const fmtN = (n) => Math.round(n || 0).toLocaleString();
  const dayOfT = (t) => WD.fromDate(new Date(t));
  const nice = (d) =>
    new Date(WD.num(d) * 864e5).toLocaleDateString([], {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const hm = (mins) =>
    mins >= 60
      ? Math.floor(mins / 60) + ' h ' + (mins % 60 ? (mins % 60) + ' min' : '')
      : mins + ' min';
  const set = () => WSD.cfg().stats || {},
    setSet = (p) => WSD.setCfg({ stats: Object.assign({}, set(), p) });

  async function load(force) {
    const team = (proj && proj.team) || '';
    if (loading || (!force && st && stFor === team && Date.now() - stAt < 60e3)) return;
    loading = true;
    try {
      st = await api('GET', 'stats' + (team ? '?team=' + encodeURIComponent(team) : ''));
      stErr = '';
    } catch (e) {
      stErr = e.message || 'The numbers could not be loaded';
    }
    stFor = team;
    stAt = Date.now();
    loading = false;
    if (WS.tab === 'stats') WS.changed({ stats: 1 });
  }

  /* ---- what the page shows, worked out from the data ---- */
  // s: the stats settings, items: the workspace's tasks, milestones and events, got: the server's
  // answer (the phone's Stats page asks with those of a workspace that is not open)
  function facts(s = set(), items = WSD.items(), got = st) {
    const today = WD.today(),
      tasks = items.filter((i) => i.k === 'task'),
      ms = items.filter((i) => i.k === 'ms' && i.due),
      projects = (got && got.projects) || [],
      members = (got && got.members) || [];
    // the report: the chosen project, else the longest
    const report =
      projects.find((p) => codeIs(p, s.report)) ||
      projects.slice().sort((a, b) => b.chars - a.chars)[0] ||
      null;
    // the deadline: a milestone's day, or a date
    const dlMs = s.dlMs && ms.find((m) => m.id === s.dlMs);
    const deadline = dlMs ? WD.day(dlMs.due) : s.deadline || '';
    // when work started: as set, else the first sign of work
    const firsts = [
      ...tasks.map((t) => t.at && dayOfT(t.at)),
      ...members.flatMap((m) => Object.keys(m.days)),
      ...projects.flatMap((p) => Object.keys(p.sizes || {})),
    ].filter(Boolean);
    const start = s.start || (firsts.length ? firsts.sort()[0] : today);
    const done = tasks.filter((t) => t.done),
      open = tasks.filter((t) => !t.done),
      overdue = open.filter((t) => t.due && WD.day(t.due) < today),
      soon = open.filter(
        (t) => t.due && WD.day(t.due) >= today && WD.diff(today, WD.day(t.due)) < 7,
      );
    // writing per day, everyone together
    const perDay = {};
    for (const m of members)
      for (const [d, v] of Object.entries(m.days)) {
        const x = perDay[d] || (perDay[d] = [0, 0]);
        x[0] += v[0];
        x[1] += v[1];
      }
    const sumDays = (a, b) => {
      let c = 0,
        mi = 0;
      for (let d = a; d <= b; d = WD.add(d, 1)) {
        const v = perDay[d];
        if (v) {
          c += v[0];
          mi += v[1];
        }
      }
      return [c, mi];
    };
    const week = sumDays(WD.add(today, -6), today),
      lastWeek = sumDays(WD.add(today, -13), WD.add(today, -7));
    // days in a row (up to today, or yesterday if nobody wrote yet today) with writing
    let streak = 0;
    for (let d = perDay[today] ? today : WD.add(today, -1); perDay[d]; d = WD.add(d, -1)) streak++;
    return {
      s,
      today,
      tasks,
      ms,
      projects,
      members,
      report,
      deadline,
      dlMs,
      start,
      done,
      open,
      overdue,
      soon,
      perDay,
      week,
      lastWeek,
      streak,
    };
  }

  /* ---- charts ---- */
  const W = 640,
    PADL = 44,
    PADR = 16,
    PADT = 14,
    PADB = 26;
  // a tidy top for an axis, and its steps
  function ticks(max) {
    if (!(max > 0)) return { top: 1, step: 1 };
    const raw = max / 4,
      mag = Math.pow(10, Math.floor(Math.log10(raw))),
      step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw);
    return { top: Math.ceil(max / step) * step, step };
  }
  const short = (n) =>
    n >= 1e6 ? fmt1(n / 1e6) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : fmt1(n);
  // the frame of a chart over the days a..b: grid lines, the y axis and a few dates
  function frame(a, b, top, step, H, marks) {
    const n = Math.max(1, WD.diff(a, b)),
      x = (d) => PADL + ((W - PADL - PADR) * WD.diff(a, d)) / n,
      y = (v) => PADT + (H - PADT - PADB) * (1 - v / top);
    let g = '';
    for (let v = 0; v <= top + 1e-9; v += step)
      g +=
        `<line class="st-grid" x1="${PADL}" x2="${W - PADR}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="st-ax" x="${PADL - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`;
    // dates: the first, the last and a few between
    const k = Math.min(5, n);
    for (let i = 0; i <= k; i++) {
      const d = WD.add(a, Math.round((n * i) / k));
      g +=
        `<text class="st-ax" x="${x(d)}" y="${H - 6}" ` +
        `text-anchor="${i === 0 ? 'start' : i === k ? 'end' : 'middle'}">${esc(nice(d))}</text>`;
    }
    for (const m of marks || [])
      if (m.d >= a && m.d <= b)
        g +=
          `<line class="st-mark" x1="${x(m.d)}" x2="${x(m.d)}" y1="${PADT}" y2="${H - PADB}"/>` +
          `<text class="st-ml" x="${x(m.d) - 4}" y="${PADT + 10}" text-anchor="end">` +
          `${esc(m.t)}</text>`;
    return { g, x, y };
  }
  // lines over days. series: [{ name, cls, pts: [[day, value]], dash }]
  function lineChart(id, a, b, series, o = {}) {
    const H = 220,
      max = Math.max(o.min || 0, ...series.flatMap((s) => s.pts.map((p) => p[1]))),
      t = ticks(max * 1.05),
      f = frame(a, b, t.top, t.step, H, o.marks);
    let g = f.g;
    for (const h of o.hlines || [])
      g +=
        `<line class="st-goal" x1="${PADL}" x2="${W - PADR}" y1="${f.y(h.v)}" y2="${f.y(h.v)}"/>` +
        `<text class="st-ml" x="${PADL + 4}" y="${f.y(h.v) - 5}">${esc(h.t)}</text>`;
    for (const s of series) {
      if (!s.pts.length) continue;
      const d = s.pts.map((p, i) => (i ? 'L' : 'M') + f.x(p[0]) + ' ' + f.y(p[1])).join('');
      g += `<path class="st-line ${s.cls}${s.dash ? ' dash' : ''}" d="${d}"/>`;
      if (s.pts.length === 1 || s.end) {
        const p = s.pts[s.pts.length - 1];
        g += `<circle class="st-dot ${s.cls}" cx="${f.x(p[0])}" cy="${f.y(p[1])}" r="4"/>`;
      }
    }
    charts.set(id, { kind: 'line', a, b, series: series.filter((s) => !s.dash), x: f.x, o });
    return (
      `<svg class="st-svg" data-chart="${id}" viewBox="0 0 ${W} ${H}" role="img" ` +
      `aria-label="${esc(o.label || '')}">${g}` +
      `<line class="st-cross" x1="0" x2="0" y1="${PADT}" y2="${H - PADB}" hidden/></svg>`
    );
  }
  // stacked bars per day. rows: [{ d, parts: [value per series] }], series: [{ name, cls }]
  function barChart(id, a, b, rows, series, o = {}) {
    const H = 200,
      max = Math.max(1, ...rows.map((r) => r.parts.reduce((x, y) => x + y, 0))),
      t = ticks(max),
      f = frame(a, b, t.top, t.step, H),
      n = Math.max(1, WD.diff(a, b)),
      bw = Math.max(2, Math.min(18, ((W - PADL - PADR) / (n + 1)) * 0.7));
    let g = f.g;
    for (const r of rows) {
      let acc = 0;
      const cx = f.x(r.d);
      r.parts.forEach((v, i) => {
        if (!(v > 0)) return;
        const y0 = f.y(acc),
          y1 = f.y(acc + v);
        acc += v;
        // a 2px gap between stacked parts
        const h = Math.max(1, y0 - y1 - (acc > v ? 2 : 0));
        g +=
          `<rect class="st-bar ${series[i].cls}" x="${cx - bw / 2}" y="${y1}" width="${bw}" ` +
          `height="${h}" rx="${Math.min(3, bw / 3)}"/>`;
      });
    }
    charts.set(id, { kind: 'bars', a, b, rows, series, x: f.x, bw, o });
    return (
      `<svg class="st-svg" data-chart="${id}" viewBox="0 0 ${W} ${H}" role="img" ` +
      `aria-label="${esc(o.label || '')}">${g}</svg>`
    );
  }
  const charts = new Map();
  const legend = (series) =>
    `<div class="st-leg">` +
    series
      .map(
        (s) => `<span><i class="st-sw ${s.cls}${s.dash ? ' dash' : ''}"></i>${esc(s.name)}</span>`,
      )
      .join('') +
    `</div>`;
  // the tooltip: the day under the pointer, with every series' value
  function hover(host) {
    const tip = host.querySelector('.st-tip');
    host.querySelectorAll('svg[data-chart]').forEach((svg) => {
      const c = charts.get(svg.dataset.chart);
      if (!c) return;
      const cross = svg.querySelector('.st-cross');
      const move = (e) => {
        const r = svg.getBoundingClientRect();
        if (!r.width) return;
        const px = ((e.clientX - r.left) / r.width) * W,
          n = Math.max(1, WD.diff(c.a, c.b)),
          i = Math.round(((px - PADL) / (W - PADL - PADR)) * n);
        if (i < 0 || i > n) return out();
        const d = WD.add(c.a, i);
        let rows = [];
        if (c.kind === 'line')
          rows = c.series
            .map((s) => {
              // the value on that day: the last point on or before it
              let v = null;
              for (const p of s.pts) if (p[0] <= d) v = p[1];
              return v == null ? null : [s, v];
            })
            .filter(Boolean);
        else {
          const row = c.rows.find((x) => x.d === d);
          rows = row ? c.series.map((s, k) => [s, row.parts[k]]).filter((x) => x[1] > 0) : [];
        }
        if (cross) {
          cross.setAttribute('x1', c.x(d));
          cross.setAttribute('x2', c.x(d));
          cross.hidden = false;
        }
        tip.innerHTML =
          `<b>${esc(nice(d))}</b>` +
          (rows.length
            ? rows
                .map(
                  ([s, v]) =>
                    `<div><i class="st-sw ${s.cls}"></i>${esc(s.name)}` +
                    `<span>${esc((c.o.fmt || fmt1)(v))}</span></div>`,
                )
                .join('')
            : `<div class="st-dim">Nothing</div>`);
        tip.hidden = false;
        const hr = host.getBoundingClientRect();
        let left = e.clientX - hr.left + 14;
        if (left + 220 > hr.width) left = e.clientX - hr.left - 234;
        tip.style.left = left + 'px';
        tip.style.top = e.clientY - hr.top + host.scrollTop + 12 + 'px';
      };
      const out = () => {
        tip.hidden = true;
        if (cross) cross.hidden = true;
      };
      svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerleave', out);
    });
  }

  /* ---- the page ---- */
  const bar = (frac, cls) =>
    `<div class="st-meter"><i class="${cls || ''}" ` +
    `style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i></div>`;
  const tile = (label, big, sub, extra) =>
    `<div class="st-tile"><span class="st-tl">${label}</span><b class="st-big">${big}</b>` +
    `${extra || ''}<span class="st-sub">${sub || ''}</span></div>`;
  // The people series: one colour per member, in the team's order (never by rank). There are eight
  // colours: in a bigger team the eighth series is "Others", everyone past the seventh together.
  function people(F) {
    const list = F.members.map((m) => ({
      email: m.email,
      name: m.me ? m.name + ' (you)' : m.name,
      m,
    }));
    list.forEach(
      (p, i) => (p.cls = list.length <= 8 ? 'p' + (i + 1) : i < 7 ? 'p' + (i + 1) : 'px'),
    );
    if (list.length <= 8) return { list, series: list };
    const rest = list.slice(7);
    const days = {};
    for (const p of rest)
      for (const [d, v] of Object.entries(p.m.days)) {
        const x = days[d] || (days[d] = [0, 0]);
        x[0] += v[0];
        x[1] += v[1];
      }
    return {
      list,
      series: [...list.slice(0, 7), { name: rest.length + ' others', cls: 'px', m: { days } }],
    };
  }

  function render(host) {
    load();
    const keep = host.scrollTop;
    charts.clear();
    const F = facts(),
      can = WS.canEdit(),
      team = !!(proj && proj.team);
    let h = `<div class="st"><div class="st-head"><h2>Stats</h2>`;
    h +=
      `<span class="st-dim">${team ? 'The whole team' : 'Your own projects and tasks'}` +
      ` · since ${esc(nice(F.start))}</span>` +
      (can
        ? `<button class="wsbtn" data-st="settings">${wsIc('calendar', 15)} ` +
          `Deadline and goal…</button>`
        : '') +
      `</div>`;
    if (stErr) h += `<p class="st-err">${esc(stErr)}</p>`;

    /* tiles */
    const dl = F.deadline,
      left = dl ? WD.diff(F.today, dl) : null,
      span = dl ? Math.max(1, WD.diff(F.start, dl)) : 0,
      used = dl ? Math.max(0, Math.min(1, WD.diff(F.start, F.today) / span)) : 0;
    const dlTile = dl
      ? tile(
          'Deadline',
          left > 1
            ? left + ' days left'
            : left === 1
              ? '1 day left'
              : left === 0
                ? 'Today'
                : -left + (left === -1 ? ' day ago' : ' days ago'),
          `${esc(F.dlMs ? F.dlMs.title || 'Milestone' : 'Deadline')}: ${esc(nice(dl))} · ` +
            `${Math.round(used * 100)}% of the time used`,
          bar(used, left < 7 ? 'warn' : ''),
        )
      : tile(
          'Deadline',
          'Not set',
          can ? `<button class="link" data-st="settings">Set a deadline</button>` : 'None set yet',
        );
    // Pages are normal pages (from the text), or the main text pages of the AAU template: those
    // are counted from the preview, so they are known once the report was open in this browser
    const R = F.report,
      goal = +F.s.goal || 0,
      main = F.s.count === 'main',
      mp = main && R ? mainPagesOf(R.code) : null,
      rp = !R ? 0 : main ? (mp ? mp.n : 0) : pages(R.chars);
    const repTile = !R
      ? tile(
          'Report',
          st ? 'No project yet' : '…',
          st ? 'Make a project to see it here' : 'Loading',
        )
      : main && !mp
        ? tile(
            'Report',
            'Not counted yet',
            `Open ${esc(R.title)} and let it compile to count its main text pages ` +
              `(AAU template)`,
          )
        : tile(
            'Report',
            main ? fmtN(rp) + ' main text pages' : fmt1(rp) + ' normal pages',
            `${esc(R.title)} · ${fmtN(R.words)} words` +
              (goal ? ` · goal ${fmtN(goal)} pages` : '') +
              (main && mp.d !== new Date().toISOString().slice(0, 10)
                ? ` · counted ${esc(nice(mp.d))}`
                : ''),
            goal ? bar(rp / goal) : '',
          );
    const nT = F.tasks.length;
    const taskTile = tile(
      'Tasks',
      `${F.done.length} of ${nT} done`,
      (F.overdue.length
        ? `<span class="st-bad">${wsIc('alert', 13)} ${F.overdue.length} overdue</span> · `
        : '') + `${F.soon.length} due this week`,
      bar(nT ? F.done.length / nT : 0, 'good'),
    );
    const dWeek = F.lastWeek[1] ? (F.week[1] - F.lastWeek[1]) / F.lastWeek[1] : null;
    const weekTile = tile(
      'Writing this week',
      F.week[1] ? hm(F.week[1]) : 'None yet',
      `${fmtN(F.week[0])} characters typed` +
        (dWeek != null
          ? ` · ${dWeek >= 0 ? '+' : '−'}${Math.abs(Math.round(dWeek * 100))}% on last week`
          : '') +
        (F.streak > 1 ? ` · ${F.streak} days in a row` : ''),
    );
    h += `<div class="st-tiles">${dlTile}${repTile}${taskTile}${weekTile}</div>`;

    /* pace: what it takes to reach the goal by the deadline */
    // (how fast it grows is only known in normal pages, from the text kept each day)
    if (R && goal && dl && left > 0 && (!main || mp)) {
      const sz = Object.entries(R.sizes || {}).sort(),
        back = sz.filter(([d]) => d <= WD.add(F.today, -14)).pop() || sz[0],
        perDayNow =
          !main && back && back[0] < F.today
            ? (rp - pages(back[1][0])) / WD.diff(back[0], F.today)
            : null,
        need = Math.max(0, goal - rp) / left;
      h +=
        `<div class="st-pace">${wsIc('flag', 16)}<div>` +
        (rp >= goal
          ? `<b>The page goal is reached.</b> ${fmt1(rp)} of ${fmtN(goal)} pages.`
          : `<b>${fmt1(need)} pages a day</b> to reach ${fmtN(goal)} pages by ${esc(nice(dl))}.`) +
        (perDayNow != null
          ? ` Lately: ${fmt1(Math.max(0, perDayNow))} a day` +
            (perDayNow > 0 && rp < goal
              ? ` (at that pace, ${fmtN(goal)} pages on ` +
                `${esc(nice(WD.add(F.today, Math.ceil((goal - rp) / perDayNow))))}).`
              : '.')
          : main
            ? ''
            : ' How fast it grows shows here after a few days.') +
        `</div></div>`;
    }

    /* the report's length over time */
    const a0 = F.start < WD.add(F.today, -365) ? WD.add(F.today, -365) : F.start,
      bEnd = dl && dl > F.today && WD.diff(F.today, dl) < 120 ? dl : F.today;
    const marks = dl ? [{ d: dl, t: 'Deadline' }] : [];
    if (R) {
      const pts = Object.entries(R.sizes || {})
        .sort()
        .filter(([d]) => d >= a0)
        .map(([d, v]) => [d, pages(v[0])]);
      const ser = [{ name: R.title, cls: 's1', pts, end: 1 }];
      h +=
        `<section class="st-card"><h3>How long the report is</h3>` +
        `<p class="st-cap">Normal pages (2400 characters with spaces) of ${esc(R.title)}, ` +
        `written down each day somebody looks at Stats.</p>` +
        lineChart(
          'size',
          a0 < (pts[0] || [F.today])[0] ? a0 : (pts[0] || [F.today])[0],
          bEnd,
          ser,
          {
            marks,
            // a goal in main text pages is not on this scale
            hlines: goal && !main ? [{ v: goal, t: 'Goal: ' + fmtN(goal) + ' pages' }] : [],
            min: main ? 0 : goal,
            label: 'The report in normal pages over time',
            fmt: (v) => fmt1(v) + ' pages',
          },
        ) +
        (pts.length < 2
          ? `<p class="st-cap">The line starts today and grows as the days go by.</p>`
          : '') +
        `</section>`;
    }

    /* tasks over time (a burn-up) */
    if (nT) {
      const all = [],
        dn = [];
      const at = F.tasks.map((t) => (t.at ? dayOfT(t.at) : a0)).sort(),
        dt = F.done.map((t) => dayOfT(t.done)).sort();
      const ta = at[0] < a0 ? at[0] : a0;
      for (let d = ta, i = 0, j = 0; d <= F.today; d = WD.add(d, 1)) {
        while (i < at.length && at[i] <= d) i++;
        while (j < dt.length && dt[j] <= d) j++;
        all.push([d, i]);
        dn.push([d, j]);
      }
      const ser = [
        { name: 'All tasks', cls: 's1', pts: all, end: 1 },
        { name: 'Done', cls: 's3', pts: dn, end: 1 },
      ];
      h +=
        `<section class="st-card"><h3>Tasks over time</h3>` +
        `<p class="st-cap">How many tasks there were, and how many were done. The gap between ` +
        `the lines is what is left to do.</p>` +
        legend(ser) +
        lineChart('tasks', ta, bEnd, ser, {
          marks,
          label: 'Tasks and done tasks over time',
          fmt: (v) => fmtN(v) + (v === 1 ? ' task' : ' tasks'),
        }) +
        `</section>`;
    }

    /* writing per day, per person */
    const PP = people(F),
      P = PP.series;
    if (F.members.length) {
      const a1 = WD.add(F.today, -55) > F.start ? WD.add(F.today, -55) : F.start,
        rows = [];
      for (let d = a1; d <= F.today; d = WD.add(d, 1))
        rows.push({ d, parts: P.map((p) => (p.m.days[d] || [0, 0])[1] || 0) });
      h +=
        `<section class="st-card"><h3>Time spent writing, per day</h3>` +
        `<p class="st-cap">Minutes of typing in ${team ? "the team's" : 'your'} projects` +
        `${team ? ', per person' : ''}, the last ${WD.diff(a1, F.today) + 1} days.</p>` +
        (P.length > 1 ? legend(P) : '') +
        barChart('write', a1, F.today, rows, P, {
          label: 'Minutes of writing per day',
          fmt: (v) => hm(v),
        }) +
        `</section>`;
    }

    /* who did what */
    if (team && PP.list.length) {
      const per = PP.list.map((p) => {
        let c = 0,
          mi = 0;
        for (const v of Object.values(p.m.days)) {
          c += v[0];
          mi += v[1];
        }
        return {
          p,
          chars: c,
          mins: mi,
          done: F.done.filter((t) => (t.who || []).includes(p.email)).length,
          open: F.open.filter((t) => (t.who || []).includes(p.email)).length,
        };
      });
      const top = (k) => Math.max(1, ...per.map((x) => x[k]));
      const col = (x, k, txt) =>
        `<td><div class="st-hb"><i class="${x.p.cls}" style="width:${(x[k] / top(k)) * 100}%">` +
        `</i></div><span>${txt}</span></td>`;
      h +=
        `<section class="st-card"><h3>Who did what</h3>` +
        `<p class="st-cap">Since ${esc(nice(F.start))}. Writing counts typing in the team's ` +
        `projects; tasks count the ones a person is assigned to.</p>` +
        `<table class="st-tab"><thead><tr><th>Person</th><th>Time writing</th>` +
        `<th>Characters typed</th><th>Tasks done</th><th>Tasks to do</th></tr></thead><tbody>` +
        per
          .map(
            (x) =>
              `<tr><td class="st-who">${wsAvatar(x.p.email, 22)}<i class="st-sw ${x.p.cls}"></i>` +
              `${esc(x.p.name)}</td>` +
              col(x, 'mins', esc(hm(x.mins))) +
              col(x, 'chars', fmtN(x.chars)) +
              col(x, 'done', fmtN(x.done)) +
              col(x, 'open', fmtN(x.open)) +
              `</tr>`,
          )
          .join('') +
        `</tbody></table></section>`;
    }

    /* tasks: where they are, priority, tags */
    if (nT) {
      const cols = WSD.cfg().cols,
        tags = WSD.cfg().tags;
      const rowsOf = (list) => {
        const m = Math.max(1, ...list.map((x) => x.n));
        return list
          .map(
            (x) =>
              `<div class="st-row"><span class="st-rn">` +
              (x.dot != null ? `<i class="ws-dot ws-tone" style="${wsTone(x.dot)}"></i>` : '') +
              `${esc(x.t)}</span><div class="st-hb"><i class="${x.cls || 's1'}" ` +
              `style="width:${(x.n / m) * 100}%"></i></div>` +
              `<span class="st-rv">${fmtN(x.n)}</span></div>`,
          )
          .join('');
      };
      const byCol = cols.map((c) => ({
        t: c.n,
        dot: c.h,
        n: F.tasks.filter((t) => WSD.colOf(t).id === c.id).length,
      }));
      const byPri = [3, 2, 1, 0].map((p) => ({
        t: p ? WSL.PRI[p] || 'Priority ' + p : 'No priority',
        n: F.open.filter((t) => (t.pri | 0) === p).length,
      }));
      const byTag = tags
        .map((t) => ({
          t: t.n,
          dot: t.h,
          n: F.open.filter((x) => (x.tags || []).includes(t.id)).length,
        }))
        .filter((x) => x.n)
        .sort((a, b) => b.n - a.n)
        .slice(0, 8);
      h +=
        `<section class="st-card st-three">` +
        `<div><h3>Where the tasks are</h3>${rowsOf(byCol)}</div>` +
        `<div><h3>Tasks to do, by priority</h3>${rowsOf(byPri)}</div>` +
        `<div><h3>Tasks to do, by tag</h3>` +
        (byTag.length ? rowsOf(byTag) : `<p class="st-cap">No tags on tasks to do.</p>`) +
        `</div></section>`;
    }

    /* milestones */
    if (F.ms.length) {
      const ms = F.ms.slice().sort((a, b) => (a.due < b.due ? -1 : 1));
      h +=
        `<section class="st-card"><h3>Milestones</h3><div class="st-ms">` +
        ms
          .map((m) => {
            const d = WD.day(m.due),
              k = WD.diff(F.today, d),
              when = m.done
                ? 'Done'
                : k > 0
                  ? 'in ' + k + (k === 1 ? ' day' : ' days')
                  : k === 0
                    ? 'today'
                    : -k + (k === -1 ? ' day ago' : ' days ago');
            return (
              `<div class="st-m${m.done ? ' done' : k < 0 ? ' late' : ''}">` +
              `${wsIc(m.done ? 'check' : 'flag', 14)}<b>${esc(m.title || 'Milestone')}</b>` +
              `<span>${esc(nice(d))} · ${esc(when)}</span></div>`
            );
          })
          .join('') +
        `</div></section>`;
    }

    /* the projects */
    if (F.projects.length) {
      const ps = F.projects.slice().sort((a, b) => b.chars - a.chars);
      const lastV = (p) => (p.versions || []).filter((d) => d > WD.add(F.today, -7)).length;
      h +=
        `<section class="st-card"><h3>Projects</h3>` +
        `<p class="st-cap">Sources are the entries in .bib files; versions are the ones saved in ` +
        `the version history.</p><div class="st-scroll"><table class="st-tab st-proj"><thead><tr>` +
        `<th>Project</th><th>Normal pages</th><th>Words</th><th>Headings</th><th>Figures</th>` +
        `<th>Tables</th><th>Sources</th><th>Open comments</th><th>Versions</th>` +
        `<th>Last edited</th></tr></thead><tbody>` +
        ps
          .map(
            (p) =>
              `<tr><td><button class="link" data-st="open" data-c="${esc(p.code)}">` +
              `${esc(p.title)}</button>` +
              (R && p.code === R.code ? ' <span class="st-tag">Report</span>' : '') +
              `</td><td>${fmt1(pages(p.chars))}</td><td>${fmtN(p.words)}</td>` +
              `<td>${fmtN(p.headings)}</td>` +
              `<td>${fmtN(p.figures)}</td><td>${fmtN(p.tables)}</td><td>${fmtN(p.sources)}</td>` +
              `<td>${fmtN(p.comments)}` +
              (p.resolved ? ` <span class="st-dim">(${fmtN(p.resolved)} resolved)</span>` : '') +
              `</td><td>${fmtN((p.versions || []).length)}` +
              (lastV(p) ? ` <span class="st-dim">(${lastV(p)} this week)</span>` : '') +
              `</td>` +
              `<td>${p.updated ? esc(new Date(p.updated).toLocaleDateString()) : ''}</td></tr>`,
          )
          .join('') +
        `</tbody></table></div></section>`;
    }

    /* which days of the week the group writes */
    if (Object.keys(F.perDay).length) {
      const dw = [0, 0, 0, 0, 0, 0, 0];
      for (const [d, v] of Object.entries(F.perDay)) dw[WD.dow(d)] += v[1];
      const m = Math.max(1, ...dw),
        names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      h +=
        `<section class="st-card"><h3>Which days get written on</h3>` +
        `<p class="st-cap">Time spent writing on each day of the week, all of it together.</p>` +
        `<div class="st-wk">` +
        dw
          .map(
            (v, i) =>
              `<div title="${esc(names[i] + ': ' + hm(v))}">` +
              `<span class="st-rv">${esc(v ? hm(v) : '–')}</span>` +
              `<div class="st-vb"><i class="s1" style="height:${(v / m) * 100}%"></i></div>` +
              `<span>${names[i]}</span></div>`,
          )
          .join('') +
        `</div></section>`;
    }

    if (!st && !stErr) h += `<p class="st-dim">Loading the numbers…</p>`;
    h += `<div class="st-tip" hidden></div></div>`;
    host.innerHTML = h;
    host.scrollTop = keep;
    if (typeof fillAvatars === 'function') fillAvatars(host);
    hover(host);
  }

  async function settings() {
    const s = set(),
      F = facts(),
      ms = F.ms.slice().sort((a, b) => (a.due < b.due ? -1 : 1));
    const v = await modal((box, done) => {
      box.innerHTML =
        `<b>Deadline and goal</b>` +
        `<p class="mm">Everyone in ${proj && proj.team ? 'the team' : 'your workspace'} ` +
        `sees these.</p>` +
        `<label class="st-f"><span>Deadline</span><select data-f="dlk">` +
        `<option value="">No deadline</option><option value="date">A date</option>` +
        ms
          .map(
            (m) =>
              `<option value="ms:${esc(m.id)}"${s.dlMs === m.id ? ' selected' : ''}>Milestone: ` +
              `${esc(m.title || 'Milestone')} (${esc(nice(WD.day(m.due)))})</option>`,
          )
          .join('') +
        `</select><input type="date" data-f="deadline" value="${esc(s.deadline || '')}"></label>` +
        `<label class="st-f"><span>Work started</span><input type="date" data-f="start" ` +
        `value="${esc(s.start || '')}"><small>Empty: the first task or the first writing ` +
        `(${esc(nice(F.start))}).</small></label>` +
        `<label class="st-f"><span>The report</span><select data-f="report">` +
        `<option value="">The longest project</option>` +
        F.projects
          .map(
            (p) =>
              `<option value="${esc(p.code)}"${codeIs(p, s.report) ? ' selected' : ''}>` +
              `${esc(p.title)}</option>`,
          )
          .join('') +
        `</select></label>` +
        `<label class="st-f"><span>Count pages as</span><select data-f="count">` +
        `<option value="">Normal pages (2400 characters)</option>` +
        `<option value="main"${s.count === 'main' ? ' selected' : ''}>Main text pages ` +
        `(AAU template)</option></select><small>Main text pages: the pages numbered 1, 2, 3 …, ` +
        `without the front pages, references and appendix. They are counted from the preview, ` +
        `so open the report once to count them.</small></label>` +
        `<label class="st-f"><span>Page goal</span><input type="number" min="0" ` +
        `max="2000" step="1" data-f="goal" value="${esc(s.goal || '')}" ` +
        `placeholder="For example 80">` +
        `</label>` +
        `<div class="row"><span style="flex:1"></span><button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok">Save</button></div>`;
      const q = (f) => box.querySelector(`[data-f=${f}]`),
        kind = q('dlk');
      kind.value =
        s.dlMs && ms.some((m) => m.id === s.dlMs) ? 'ms:' + s.dlMs : s.deadline ? 'date' : '';
      const sync = () => (q('deadline').hidden = kind.value !== 'date');
      kind.addEventListener('change', sync);
      sync();
      box.querySelector('[data-r=x]').onclick = () => done(null);
      box.querySelector('[data-r=ok]').onclick = () =>
        done({
          dlMs: kind.value.startsWith('ms:') ? kind.value.slice(3) : null,
          deadline:
            kind.value === 'date' && WD.validDay(q('deadline').value) ? q('deadline').value : null,
          start: WD.validDay(q('start').value) ? q('start').value : null,
          report: q('report').value || null,
          goal: Math.max(0, Math.min(2000, Math.round(+q('goal').value || 0))) || null,
          count: q('count').value === 'main' ? 'main' : null,
        });
    });
    if (!v) return;
    const nu = Object.assign({}, s, v);
    for (const k in nu) if (nu[k] == null) delete nu[k];
    WSD.setCfg({ stats: nu });
  }

  return {
    render,
    update: (c, host) => render(host),
    onShow: () => load(),
    click(e) {
      const b = e.target.closest('[data-st]');
      if (!b) return false;
      if (b.dataset.st === 'settings') settings();
      else if (b.dataset.st === 'open')
        openProject(b.dataset.c).catch((x) =>
          toast(x.message || 'That project could not be opened'),
        );
      return true;
    },
    facts,
    fmt: { pages, fmt1, fmtN, nice, hm },
    // for tests
    _facts: facts,
    _set: (x) => {
      st = x;
      stAt = Date.now();
      stFor = (proj && proj.team) || '';
    },
  };
})();
WS.register({ id: 'stats', render: WST.render, update: WST.update, onShow: WST.onShow });
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('.wsv[data-v="stats"]')) WST.click(e);
});
