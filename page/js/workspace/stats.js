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

  /* ---- the page, part by part ---- */

  // What several parts of the page need: the facts (F), and what follows from them.
  function view(F) {
    // Pages are normal pages (from the text), or the main text pages of the AAU template: those
    // are counted from the preview, so they are known once the report was open in this browser
    const R = F.report, // the project that is the report, if there is one
      main = F.s.count === 'main',
      counted = main && R ? mainPagesOf(R.code) : null,
      dl = F.deadline,
      yearAgo = WD.add(F.today, -365);
    return {
      F,
      R,
      main,
      counted, // the main text pages: { n, d } (how many, and the day they were counted)
      goal: +F.s.goal || 0,
      length: !R ? 0 : main ? (counted ? counted.n : 0) : pages(R.chars), // of the report, in pages
      can: WS.canEdit(),
      team: !!(proj && proj.team),
      dl,
      left: dl ? WD.diff(F.today, dl) : null, // days until the deadline
      // the days the charts go from and to (a deadline that is far away would squeeze them)
      from: F.start < yearAgo ? yearAgo : F.start,
      to: dl && dl > F.today && WD.diff(F.today, dl) < 120 ? dl : F.today,
      marks: dl ? [{ d: dl, t: 'Deadline' }] : [],
    };
  }
  // "in 3 days", "today", "1 day ago"
  const inDays = (k) => {
    if (k === 0) return 'today';
    const n = Math.abs(k) + (Math.abs(k) === 1 ? ' day' : ' days');
    return k > 0 ? 'in ' + n : n + ' ago';
  };
  const card = (title, cap, inside, cls = '') =>
    `<section class="st-card${cls}"><h3>${title}</h3><p class="st-cap">${cap}</p>` +
    `${inside}</section>`;

  function deadlineTile({ F, can, dl, left }) {
    if (!dl)
      return tile(
        'Deadline',
        'Not set',
        can ? `<button class="link" data-st="settings">Set a deadline</button>` : 'None set yet',
      );
    const all = Math.max(1, WD.diff(F.start, dl)),
      used = Math.max(0, Math.min(1, WD.diff(F.start, F.today) / all));
    let when = left + (left === 1 ? ' day left' : ' days left');
    if (left === 0) when = 'Today';
    if (left < 0) when = inDays(left);
    return tile(
      'Deadline',
      when,
      `${esc(F.dlMs ? F.dlMs.title || 'Milestone' : 'Deadline')}: ${esc(nice(dl))} · ` +
        `${Math.round(used * 100)}% of the time used`,
      bar(used, left < 7 ? 'warn' : ''),
    );
  }
  function reportTile({ R, main, counted, goal, length }) {
    if (!R)
      return st
        ? tile('Report', 'No project yet', 'Make a project to see it here')
        : tile('Report', '…', 'Loading');
    if (main && !counted)
      return tile(
        'Report',
        'Not counted yet',
        `Open ${esc(R.title)} and let it compile to count its main text pages (AAU template)`,
      );
    const old = main && counted.d !== new Date().toISOString().slice(0, 10);
    return tile(
      'Report',
      main ? fmtN(length) + ' main text pages' : fmt1(length) + ' normal pages',
      `${esc(R.title)} · ${fmtN(R.words)} words` +
        (goal ? ` · goal ${fmtN(goal)} pages` : '') +
        (old ? ` · counted ${esc(nice(counted.d))}` : ''),
      goal ? bar(length / goal) : '',
    );
  }
  function tasksTile({ F }) {
    const n = F.tasks.length;
    return tile(
      'Tasks',
      `${F.done.length} of ${n} done`,
      (F.overdue.length
        ? `<span class="st-bad">${wsIc('alert', 13)} ${F.overdue.length} overdue</span> · `
        : '') + `${F.soon.length} due this week`,
      bar(n ? F.done.length / n : 0, 'good'),
    );
  }
  function weekTile({ F }) {
    const [chars, mins] = F.week,
      before = F.lastWeek[1],
      more = before ? (mins - before) / before : null;
    return tile(
      'Writing this week',
      mins ? hm(mins) : 'None yet',
      `${fmtN(chars)} characters typed` +
        (more != null
          ? ` · ${more >= 0 ? '+' : '−'}${Math.abs(Math.round(more * 100))}% on last week`
          : '') +
        (F.streak > 1 ? ` · ${F.streak} days in a row` : ''),
    );
  }

  // what it takes to reach the page goal by the deadline
  function pace({ F, R, main, counted, goal, length, dl, left }) {
    if (!R || !goal || !dl || left <= 0 || (main && !counted)) return '';
    // how fast it grew in the last two weeks (only known in normal pages, from the text kept each
    // day)
    const kept = Object.entries(R.sizes || {}).sort(),
      back = kept.filter(([d]) => d <= WD.add(F.today, -14)).pop() || kept[0],
      perDay =
        !main && back && back[0] < F.today
          ? (length - pages(back[1][0])) / WD.diff(back[0], F.today)
          : null,
      need = Math.max(0, goal - length) / left;
    let lately = main ? '' : ' How fast it grows shows here after a few days.';
    if (perDay != null) {
      lately = ` Lately: ${fmt1(Math.max(0, perDay))} a day`;
      if (perDay > 0 && length < goal) {
        const day = WD.add(F.today, Math.ceil((goal - length) / perDay));
        lately += ` (at that pace, ${fmtN(goal)} pages on ${esc(nice(day))}).`;
      } else lately += '.';
    }
    return (
      `<div class="st-pace">${wsIc('flag', 16)}<div>` +
      (length >= goal
        ? `<b>The page goal is reached.</b> ${fmt1(length)} of ${fmtN(goal)} pages.`
        : `<b>${fmt1(need)} pages a day</b> to reach ${fmtN(goal)} pages by ${esc(nice(dl))}.`) +
      `${lately}</div></div>`
    );
  }

  function lengthCard({ F, R, main, goal, from, to, marks }) {
    if (!R) return '';
    const pts = Object.entries(R.sizes || {})
        .sort()
        .filter(([d]) => d >= from)
        .map(([d, v]) => [d, pages(v[0])]),
      first = (pts[0] || [F.today])[0];
    return card(
      'How long the report is',
      `Normal pages (2400 characters with spaces) of ${esc(R.title)}, ` +
        `written down each day somebody looks at Stats.`,
      lineChart(
        'size',
        from < first ? from : first,
        to,
        [{ name: R.title, cls: 's1', pts, end: 1 }],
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
          : ''),
    );
  }

  // all tasks and done tasks over time (a burn-up chart)
  function tasksCard({ F, from, to, marks }) {
    if (!F.tasks.length) return '';
    const made = F.tasks.map((t) => (t.at ? dayOfT(t.at) : from)).sort(),
      done = F.done.map((t) => dayOfT(t.done)).sort(),
      first = made[0] < from ? made[0] : from,
      all = [],
      ready = [];
    for (let d = first, i = 0, j = 0; d <= F.today; d = WD.add(d, 1)) {
      while (i < made.length && made[i] <= d) i++;
      while (j < done.length && done[j] <= d) j++;
      all.push([d, i]);
      ready.push([d, j]);
    }
    const series = [
      { name: 'All tasks', cls: 's1', pts: all, end: 1 },
      { name: 'Done', cls: 's3', pts: ready, end: 1 },
    ];
    return card(
      'Tasks over time',
      `How many tasks there were, and how many were done. The gap between ` +
        `the lines is what is left to do.`,
      legend(series) +
        lineChart('tasks', first, to, series, {
          marks,
          label: 'Tasks and done tasks over time',
          fmt: (v) => fmtN(v) + (v === 1 ? ' task' : ' tasks'),
        }),
    );
  }

  // minutes of writing per day, per person
  function writingCard({ F, team }, series) {
    if (!F.members.length) return '';
    const from = WD.add(F.today, -55) > F.start ? WD.add(F.today, -55) : F.start,
      rows = [];
    for (let d = from; d <= F.today; d = WD.add(d, 1))
      rows.push({ d, parts: series.map((p) => (p.m.days[d] || [0, 0])[1] || 0) });
    return card(
      'Time spent writing, per day',
      `Minutes of typing in ${team ? "the team's" : 'your'} projects` +
        `${team ? ', per person' : ''}, the last ${WD.diff(from, F.today) + 1} days.`,
      (series.length > 1 ? legend(series) : '') +
        barChart('write', from, F.today, rows, series, {
          label: 'Minutes of writing per day',
          fmt: (v) => hm(v),
        }),
    );
  }

  function whoCard({ F, team }, list) {
    if (!team || !list.length) return '';
    const of = (tasks, p) => tasks.filter((t) => (t.who || []).includes(p.email)).length,
      sum = (p, k) => Object.values(p.m.days).reduce((n, v) => n + v[k], 0);
    const per = list.map((p) => ({
      p,
      chars: sum(p, 0),
      mins: sum(p, 1),
      done: of(F.done, p),
      open: of(F.open, p),
    }));
    const col = (x, k, txt) => {
      const top = Math.max(1, ...per.map((y) => y[k]));
      return (
        `<td><div class="st-hb"><i class="${x.p.cls}" style="width:${(x[k] / top) * 100}%">` +
        `</i></div><span>${txt}</span></td>`
      );
    };
    const row = (x) =>
      `<tr><td class="st-who">${wsAvatar(x.p.email, 22)}<i class="st-sw ${x.p.cls}"></i>` +
      `${esc(x.p.name)}</td>` +
      col(x, 'mins', esc(hm(x.mins))) +
      col(x, 'chars', fmtN(x.chars)) +
      col(x, 'done', fmtN(x.done)) +
      col(x, 'open', fmtN(x.open)) +
      `</tr>`;
    return card(
      'Who did what',
      `Since ${esc(nice(F.start))}. Writing counts typing in the team's ` +
        `projects; tasks count the ones a person is assigned to.`,
      `<table class="st-tab"><thead><tr><th>Person</th><th>Time writing</th>` +
        `<th>Characters typed</th><th>Tasks done</th><th>Tasks to do</th></tr></thead><tbody>` +
        `${per.map(row).join('')}</tbody></table>`,
    );
  }

  // a bar for each of `list`: { t: name, n: number, dot: colour }
  function countRows(list) {
    const top = Math.max(1, ...list.map((x) => x.n));
    return list
      .map(
        (x) =>
          `<div class="st-row"><span class="st-rn">` +
          (x.dot != null ? `<i class="ws-dot ws-tone" style="${wsTone(x.dot)}"></i>` : '') +
          `${esc(x.t)}</span><div class="st-hb"><i class="s1" ` +
          `style="width:${(x.n / top) * 100}%"></i></div>` +
          `<span class="st-rv">${fmtN(x.n)}</span></div>`,
      )
      .join('');
  }
  // the tasks per column, and those still to do per priority and tag
  function countsCard({ F }) {
    if (!F.tasks.length) return '';
    const { cols, tags } = WSD.cfg(),
      open = (test) => F.open.filter(test).length;
    const byCol = cols.map((c) => ({
      t: c.n,
      dot: c.h,
      n: F.tasks.filter((t) => WSD.colOf(t).id === c.id).length,
    }));
    const byPri = [3, 2, 1, 0].map((p) => ({
      t: p ? WSL.PRI[p] || 'Priority ' + p : 'No priority',
      n: open((t) => (t.pri | 0) === p),
    }));
    const byTag = tags
      .map((g) => ({ t: g.n, dot: g.h, n: open((t) => (t.tags || []).includes(g.id)) }))
      .filter((x) => x.n)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8);
    return (
      `<section class="st-card st-three">` +
      `<div><h3>Where the tasks are</h3>${countRows(byCol)}</div>` +
      `<div><h3>Tasks to do, by priority</h3>${countRows(byPri)}</div>` +
      `<div><h3>Tasks to do, by tag</h3>` +
      (byTag.length ? countRows(byTag) : `<p class="st-cap">No tags on tasks to do.</p>`) +
      `</div></section>`
    );
  }

  function milestonesCard({ F }) {
    if (!F.ms.length) return '';
    const row = (m) => {
      const d = WD.day(m.due),
        k = WD.diff(F.today, d);
      return (
        `<div class="st-m${m.done ? ' done' : k < 0 ? ' late' : ''}">` +
        `${wsIc(m.done ? 'check' : 'flag', 14)}<b>${esc(m.title || 'Milestone')}</b>` +
        `<span>${esc(nice(d))} · ${m.done ? 'Done' : inDays(k)}</span></div>`
      );
    };
    return (
      `<section class="st-card"><h3>Milestones</h3><div class="st-ms">` +
      `${byDue(F.ms).map(row).join('')}</div></section>`
    );
  }
  const byDue = (ms) => ms.slice().sort((a, b) => (a.due < b.due ? -1 : 1));

  function projectsCard({ F, R }) {
    if (!F.projects.length) return '';
    const weekAgo = WD.add(F.today, -7),
      dim = (n, what) => (n ? ` <span class="st-dim">(${fmtN(n)} ${what})</span>` : '');
    const row = (p) => {
      const saved = p.versions || [];
      return (
        `<tr><td><button class="link" data-st="open" data-c="${esc(p.code)}">` +
        `${esc(p.title)}</button>` +
        (R && p.code === R.code ? ' <span class="st-tag">Report</span>' : '') +
        `</td><td>${fmt1(pages(p.chars))}</td>` +
        [p.words, p.headings, p.figures, p.tables, p.sources]
          .map((n) => `<td>${fmtN(n)}</td>`)
          .join('') +
        `<td>${fmtN(p.comments)}${dim(p.resolved, 'resolved')}</td>` +
        `<td>${fmtN(saved.length)}` +
        `${dim(saved.filter((d) => d > weekAgo).length, 'this week')}</td>` +
        `<td>${p.updated ? esc(new Date(p.updated).toLocaleDateString()) : ''}</td></tr>`
      );
    };
    const heads = [
      ...['Project', 'Normal pages', 'Words', 'Headings', 'Figures', 'Tables', 'Sources'],
      ...['Open comments', 'Versions', 'Last edited'],
    ];
    return card(
      'Projects',
      `Sources are the entries in .bib files; versions are the ones saved in ` +
        `the version history.`,
      `<div class="st-scroll"><table class="st-tab st-proj"><thead><tr>` +
        heads.map((x) => `<th>${x}</th>`).join('') +
        `</tr></thead><tbody>` +
        F.projects
          .slice()
          .sort((a, b) => b.chars - a.chars)
          .map(row)
          .join('') +
        `</tbody></table></div>`,
    );
  }

  // which days of the week the group writes
  function weekdaysCard({ F }) {
    const days = Object.entries(F.perDay);
    if (!days.length) return '';
    const mins = [0, 0, 0, 0, 0, 0, 0];
    for (const [d, v] of days) mins[WD.dow(d)] += v[1];
    const top = Math.max(1, ...mins);
    const col = (name, i) =>
      `<div title="${esc(name + ': ' + hm(mins[i]))}">` +
      `<span class="st-rv">${esc(mins[i] ? hm(mins[i]) : '–')}</span>` +
      `<div class="st-vb"><i class="s1" style="height:${(mins[i] / top) * 100}%"></i></div>` +
      `<span>${name}</span></div>`;
    return card(
      'Which days get written on',
      'Time spent writing on each day of the week, all of it together.',
      `<div class="st-wk">` +
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(col).join('') +
        `</div>`,
    );
  }

  let seen = { dl: '', left: 0, can: false }; // for the side bar
  function render(host) {
    load();
    const keep = host.scrollTop;
    charts.clear();
    const F = facts(),
      V = view(F),
      P = people(F);
    seen = { dl: V.dl, left: V.left || 0, can: V.can };
    host.innerHTML =
      `<div class="st-page"><div class="st-head"><h2>Stats</h2><span class="st-dim">` +
      `${V.team ? 'The whole team' : 'Your own projects and tasks'}` +
      ` · since ${esc(nice(F.start))}</span>` +
      (V.can
        ? `<button class="wsbtn" data-st="settings">${wsIc('calendar', 15)} ` +
          `Deadline and goal…</button>`
        : '') +
      `</div>` +
      (stErr ? `<p class="st-err">${esc(stErr)}</p>` : '') +
      `<div class="st-tiles">` +
      deadlineTile(V) +
      reportTile(V) +
      tasksTile(V) +
      weekTile(V) +
      `</div>` +
      pace(V) +
      lengthCard(V) +
      tasksCard(V) +
      writingCard(V, P.series) +
      whoCard(V, P.list) +
      countsCard(V) +
      milestonesCard(V) +
      projectsCard(V) +
      weekdaysCard(V) +
      (!st && !stErr ? `<p class="st-dim">Loading the numbers…</p>` : '') +
      `<div class="st-tip" hidden></div></div>`;
    host.scrollTop = keep;
    fillAvatars(host);
    hover(host);
  }

  async function settings() {
    const s = set(),
      F = facts(),
      ms = byDue(F.ms);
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
        `</select></label>` +
        `<div class="st-f st-day">` +
        `${wsDayField('deadline', s.deadline, { label: 'Deadline' })}</div>` +
        `<div class="st-f"><span>Work started</span>` +
        wsDayField('start', s.start, {
          label: 'Work started',
          empty: 'The first task or writing',
          clear: 'No date',
        }) +
        `<small>Empty: the first task or the first writing ` +
        `(${esc(nice(F.start))}).</small></div>` +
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
      const sync = () => (box.querySelector('.st-day').hidden = kind.value !== 'date');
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
    settings,
    forSide: () => seen,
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
