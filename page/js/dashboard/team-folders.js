/*
 * Folders for the teams in the side bar. They are your own: the others in a team
 * do not see them. A folder is made by dropping a team on another one
 * (team-order.js), with a right-click, or in Team settings (for phones). It
 * is gone when its last team leaves it.
 */

const teamFolderOf = (code) => (dd.teamFolders || []).find((f) => f.teams.includes(code));

/* The side bar from top to bottom, as rows: a team on its own is { teams: [team] }, and a folder is
   { folder, teams }. A folder stands where the first of its teams is. The lists are new ones, so
   they can be changed and then given to saveTeamRows. */
function teamRows() {
  const rows = [];
  for (const t of dd.teams) {
    const folder = teamFolderOf(t.code),
      row = folder && rows.find((r) => r.folder === folder);
    if (row) row.teams.push(t);
    else rows.push({ folder, teams: [t] });
  }
  return rows;
}
const rowOfTeam = (rows, code) => rows.find((r) => r.teams.some((t) => t.code === code));

// For loadDash: an answer the server gave before (or while) a new order was saved has the old one.
let teamSaves = 0, // goes up when a save starts and when it ends
  teamSaving = 0; // how many are on their way

// Shows the rows and keeps them on the server, so they follow you to other devices.
async function saveTeamRows(rows) {
  dd.teams = rows.flatMap((r) => r.teams);
  dd.teamFolders = rows
    .filter((r) => r.folder && r.teams.length)
    .map((r) => ({ ...r.folder, teams: r.teams.map((t) => t.code) }));
  renderDash();
  let failed = null;
  teamSaves++;
  teamSaving++;
  try {
    await api('PUT', 'teamorder', {
      order: dd.teams.map((t) => t.code),
      folders: dd.teamFolders,
    });
  } catch (x) {
    failed = x;
  }
  teamSaves++;
  teamSaving--;
  if (!failed) return;
  toast(failed.message);
  loadDash(true);
}

// Takes a team out of the rows, to put it somewhere else.
function takeTeam(rows, code) {
  const row = rowOfTeam(rows, code);
  return row.teams.splice(
    row.teams.findIndex((t) => t.code === code),
    1,
  )[0];
}
// Puts a team in the folder with this id; without an id it goes just below the folder it was in.
function putTeamIn(code, id) {
  const rows = teamRows(),
    at = rows.indexOf(rowOfTeam(rows, code)),
    team = takeTeam(rows, code),
    row = id && rows.find((r) => r.folder && r.folder.id === id);
  if (row) row.teams.push(team);
  else rows.splice(at + 1, 0, { teams: [team] });
  return saveTeamRows(rows);
}
// Asks for a name and makes a folder where the first of these teams is.
async function newTeamFolder(codes) {
  const name = await askText('New folder for teams', {
    placeholder: 'Folder name',
    label: 'Only you see this folder. The teams themselves do not change.',
    ok: 'Create',
  });
  // (the teams may have changed while you were typing)
  const here = codes.filter((c) => dd.teams.some((t) => t.code === c));
  if (!name || !here.length) return;
  const rows = teamRows(),
    at = rows.indexOf(rowOfTeam(rows, here[0])),
    teams = here.map((c) => takeTeam(rows, c));
  rows.splice(at + 1, 0, { folder: { id: wsId(), name: name.slice(0, 40) }, teams });
  await saveTeamRows(rows);
}
async function askTeamFolder(code) {
  const team = dd.teams.find((t) => t.code === code),
    now = teamFolderOf(code),
    folders = dd.teamFolders || [];
  if (!folders.length) return newTeamFolder([code]);
  const to = await askSelect(
    'Put "' + team.name + '" in',
    [
      { v: '', t: 'No folder' },
      ...folders.map((f) => ({ v: f.id, t: f.name })),
      { v: 'new:', t: 'New folder…' },
    ],
    now ? now.id : '',
    'OK',
  );
  if (to === null || to === (now ? now.id : '')) return;
  return to === 'new:' ? newTeamFolder([code]) : putTeamIn(code, to);
}

/* ---------- open and closed ---------- */

// The ids of the closed folders, kept in this browser.
const shutTeamFolders = () => (store.get('aau:shutTeams') || '').split(',').filter(Boolean);
function toggleTeamFolder(id) {
  const shut = shutTeamFolders(),
    still = shut.filter((x) => (dd.teamFolders || []).some((f) => f.id === x)); // not the old ones
  store.set(
    'aau:shutTeams',
    (shut.includes(id) ? still.filter((x) => x !== id) : [...still, id]).join(),
  );
  renderDash();
  const b = $('dside').querySelector(`[data-tf="${id}"]`);
  if (b) b.focus(); // the side bar was drawn again, so the button is a new one
}

/* ---------- how it looks ---------- */

// `on`: the code of the team that is open
function teamListHtml(on) {
  const shut = shutTeamFolders();
  const team = (t, folder) =>
    `<button class="nav${t.code === on ? ' on' : ''}${folder ? ' intf' : ''}" data-d="scope" ` +
    `data-s="${t.code}" ${folder ? `data-in="${folder.id}" ` : ''}draggable="true" ` +
    `title="Drag to change the order, or onto another team to make a folder">` +
    `${teamAvatarHtml(t, 24)}${esc(t.name)}</button>`;
  return teamRows()
    .map(({ folder, teams }) => {
      if (!folder) return team(teams[0]);
      const closed = shut.includes(folder.id),
        here = closed && teams.some((t) => t.code === on);
      return (
        `<button class="nav tfold${here ? ' on' : ''}" data-d="teamfold" data-tf="${folder.id}" ` +
        `draggable="true" aria-expanded="${!closed}" ` +
        `title="${esc(teams.map((t) => t.name).join(', '))}">${ico('folder')}` +
        `<span class="tfn">${esc(folder.name)}</span>` +
        (closed
          ? `<span class="mstack">` +
            teams
              .slice(0, 3)
              .map((t) => teamAvatarHtml(t, 18))
              .join('') +
            `</span>`
          : '') +
        `<svg class="tfc" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>` +
        `</button>` +
        (closed ? '' : teams.map((t) => team(t, folder)).join(''))
      );
    })
    .join('');
}

/* ---------- right-click ---------- */

async function teamMenu(code, at) {
  const folder = teamFolderOf(code);
  const v = await wsMenu(at, [
    { v: 'open', t: 'Open', ic: 'projects' },
    { sep: 1 },
    {
      v: 'put',
      t: folder ? 'Move to another folder…' : 'Put in a folder…',
      lead: menuIcon(DI.folder),
    },
    ...(folder ? [{ v: 'out', t: `Take out of "${folder.name}"`, lead: menuIcon(DI.go) }] : []),
    { sep: 1 },
    { v: 'settings', t: 'Team settings', lead: menuIcon(DI.gear) },
  ]);
  if (v === 'open') return dact.scope({ dataset: { s: code } });
  if (v === 'put') return askTeamFolder(code);
  if (v === 'out') return putTeamIn(code, '');
  if (v === 'settings') return openTeamSettings(code);
}
async function teamFolderMenu(id, at) {
  const v = await wsMenu(at, [
    { v: 'ren', t: 'Rename…', ic: 'edit' },
    { v: 'del', t: 'Remove folder', sub: 'Its teams stay', ic: 'trash' },
  ]);
  if (!v) return;
  const name =
    v === 'ren' &&
    (await askText('Rename folder', {
      value: dd.teamFolders.find((f) => f.id === id).name,
      ok: 'Rename',
    }));
  if (v === 'ren' && !name) return;
  await saveTeamRows(
    teamRows().flatMap((r) => {
      if (!r.folder || r.folder.id !== id) return [r];
      if (v === 'del') return r.teams.map((t) => ({ teams: [t] }));
      return [{ ...r, folder: { ...r.folder, name: name.slice(0, 40) } }];
    }),
  );
}
$('dside').addEventListener('contextmenu', (e) => {
  const b = e.target.closest('[data-tf],[data-s]:not([data-s=""])');
  if (!b) return;
  e.preventDefault();
  const { tf, s } = b.dataset;
  (tf ? teamFolderMenu(tf, menuSpot(e)) : teamMenu(s, menuSpot(e))).catch((x) => toast(x.message));
});
