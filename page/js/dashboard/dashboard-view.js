/*
 * What the home page looks like: the side bar with your teams, and the page with
 * a team's (or your own) folders and projects. dashboard.js draws it, and does
 * what its buttons (data-d) are for. The Dashboard itself is in home.js.
 */

const DI = {
  home: '<path d="m4 11 8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5v-6h5v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  doc: '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19M8.5 13.5h7M8.5 17h5"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z"/>',
  team:
    '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/>' +
    '<circle cx="17" cy="9.5" r="2.4"/>' +
    '<path d="M16.2 14.3a4.6 4.6 0 0 1 4.8 4.4"/>',
  // a sticky note with a folded corner (Quick notes)
  note: '<path d="M5 4h14v10l-6 6H5zM13 20v-6h6"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  fold:
    '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 ' +
    '1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 11v5M9.5 13.5h5"/>',
  gear:
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 14.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 ' +
    '1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 ' +
    '0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 ' +
    '0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 ' +
    '0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 ' +
    '1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const ico = (k) => `<span class="dic"><svg viewBox="0 0 24 24">${DI[k]}</svg></span>`;

/* ---------- the side bar ---------- */

function sideHtml() {
  const teamPage = onTeamPage(),
    news = dd.updates + dd.invites, // for the number next to Dashboard
    favs = (dd.favIds || []).length,
    notes = qnCount();
  const nav = (on, attrs, icon, name, count = '') =>
    `<button class="nav ${on ? 'on' : ''}" ${attrs}>${ico(icon)}${name}${count}</button>`;
  const team = (t) =>
    `<button class="nav ${scope === t.code && teamPage ? 'on' : ''}" data-d="scope" ` +
    `data-s="${t.code}" draggable="true" title="Drag to change the order of your teams">` +
    `${teamAvatarHtml(t, 20)}${esc(t.name)}</button>`;
  return (
    `<button class="primary big" data-d="newproj">${ico('plus')}New project</button>` +
    `<button class="big alt" data-d="newteam">${ico('team')}Create team</button>` +
    `<h3>Workspace</h3>` +
    nav(
      homeOn,
      'data-d="home"',
      'home',
      'Dashboard',
      news ? ` <span class="cnt" title="New for you">${news}</span>` : '',
    ) +
    nav(
      favOpen && !qnTab,
      'data-d="favs"',
      'star',
      'Favorites',
      favs ? ` <span class="cnt">${favs}</span>` : '',
    ) +
    nav(!scope && teamPage, 'data-d="scope" data-s=""', 'doc', 'My projects') +
    nav(
      qnTab,
      'data-d="quicknotes"',
      'note',
      'Quick notes',
      notes ? ` <span class="cnt">${notes}</span>` : '',
    ) +
    (wrappedSeason()
      ? `<button class="nav wr" data-d="wrapped">${ico('star')}Wrapped</button>`
      : '') +
    `<h3>Teams</h3>` +
    (dd.teams.length
      ? dd.teams.map(team).join('')
      : '<p class="dhint">No teams yet. A team lets you share projects with other people.</p>') +
    `<h3>Open by code</h3><div class="row"><input id="dcode" placeholder="Project or team code" ` +
    `aria-label="Project or team code" autocomplete="off" spellcheck="false">` +
    `<button data-d="opencode" title="Open it">${ico('go')}</button></div>`
  );
}

/* ---------- above the projects ---------- */

function teamHeadHtml(t) {
  const n = t.members.length,
    names = t.members.map((m) => m.name).join(', '),
    code = esc(t.code);
  return (
    `<div class="thead">${teamAvatarHtml(t, 56)}<div class="tmeta">` +
    `<b class="tn">${esc(t.name)}</b><small>Team code ${tcReveal(t.join)} · ` +
    `<button class="tmem" data-d="shareteam" data-t="${code}" title="Team settings">` +
    `<span class="mstack" title="${esc(names)}">` +
    t.members
      .slice(0, 5)
      .map((m) => avatarHtml(m, 22))
      .join('') +
    (n > 5 ? `<span class="mmore">+${n - 5}</span>` : '') +
    `</span><span class="tmn">${n} member${n === 1 ? '' : 's'}</span></button></small></div>` +
    `<span class="tbtns">` +
    `<button data-d="teamact" data-t="${code}" data-n="${esc(t.name)}">` +
    `${ico('star')}Contributions</button>` +
    `<button data-d="shareteam" data-t="${code}" data-focus="1">Invite people</button>` +
    `<button data-d="shareteam" data-t="${code}">` +
    `<svg viewBox="0 0 24 24">${DI.gear}</svg>Team settings</button></span></div>`
  );
}
// where you are in the folders
function crumbsHtml() {
  const path = pathOf(folder);
  const crumb = (f, name, last) =>
    `<button class="crumb${last ? ' cur' : ''}" data-d="folder" data-f="${f}"` +
    `${last ? ' aria-current="page"' : ''}>${ico('fold')}<span>${esc(name)}</span></button>`;
  return (
    `<div class="crumbs" role="navigation" aria-label="Folders">` +
    crumb('', dd.team ? 'Projects' : 'My projects', !path.length) +
    path.map((f, k) => crumb(f.id, f.name, k === path.length - 1)).join('') +
    `</div>`
  );
}
// searching, sorting and making something new
const toolsHtml = () =>
  `<div class="tools"><span class="dsearch"><svg viewBox="0 0 24 24">` +
  `<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>` +
  `<input id="dq" type="text" placeholder="Search projects" value="${esc(dq)}" ` +
  `autocomplete="off" spellcheck="false"></span>` +
  `<span class="dsort" title="Sort the projects">` +
  `${ddHtml('dsort', sortsHere(), sortNow())}</span>` +
  trashBtnHtml() +
  `<button data-d="newfolder">${ico('fold')}New folder</button>` +
  `<button data-d="importzip" title="Start a project from a .zip, .typ files or a folder (you ` +
  `can also drop them here)"><span class="dic"><svg viewBox="0 0 24 24">` +
  `<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg></span>Import</button>` +
  `<button class="primary" data-d="newproj">${ico('plus')}New project</button></div>`;

/* ---------- the tiles ---------- */

const FOLDER_SVG =
  '<svg class="fsvg" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden="true">' +
  '<path class="a" d="M0 26Q0 0 26 0H78Q92 0 102 11L116 28Q124 36 136 36H184Q210 36 210 62V271Q210 ' +
  '297 184 297H26Q0 297 0 271Z"/>' +
  '<path class="b" d="M0 84Q0 62 22 62H188Q210 62 210 84V271Q210 297 184 297H26Q0 297 0 271Z"/>' +
  '</svg>';
// the letters on a folder
const initials = (name) =>
  name
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 3)
    .toUpperCase() || '#';
const folderTile = (f) =>
  `<div class="cell"><div class="tile folder" tabindex="0" data-d="folder" data-f="${f.id}">` +
  `${FOLDER_SVG}<span class="fini">${esc(initials(f.name))}</span><span class="tact">` +
  `<button class="tb" data-d="renfolder" data-f="${f.id}" title="Rename">${IC.pencil}</button>` +
  `<button class="tb" data-d="delfolder" data-f="${f.id}" title="Delete">${IC.x}</button>` +
  `</span></div><div class="tname" title="${esc(f.name)}">${esc(f.name)}</div></div>`;
// the star on a project (also on the Dashboard)
function starHtml(d) {
  const on = favSet().has(d.id),
    name = on ? 'Remove from favorites' : 'Add to favorites';
  return (
    `<button class="favb${on ? ' on' : ''}" data-d="fav" data-c="${d.code}" data-id="${d.id}" ` +
    `title="${name}" aria-label="${name}" aria-pressed="${on}">` +
    `<svg viewBox="0 0 24 24">${DI.star}</svg></button>`
  );
}
const tileDate = (t) =>
  new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function projectTile(d) {
  // on Favorites the team it is in; on a team's page who made it
  const from = d.team || (dd.team && d.owner),
    btn = (a, title, icon) =>
      `<button class="tb" data-d="${a}" data-c="${d.code}" title="${title}">${icon}</button>`;
  return (
    `<div class="cell"><div class="tile doc" tabindex="0" data-d="openproj" data-c="${d.code}">` +
    `<span class="blank"></span><img class="th" data-id="${d.id}" alt="">` +
    `<span class="notch"></span>${starHtml(d)}<span class="tact">` +
    btn('renproj', 'Rename', IC.pencil) +
    btn('moveproj', 'Move', '&#8644;') +
    btn('delproj', 'Delete', IC.x) +
    `</span></div><div class="tname" title="${esc(d.title)}">${esc(d.title)}</div>` +
    `<div class="tsub">${from ? esc(from) + ' &middot; ' : ''}${tileDate(d.updated)}</div></div>`
  );
}
const tilesHtml = (list) => `<div class="tiles">${list.join('')}</div>`;

const favoritesHtml = (list) =>
  `<h3>Favorites</h3><p class="favcap">${list.length} of ${MAX_FAVS} favorites. ` +
  `Star a project to pin it here.</p>` +
  (list.length
    ? tilesHtml(list.map(projectTile))
    : '<p class="empty">No favorites yet. Hover a project and click its star to add it.</p>');

/* ---------- searching ---------- */

// `hits`: the projects with `dq` in their text, once the server has answered
function nothingHtml(hits) {
  if (!dq.trim())
    return '<p class="empty">Nothing here yet. Create a folder or a project to get started.</p>';
  const q = esc(dq.trim());
  return hits.length
    ? `<p class="empty" style="margin:18px 0 0">No project names match “${q}”, but the text does.</p>`
    : `<p class="empty">No projects match “${q}”.</p>`;
}
function hitsHtml(hits) {
  const line = (p, x) =>
    `<div class="dqh1" data-d="openproj" data-c="${esc(p.code)}" data-file="${esc(x.file)}" ` +
    `data-pos="${x.line}"><span class="dqf">${esc(x.file)}:${x.line}</span>` +
    `<span class="dqs">${esc(x.text.slice(0, x.at))}` +
    `<mark>${esc(x.text.slice(x.at, x.at + x.len))}</mark>` +
    `${esc(x.text.slice(x.at + x.len))}</span></div>`;
  const project = (p) =>
    `<div class="dqp"><div class="dqt" data-d="openproj" data-c="${esc(p.code)}">` +
    `<b>${esc(p.title)}</b>${p.team ? `<small>${esc(p.team)}</small>` : ''}</div>` +
    p.hits.map((x) => line(p, x)).join('') +
    (p.more ? `<small class="dqm">+ ${p.more} more</small>` : '') +
    `</div>`;
  return (
    `<h3 class="dqh">Matches inside projects</h3>` +
    `<div class="dqr">${hits.map(project).join('')}</div>`
  );
}
