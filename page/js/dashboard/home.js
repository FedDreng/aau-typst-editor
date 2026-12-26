/*
 * The Dashboard: what you see when you open the site or click the logo. What
 * others did, a few numbers, your favorites, the projects and teams you used
 * last, and what is planned, over all your teams (server/api/home.js). The page
 * around it is drawn by dashboard.js.
 */

const HOME_DOCS = 10; // projects under "Jump back in"

let homeAt = 0, // when the data came
  homeUpdOpen = false,
  homeMonth = '', // the month in the small calendar, as its first day
  homePick = ''; // the day chosen in it

// `same`: the page only checks for news, and nothing changed in the projects. Plans may have, so
// ask again once in a while.
async function homeLoad(same) {
  if (same && homeData && Date.now() - homeAt < 40e3) return;
  try {
    homeData = await api('GET', 'home?day=' + WD.today());
    homeAt = Date.now();
  } catch {
    // (offline for a moment: keep showing what was there)
  }
}
const homeTeam = (code) => dd.teams.find((t) => t.code === code);
const homeDay = (d, o = { weekday: 'short' }) =>
  new Date(d + 'T12:00').toLocaleDateString('en-GB', { ...o, day: 'numeric', month: 'short' });
const homeTime = (o) => (o.allday ? '' : o.at.slice(11, 16) + ' · ');
// "Late, Mon 3 Mar", "Today 10:15", "Tomorrow", "Fri 7 Mar"
function homeWhen(o) {
  const d = WD.day(o.at),
    t = WD.today(),
    time = o.allday ? '' : ' ' + o.at.slice(11, 16);
  if (o.late) return 'Late, ' + homeDay(d);
  // (something of several days that has begun is about today)
  return (d <= t ? 'Today' : d === WD.add(t, 1) ? 'Tomorrow' : homeDay(d)) + time;
}
// (no weekday: there is little room under a tile)
function homeChanged(ms) {
  const d = WD.fromDate(new Date(ms)),
    t = WD.today();
  return d === t ? 'today' : d === WD.add(t, -1) ? 'yesterday' : homeDay(d, {});
}

function homeTile(d) {
  const on = favSet().has(d.id),
    star = on ? 'Remove from favorites' : 'Add to favorites',
    t = homeTeam(d.team);
  return (
    `<div class="cell"><div class="tile doc" tabindex="0" data-d="homeproj" data-c="${d.code}" ` +
    `data-t="${esc(d.team)}"><span class="blank"></span><img class="th" data-id="${d.id}" alt="">` +
    `<span class="notch"></span><button class="favb${on ? ' on' : ''}" data-d="fav" ` +
    `data-c="${d.code}" data-id="${d.id}" title="${star}" aria-label="${star}" ` +
    `aria-pressed="${on}"><svg viewBox="0 0 24 24">${DI.star}</svg></button></div>` +
    `<div class="tname" title="${esc(d.title)}">${esc(d.title)}</div>` +
    `<div class="tsub">${esc(t ? t.name : 'My projects')} · ${homeChanged(d.updated)}</div></div>`
  );
}
// (`day`: in the list of one day, the date itself says nothing new)
const homeSoon = (o, day) =>
  `<button type="button" class="hm-row${o.late ? ' late' : ''}" data-d="homesoon" ` +
  `data-t="${esc(o.team)}" data-w="${o.k === 'task' ? 'tasks' : 'calendar'}" ` +
  `data-day="${esc(WD.day(o.at))}">` +
  `${wsIc({ task: 'task', ev: 'event', ms: 'ms' }[o.k], 16)}<span><b>` +
  `${esc(o.title || 'No title')}</b><small>${day ? homeTime(o) : homeWhen(o) + ' · '}` +
  `${esc((homeTeam(o.team) || { name: 'My workspace' }).name)}</small></span></button>`;
function homeTeamCard(x) {
  const t = homeTeam(x.code);
  if (!t) return '';
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  return (
    `<button type="button" class="hm-row hm-team" data-d="scope" data-s="${esc(x.code)}">` +
    `${teamAvatarHtml(t, 36)}<span><b>${esc(t.name)}</b>` +
    `<small>${n(x.docs, 'project')} · ${n(x.members, 'member')}</small></span></button>`
  );
}
/* ---- what is new: invitations, notes to you, and what others did ---- */
const homeInvites = () =>
  homeData.invites
    .map(
      (i) =>
        `<div class="hm-inv"><span><b>${esc(i.by)}</b> invited you to join ` +
        `<b>${esc(i.teamName)}</b></span>` +
        `<button type="button" class="primary" data-d="acceptinv" data-i="${i.id}">Accept</button>` +
        `<button type="button" data-d="declineinv" data-i="${i.id}">Decline</button></div>`,
    )
    .join('');
function homeUpdates() {
  const L = homeData.news,
    f = { dateStyle: 'medium', timeStyle: 'short' },
    // (a note to you is a whole sentence; for the rest it says who did it)
    what = (x) => esc((x.who ? x.who + ' ' : '') + x.text);
  if (!L.length) return '<p class="hm-upd none">Nothing new since you last checked.</p>';
  const row = (x) => {
    const inside =
      `<span><b>${what(x)}</b><small>${x.title ? esc(x.title) + ' · ' : ''}` +
      `${new Date(x.time).toLocaleString('en-GB', f)}</small></span>`;
    if (x.code)
      return (
        `<button type="button" class="hm-row" data-d="opennote" data-c="${esc(x.code)}">` +
        `${inside}</button>`
      );
    return (
      `<div class="hm-row">${inside}` +
      (x.from
        ? `<button type="button" data-d="pokeback" data-e="${esc(x.from)}">Poke back</button>`
        : '') +
      `</div>`
    );
  };
  return (
    `<details class="hm-upd"><summary><b>While you were away</b> ` +
    `<span class="cnt">${L.length}</span><small>${what(L[0])}` +
    `${L[0].title ? ' · ' + esc(L[0].title) : ''}</small></summary>` +
    `<div class="hm-list">${L.map(row).join('')}</div>` +
    `<button type="button" data-d="markseen">Mark all as read</button></details>`
  );
}

/* ---- a few numbers. Nothing about how much or when you write: that is for Wrapped. ---- */
function homeNumbers({ open, late, week, done, comments }) {
  const box = (n, name, note, bad) =>
    `<div class="hm-num"><b>${n}</b><span>${name}</span>` +
    `<small${bad ? ' class="bad"' : ''}>${note}</small></div>`;
  return (
    `<div class="hm-nums">` +
    box(open, 'open tasks', late ? late + ' late' : 'none late', late) +
    box(week, 'tasks due', 'in the next 7 days') +
    box(done, 'tasks done', 'in the last 7 days') +
    box(comments, 'open comments', 'in your projects') +
    `</div>`
  );
}

/* ---- the small calendar ---- */
// (`end`: an event can take several days; the others are about one)
const homeOnDay = (d) => homeData.plan.filter((o) => WD.day(o.at) <= d && o.end >= d);
function homeCalendar() {
  const t = WD.today(),
    now = t.slice(0, 8) + '01',
    first = homeMonth || now,
    start = WD.weekStart(first),
    weeks = Math.ceil((WD.diff(start, WD.addMonths(first, 1)) || 1) / 7),
    // as far as the server tells (MONTHS in server/api/home.js)
    nav = (n, label, icon) => {
      const m = WD.addMonths(first, n),
        off = m < WD.addMonths(now, -1) || m > WD.addMonths(now, 6);
      return (
        `<button type="button" data-d="homemonth" data-m="${m}" aria-label="${label}"` +
        `${off ? ' disabled' : ''}>${icon}</button>`
      );
    };
  let h =
    `<div class="hm-mon"><b>` +
    new Date(first + 'T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) +
    `</b>${nav(-1, 'Previous month', '‹')}${nav(1, 'Next month', '›')}</div><div class="hm-days">` +
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<em>${x}</em>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = WD.add(start, i),
      L = homeOnDay(d),
      cls = [
        d.slice(0, 7) === first.slice(0, 7) ? '' : 'out',
        d === t ? 'now' : '',
        d === homePick ? 'on' : '',
      ].join(' '),
      dots = L.slice(0, 3).map((o) => `<u class="${o.late ? 'late' : o.k}"></u>`);
    h +=
      `<button type="button" class="${cls}" data-d="homeday" data-day="${d}" ` +
      `aria-pressed="${d === homePick}" title="${esc(L.map((o) => o.title).join('\n'))}" ` +
      `aria-label="${homeDay(d)}, ${L.length || 'nothing'} planned">` +
      `${+d.slice(8)}<span>${dots.join('')}</span></button>`;
  }
  return h + '</div>';
}
// what is coming up, or the day that is chosen in the calendar
function homeSoonHtml() {
  const { soon, more } = homeData;
  if (homePick) {
    const L = homeOnDay(homePick);
    return (
      `<h3>${homeDay(homePick)}<button type="button" class="link" data-d="homeday" ` +
      `data-day="${homePick}">Show coming up</button></h3>` +
      (L.map((o) => homeSoon(o, homePick)).join('') || '<p class="empty">Nothing on this day.</p>')
    );
  }
  return (
    '<h3>Coming up</h3>' +
    (soon.map((o) => homeSoon(o)).join('') ||
      '<p class="empty">Nothing in the next two weeks.</p>') +
    (more ? `<p class="hm-more">and ${more} more</p>` : '')
  );
}

function homeHtml() {
  const H = homeData,
    h = new Date().getHours(),
    fv = favSet(),
    favs = H.docs.filter((d) => fv.has(d.id)),
    last = H.docs.filter((d) => !fv.has(d.id)).slice(0, HOME_DOCS),
    tiles = (name, L, cls = '') =>
      L.length ? `<h3>${name}</h3><div class="tiles${cls}">${L.map(homeTile).join('')}</div>` : '';
  return (
    `<div class="hm-page"><div class="hm-top"><div><h2>Good ` +
    `${h < 5 || h > 17 ? 'evening' : h < 12 ? 'morning' : 'afternoon'}, ` +
    `${esc(String(me.name || '').split(' ')[0])}</h2><p>` +
    new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
    `</p></div></div>${homeInvites()}${homeNumbers(H.n)}<div class="hm-cols">` +
    `<div class="hm-main">${homeUpdates()}` +
    tiles('Favorites', favs) +
    tiles('Jump back in', last, ' hm-last') +
    (H.docs.length
      ? ''
      : `<h3>Projects</h3><p class="empty">Nothing here yet. The projects you work on show up ` +
        `here.</p>`) +
    `</div><div class="hm-side"><div class="hm-cal"></div><div class="hm-soon"></div>` +
    (H.teams.length ? `<h3>Your teams</h3>${H.teams.map(homeTeamCard).join('')}` : '') +
    `</div></div></div>`
  );
}
// The calendar and its list are drawn apart, so choosing a day leaves the rest alone.
function homeSide() {
  for (const [sel, h] of [
    ['.hm-cal', homeCalendar()],
    ['.hm-soon', homeSoonHtml()],
  ]) {
    const el = $('dmain').querySelector(sel);
    if (!el || el.homeWas === h) continue;
    const a = el.contains(document.activeElement) && document.activeElement.dataset;
    el.innerHTML = el.homeWas = h;
    // the button that was pressed keeps the focus
    const b = a && [...el.querySelectorAll('button')].find((x) => x.ariaLabel && same(x, a));
    if (b) b.focus();
  }
  function same(x, a) {
    return a.d === 'homeday' ? x.dataset.day === a.day : x.dataset.m === a.m;
  }
}
// Draws it, but only when something changed: the page asks for news now and then, and the pictures
// would flash each time.
let homeShown = '';
function homePaint() {
  const main = $('dmain');
  if (!homeData) {
    main.innerHTML =
      '<p class="empty">The dashboard could not be loaded. Try again in a moment.</p>';
    return;
  }
  const h = homeHtml();
  if (h !== homeShown || !main.querySelector('.hm-page')) {
    main.innerHTML = homeShown = h;
    loadThumbs(homeData.docs);
    const u = main.querySelector('details');
    if (u) {
      u.open = homeUpdOpen;
      u.addEventListener('toggle', () => (homeUpdOpen = u.open));
    }
  }
  homeSide();
}

Object.assign(dact, {
  home: () => homeLogo(),
  // (Back then leads to the team the project is in)
  async homeproj(el) {
    const { c, t } = el.dataset;
    await openProject(c);
    setScope(t);
  },
  homemonth(el) {
    homeMonth = el.dataset.m;
    homeSide();
  },
  // (a second click on the same day goes back to what is coming up)
  homeday(el) {
    homePick = el.dataset.day === homePick ? '' : el.dataset.day;
    homeSide();
  },
  async homesoon(el) {
    const { t, w, day } = el.dataset;
    setScope(t);
    await openWorkspace(w);
    // the calendar opens on the day it is about (or today, when it has begun already)
    if (w === 'calendar' && WS.on) WCAL.goto(day < WD.today() ? WD.today() : day);
  },
});
