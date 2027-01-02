/*
 * The side bars of the workspace (WSB). Every tab has its own, with what you need
 * on that tab: your boards on the Canvas, people and priorities on Tasks, a small
 * month on the Calendar, and so on. The button to switch team is at the top of all
 * of them. You drag the edge to make the side bar wider or narrower; made very
 * narrow, it hides.
 */

const WSB = (function () {
  const root = $('wsroot'),
    side = $('wsside');

  /* ---- parts they share ---- */
  // A row you can click. `a` is what it does (ACT, at the end), `v` what with, `n` the small text
  // on the right. `on`: whether it is chosen (left out: it is not something you choose).
  // `ref`: what you are dragging when you drag it.
  const row = ({ a, v = '', lead = '', t, n = '', on, late, tip, ref, deep = 0, stay }) =>
    `<button type="button" class="sb-row${on ? ' on' : ''}" data-sb="${a}" data-v="${esc(v)}"` +
    (on === undefined ? '' : ` aria-pressed="${!!on}"`) +
    (ref ? ` draggable="true" data-ref="${esc(ref)}"` : '') +
    (deep ? ` style="--deep:${deep}"` : '') +
    (stay ? ' data-stay' : '') + // on a narrow window the side bar stays open after the click
    ` title="${esc(tip || t)}">${lead}<span class="sb-t">${esc(t)}</span>` +
    `<small${late ? ' class="late"' : ''}>${esc(n)}</small></button>`;
  const head = (t) => `<h3>${esc(t)}</h3>`;
  const none = (t) => `<p class="ws-none">${esc(t)}</p>`;
  const icon = (name) => wsIc(name, 16);
  const dot = (hue) => `<i class="ws-dot ws-tone" style="${wsTone(hue)}"></i>`;
  const atEnd = (o) => `<div class="sb-end">${row(o)}</div>`;
  // a long list shows its first rows, and the rest after a click on "Show all"
  const whole = new Set(); // the lists that show everything
  const list = (key, rows, max = 8) =>
    rows.length <= max + 1 || whole.has(key)
      ? rows.join('')
      : rows.slice(0, max).join('') +
        row({ a: 'all', v: key, t: `Show all ${rows.length}`, lead: icon('chev'), stay: 1 });
  const byName = (a, b) => (a.title || '').localeCompare(b.title || '');
  const nameOf = (it) => it.title || '(untitled)';
  const shortDay = (d) => wsFmtD(d, { day: 'numeric', month: 'short' });

  /* ---- the team you are in ---- */
  const teams = () =>
    typeof dd !== 'undefined' && dd ? teamRows().flatMap((r) => r.teams) : wsTeams || [];
  function teamHtml() {
    const code = proj.team || '',
      t = teams().find((x) => x.code === code);
    return (
      `<button type="button" class="sb-team" data-sb="team" data-stay aria-haspopup="menu" ` +
      `title="Switch to another team">` +
      (t ? teamAvatarHtml(t, 26) : code ? '' : wsAvatar(me.email, 26)) +
      `<b class="sb-t">${t ? esc(t.name) : code ? 'Your team' : 'My projects'}</b>` +
      `${wsIc('chev', 15)}</button>`
    );
  }
  async function pickTeam(button) {
    const now = proj.team || '';
    const code = await wsMenu(
      button,
      [
        { v: '', t: 'My projects', on: !now, lead: wsAvatar(me.email, 22) },
        { hdr: 1, t: 'Teams' },
        ...teams().map((t) => ({
          v: t.code,
          t: t.name,
          on: t.code === now,
          lead: teamAvatarHtml(t, 22),
        })),
      ],
      { w: 220, search: teams().length > 8 },
    );
    if (code === undefined || code === now) return;
    setScope(code);
    openWorkspace(WS.tab); // the same tab, of the other team
  }

  /* ---- Canvas: the boards, and what you can put on them ---- */
  function canvasHtml() {
    const cards = WSD.cards(),
      now = WCV.board(),
      can = WS.canEdit(),
      inside = new Map(), // board → how many cards are on it
      there = new Set(); // the tasks and projects that are on the canvas
    for (const c of cards) {
      inside.set(c.bd || '', (inside.get(c.bd || '') || 0) + 1);
      if (c.type === 'item') there.add(c.ref);
      else if (c.type === 'todo') for (const r of WTD.rows(c)) there.add(r.ref);
      else if (c.type === 'file' && wsIsProjRef(c.file)) there.add(wsProjParts(c.file).code);
    }
    const square = (c) =>
      `<i class="sb-board ws-tone" style="${cvTone(c.color) || wsTone(-1)}"></i>`;
    const boards = (on, deep) =>
      cards
        .filter((c) => c.type === 'board' && (c.bd || '') === on)
        .sort((a, b) => (a.label || '').localeCompare(b.label || ''))
        .map(
          (c) =>
            row({
              a: 'board',
              v: c.id,
              t: c.label || 'Board',
              n: inside.get(c.id) || '',
              on: now === c.id,
              lead: square(c),
              deep,
            }) + (deep < 8 ? boards(c.id, deep + 1) : ''),
        )
        .join('');
    const tip = (t) => (can ? `${t}: drag it onto the canvas, or click` : t);
    const projects = (wsProjects() || []).map((p) =>
      row({
        a: 'put',
        v: wsProjRef(p.code, p.title),
        ref: can && wsProjRef(p.code, p.title),
        t: p.title || 'Untitled',
        tip: tip(p.title || 'Untitled'),
        n: there.has(p.code) ? '✓' : '',
        lead: icon('docs'),
      }),
    );
    const tasks = WSD.tasks()
      .filter((t) => !t.done && !there.has(t.id))
      .map((t) =>
        row({
          a: 'put',
          v: 'item:' + t.id,
          ref: can && 'item:' + t.id,
          t: nameOf(t),
          tip: tip(nameOf(t)),
          n: t.due ? shortDay(WD.day(t.due)) : '',
          lead: dot((WSD.colOf(t) || {}).h ?? -1),
        }),
      );
    return (
      head('Boards') +
      row({
        a: 'board',
        t: 'Canvas',
        n: inside.get('') || '',
        on: !now,
        lead: icon('canvas'),
      }) +
      boards('', 1) +
      (can ? row({ a: 'newboard', t: 'New board', lead: icon('plus') }) : '') +
      (can && projects.length ? head('Projects to drag in') + list('projects', projects, 6) : '') +
      (can && tasks.length ? head('Tasks to drag in') + list('tasks', tasks, 6) : '')
    );
  }

  /* ---- Tasks: whose, how urgent, which tag, and how this week goes ---- */
  function tasksHtml() {
    const f = WS.filter,
      tasks = WSD.tasks(),
      open = tasks.filter((t) => !t.done),
      count = (test) => open.filter(test).length || '',
      people = wsPeopleList(),
      tags = WSD.cfg().tags,
      monday = WD.weekStart(WD.today()),
      sunday = WD.add(monday, 6),
      week = tasks.filter((t) => t.due && WD.day(t.due) >= monday && WD.day(t.due) <= sunday),
      done = week.filter((t) => t.done).length,
      urgency = { 4: 4, 3: 24, 2: 40, 1: 212 }; // the colours of the flags on the cards
    return (
      (people.length > 1
        ? head('People') +
          row({
            a: 'who',
            t: 'Everyone',
            n: open.length || '',
            on: !f.who.length,
            lead: icon('user'),
            stay: 1,
          }) +
          people
            .map((p) =>
              row({
                a: 'who',
                v: p.email,
                t: p.email === me.email ? p.name + ' (you)' : p.name,
                n: count((t) => (t.who || []).includes(p.email)),
                on: f.who.includes(p.email),
                lead: wsAvatar(p.email, 20),
                stay: 1,
              }),
            )
            .join('')
        : '') +
      head('Priority') +
      [4, 3, 2, 1]
        .map((p) =>
          row({
            a: 'pri',
            v: p,
            t: WS_PRI[p][1],
            n: count((t) => (t.pri | 0) === p),
            on: f.pri.includes(p),
            lead: dot(urgency[p]),
            stay: 1,
          }),
        )
        .join('') +
      (tags.length
        ? head('Tags') +
          list(
            'tags',
            tags.map((t) =>
              row({
                a: 'tag',
                v: t.id,
                t: t.n,
                n: count((x) => (x.tags || []).includes(t.id)),
                on: f.tags.includes(t.id),
                lead: dot(t.h),
                stay: 1,
              }),
            ),
          )
        : '') +
      (WS.filterActive() ? row({ a: 'nofilter', t: 'Show all tasks', lead: icon('x') }) : '') +
      head('This week') +
      (week.length
        ? `<div class="sb-week"><span><i style="width:${(done / week.length) * 100}%"></i></span>` +
          `<small>${done} of ${week.length} done</small></div>`
        : none('Nothing has to be done this week.')) +
      atEnd({ a: 'standup', t: 'Start the stand-up', lead: icon('play') })
    );
  }

  /* ---- Timeline: milestones, what is late, and tasks to give dates ---- */
  function timelineHtml() {
    const today = WD.today(),
      can = WS.canEdit(),
      items = WSD.items().filter((i) => (i.k === 'task' || i.k === 'ms') && !i.done),
      ms = items.filter((i) => i.k === 'ms' && i.due).sort((a, b) => (a.due < b.due ? -1 : 1)),
      late = WSD.overdue().sort((a, b) => (a.due < b.due ? -1 : 1)),
      loose = items.filter((i) => !WSL.spanOf(i)).sort(byName),
      days = (n) => n + (n === 1 ? ' day' : ' days');
    const diamond = '<i class="sb-ms"></i>';
    return (
      head('Milestones') +
      (ms.length
        ? list(
            'ms',
            ms.map((i) =>
              row({ a: 'find', v: i.id, t: nameOf(i), n: shortDay(WD.day(i.due)), lead: diamond }),
            ),
          )
        : can
          ? row({ a: 'newms', t: 'Add a milestone', lead: icon('plus') })
          : none('No milestones yet.')) +
      (late.length
        ? head('Late') +
          list(
            'late',
            late.map((i) =>
              row({
                a: 'find',
                v: i.id,
                t: nameOf(i),
                n: days(WD.diff(WD.day(i.due), today)),
                late: 1,
                lead: dot(4),
              }),
            ),
          )
        : '') +
      (loose.length
        ? head(can ? 'No dates yet: drag one in' : 'No dates yet') +
          `<div class="sb-loose">` +
          list(
            'loose',
            loose.map((i) =>
              row({
                a: 'item',
                v: i.id,
                ref: can && 'item:' + i.id,
                t: nameOf(i),
                tip: nameOf(i) + (can ? ': drag it onto the day it starts' : ''),
                lead: i.k === 'ms' ? diamond : dot((WSD.colOf(i) || {}).h ?? -1),
              }),
            ),
          ) +
          `</div>`
        : '')
    );
  }

  /* ---- Calendar: a small month, and what is coming up ---- */
  let month = '', // the first day of the month it shows
    followed = ''; // the day the calendar was on then
  const hueOf = (e) => {
    if (e.k === 'ev') return e.item.h ?? 212;
    return e.k === 'ms' ? 275 : ((WSD.col(e.item.col) || {}).h ?? -1);
  };
  function monthHtml() {
    const { day, from, to } = WCAL.where(),
      today = WD.today();
    // it goes along with the calendar, until you look at another month here
    if (followed !== day) {
      followed = day;
      month = day.slice(0, 8) + '01';
    }
    const last = WD.add(WD.addMonths(month, 1), -1),
      first = WD.weekStart(month),
      end = WD.add(WD.weekStart(last), 6),
      busy = new Map(); // day → the colour of its dot
    for (const e of WSD.occ(first, end)) {
      // (a task counts on the day it has to be done)
      const d = WD.day(e.k === 'task' ? e.e : e.s);
      if (!busy.has(d) && WS.pass(e.item)) busy.set(d, hueOf(e));
    }
    const arrow = (v, name, ic) =>
      `<button type="button" class="ws-ib" data-sb="month" data-v="${v}" data-stay ` +
      `title="${name}" aria-label="${name}">${wsIc(ic, 15)}</button>`;
    const dayHtml = (d, out) => {
      const cls =
        (out ? ' out' : '') +
        (d >= from && d <= to ? ' in' : '') +
        (d === today ? ' now' : '');
      return (
        `<button type="button" class="sb-day${cls}" data-sb="day" data-v="${d}" ` +
        `aria-label="${esc(wsDayName(d))}">${+d.slice(8)}` +
        (busy.has(d) ? `<i class="ws-tone" style="${wsTone(busy.get(d))}"></i>` : '') +
        `</button>`
      );
    };
    return (
      `<div class="sb-mh"><b>${esc(wsMonthName(month))}</b>` +
      `${arrow(-1, 'The month before', 'left')}${arrow(1, 'The next month', 'right')}</div>` +
      wsMonthGrid(month, dayHtml)
    );
  }
  function calendarHtml() {
    const today = WD.today();
    const soon = WSD.occ(today, WD.add(today, 45))
      .filter((e) => {
        // (something that is over already, or a task that is on for weeks, is not coming up)
        const day = WD.day(e.k === 'task' ? e.e : e.s);
        return !e.done && !e.item.done && WS.pass(e.item) && (e.k === 'ev' || day >= today);
      })
      .map((e) => ({ e, at: e.k === 'task' ? e.e : e.s }))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(0, 8)
      .map(({ e, at }) =>
        row({
          a: 'item',
          v: e.id,
          t: e.title || '(untitled)',
          n: wsRel(at),
          lead: dot(hueOf(e)),
        }),
      );
    return (
      monthHtml() +
      head('Coming up') +
      (soon.join('') || none('Nothing in the next weeks.')) +
      atEnd({ a: 'feed', t: 'Calendar feed', lead: icon('rss') })
    );
  }

  /* ---- Surveys: open, closed, and those with their link off ---- */
  function surveysHtml() {
    const { sel, surveys } = WSV.forSide();
    const group = (name, L) =>
      L.length
        ? head(name) +
          L.map((s) =>
            row({
              a: 'survey',
              v: s.id,
              t: s.title,
              n: s.n ?? '',
              tip: s.n == null ? s.title : `${s.title}: ${s.n} ${s.n === 1 ? 'answer' : 'answers'}`,
              on: sel === s.id,
              lead: dot(s.hue),
            }),
          ).join('')
        : '';
    const having = (state) => surveys.filter((s) => s.state === state);
    return (
      `<div class="sb-first">` +
      row({
        a: 'survey',
        t: 'All surveys',
        n: surveys.length || '',
        on: !sel,
        lead: icon('surveys'),
      }) +
      `</div>` +
      group('Open', having('on')) +
      group('Link off', having('off')) +
      group('Closed', having('closed')) +
      group('Surveys', having('')) + // the server has not told yet
      (WS.canEdit() ? atEnd({ a: 'newsurvey', t: 'New survey', lead: icon('plus') }) : '')
    );
  }

  /* ---- Stats: the days that are left, and the parts of the page ---- */
  // how a part's title starts, its name here, and its icon
  const PARTS = [
    ['How long the report', 'Report length', 'docs'],
    ['Tasks over time', 'Tasks over time', 'stats'],
    ['Time spent writing', 'Writing per day', 'clock'],
    ['Who did what', 'Who did what', 'user'],
    ['Where the tasks are', 'Where tasks are', 'tasks'],
    ['Milestones', 'Milestones', 'ms'],
    ['Projects', 'Projects', 'projects'],
    ['Which days', 'Days of the week', 'calendar'],
  ];
  const statsPage = () => $('wsmain').querySelector('.wsv[data-v="stats"]');
  const statsParts = () => [...statsPage().querySelectorAll('.st-card')];
  // the part you are looking at: the last one that starts in the top third (-1: the overview)
  function partInView() {
    const page = statsPage(),
      line = page.getBoundingClientRect().top + page.clientHeight / 3;
    if (page.scrollTop < 20) return -1;
    return statsParts().findLastIndex((c) => c.getBoundingClientRect().top < line);
  }
  function statsHtml() {
    const { dl, left, can } = WST.forSide(),
      n = Math.abs(left),
      now = partInView();
    const big = !dl ? 'No deadline' : left ? n + (n === 1 ? ' day' : ' days') : 'Today';
    const small = !dl
      ? can
        ? 'Set one to count down to it'
        : 'None set yet'
      : (left > 0 ? 'left until ' : left ? 'since the deadline, ' : 'is the deadline, ') +
        shortDay(dl);
    return (
      `<${can ? 'button type="button" data-sb="deadline"' : 'div'} class="sb-left` +
      `${dl && left < 0 ? ' late' : ''}"><b>${big}</b><small>${esc(small)}</small>` +
      `</${can ? 'button' : 'div'}>` +
      head('Jump to') +
      row({ a: 'part', v: -1, t: 'Overview', on: now < 0, lead: icon('grid') }) +
      statsParts()
        .map((c, i) => {
          const title = (c.querySelector('h3') || c).textContent,
            part = PARTS.find(([start]) => title.startsWith(start)) || ['', title, 'stats'];
          return row({ a: 'part', v: i, t: part[1], on: now === i, lead: icon(part[2]) });
        })
        .join('')
    );
  }

  /* ---- Sources: what you have read, the tags, and the projects that use them ---- */
  function sourcesHtml() {
    const { show, tag, inProj, shows, tags, projects } = WSSRC.forSide();
    const ICON = {
      '': 'sources',
      todo: 'note',
      now: 'clock',
      done: 'check',
      unused: 'clip',
      uncited: 'alert',
    };
    return (
      head('Reading') +
      shows
        .map(([v, t, n]) =>
          row({
            a: 'reading',
            v,
            t,
            n: n || '',
            on: show === v && (v || (!tag && !inProj)),
            lead: icon(ICON[v]),
          }),
        )
        .join('') +
      (tags.length
        ? head('Tags') +
          list(
            'srctags',
            tags.map(([t, n]) =>
              row({ a: 'srctag', v: t, t, n, on: tag === t, lead: icon('tag') }),
            ),
          )
        : '') +
      (projects.length
        ? head('Used in') +
          list(
            'used',
            projects.map(([code, t, n]) =>
              row({ a: 'usedin', v: code, t, n, on: inProj === code, lead: icon('docs') }),
            ),
          )
        : '')
    );
  }

  /* ---- what the rows do, by their data-sb ---- */
  // choosing one shows only that; choosing it again shows everything
  const only = (key, v) =>
    WS.setFilter({ [key]: !v || WS.filter[key].join() === String(v) ? [] : [v] });
  const ACT = {
    team: (v, b) => pickTeam(b),
    all: (v) => {
      whole.add(v);
      draw();
    },
    item: (v) => WS.openItem(v),
    board: (v) => WCV.setBoard(v),
    newboard: () => WCV.newBoard(),
    put(v) {
      if (WS.canEdit()) WCV.put(v);
    },
    who: (v) => only('who', v),
    pri: (v) => only('pri', +v),
    tag: (v) => only('tags', v),
    nofilter() {
      WS.setFilter({ q: '', tags: [], who: [], pri: [], hideDone: false });
      const q = $('wsmain').querySelector('.wsv:not([hidden]) input[data-a="q"]');
      if (q) q.value = '';
    },
    standup: () => WSU.open(),
    find: (v) => WTL.find(v),
    newms: () => wsNew('ms'),
    month(v) {
      month = WD.addMonths(month, +v);
      draw();
    },
    day: (v) => WCAL.openDay(v),
    feed: () => wsFeedDialog(),
    survey: (v) => WSV.openSurvey(v),
    newsurvey: () => WSV.newSurvey(),
    deadline: () => WST.settings(),
    part(v) {
      const c = statsParts()[v];
      if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else statsPage().scrollTo({ top: 0, behavior: 'smooth' });
    },
    reading: (v) => WSSRC.choose({ show: v }),
    srctag: (v) => WSSRC.choose({ tag: v }),
    usedin: (v) => WSSRC.choose({ inProj: v }),
  };
  side.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sb]');
    if (b) ACT[b.dataset.sb](b.dataset.v, b);
  });

  /* ---- dragging a row to the canvas or the timeline ---- */
  let held = null; // what is dragged: "project:CODE|Title" or "item:ID"
  side.addEventListener('dragstart', (e) => {
    const b = e.target.closest && e.target.closest('[data-ref]');
    if (!b) return;
    held = b.dataset.ref;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', b.querySelector('.sb-t').textContent);
  });
  side.addEventListener('dragend', () => {
    held = null;
    draw();
  });

  /* ---- drawing ---- */
  const HTML = {
    canvas: canvasHtml,
    tasks: tasksHtml,
    timeline: timelineHtml,
    calendar: calendarHtml,
    surveys: surveysHtml,
    stats: statsHtml,
    sources: sourcesHtml,
  };
  let shown = '', // the HTML that is there now
    shownTab = '',
    frame = 0;
  function paint() {
    // (drawing it again would end the dragging)
    if (held || !WS.on || !proj || !proj.ws || !me || !HTML[WS.tab]) return;
    let html = teamHtml();
    try {
      html += WS.synced ? HTML[WS.tab]() : none('Loading…');
    } catch (e) {
      console.error(e);
    }
    if (html === shown && WS.tab === shownTab) return;
    // the keyboard and the scrolling stay where they were
    const a = side.contains(document.activeElement) && document.activeElement.dataset,
      top = WS.tab === shownTab ? side.scrollTop : 0;
    side.innerHTML = html;
    side.dataset.v = WS.tab;
    side.scrollTop = top;
    shown = html;
    shownTab = WS.tab;
    fillAvatars(side);
    const same = (b) => b.dataset.sb === a.sb && b.dataset.v === a.v,
      again = a && [...side.querySelectorAll('[data-sb]')].find(same);
    if (again) again.focus({ preventScroll: true });
  }
  // (once per frame is enough, however much changed)
  function draw() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
  }
  // on Stats, the part you scroll to is marked
  $('wsmain').addEventListener(
    'scroll',
    (e) => {
      if (WS.tab === 'stats' && e.target === statsPage()) draw();
    },
    true,
  );

  /* ---- its width: drag the edge; made narrower than HIDE it goes away ---- */
  const NORMAL = 236,
    MIN = 184,
    MAX = 420,
    HIDE = 130;
  const grip = $('wsgrip');
  let wide = NORMAL;
  function setWidth(w) {
    const shut = w < HIDE;
    if (!shut) wide = Math.round(Math.max(MIN, Math.min(w, MAX, innerWidth * 0.45)));
    root.classList.toggle('side-shut', shut);
    root.style.setProperty('--sbw', wide + 'px');
    grip.setAttribute('aria-valuenow', shut ? 0 : wide);
    store.set('aau:wssidew', String(wide));
    store.set('aau:wssideshut', shut ? '1' : '');
  }
  const isShut = () => root.classList.contains('side-shut');
  // (on the way to being hidden it gets narrower; it comes back as wide as it was before that)
  let before = NORMAL;
  grip.addEventListener('pointerdown', () => (before = wide));
  gripDrag(grip, (x) => {
    const w = x - root.getBoundingClientRect().left;
    if (w < HIDE) wide = before;
    setWidth(w);
  });
  grip.addEventListener('dblclick', () => setWidth(NORMAL));
  grip.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    if (isShut()) setWidth(step > 0 ? wide : 0);
    else setWidth(wide + step < MIN ? 0 : wide + step);
  });
  $('wsopen').addEventListener('click', () => {
    setWidth(wide);
    grip.focus();
  });
  {
    const shut = store.get('aau:wssideshut') === '1';
    setWidth(+store.get('aau:wssidew') || NORMAL);
    if (shut) setWidth(0);
  }
  // (the button in the header is only there on a narrow window: css/side-bars.css)
  $('sidebtn').onclick = () => root.classList.toggle('side-open');

  return { draw, held: () => held };
})();
