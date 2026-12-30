/*
 * Dragging the teams in the side bar, and their folders, into the order you
 * like. A team dropped on the middle of another team makes a folder of the two;
 * dropped on a folder it goes in there. (The folders are in team-folders.js.)
 */

let dragTeam = null; // what is dragged: the data-… of its button, { s: team } or { tf: folder }
const teamBtn = (e) =>
  e.target && e.target.closest
    ? e.target.closest('#dside :is([data-d=scope][data-s]:not([data-s=""]),[data-tf])')
    : null;
const DROP_MARKS = ['drop-before', 'drop-after', 'drop-into'];
const teamClear = (marks = ['dragging', ...DROP_MARKS]) =>
  document.querySelectorAll('#dside .nav').forEach((b) => b.classList.remove(...marks));

// How far along the button the mouse is, from 0 to 1. (On a phone the teams are in a row.)
function alongBtn(b, e) {
  const r = b.getBoundingClientRect();
  return matchMedia('(max-width:760px)').matches
    ? (e.clientX - r.left) / r.width
    : (e.clientY - r.top) / r.height;
}
/* Where it would land: { b, how }, with `how` one of 'before', 'after' and 'into' the team or folder
   of the button b. Null where it cannot be dropped. */
function dropSpot(e) {
  const b = teamBtn(e);
  if (!b) return null;
  const { s, tf, in: inside } = b.dataset,
    at = alongBtn(b, e),
    half = at < 0.5 ? 'before' : 'after',
    third = at < 0.3 ? 'before' : at > 0.7 ? 'after' : 'into';
  if (dragTeam.tf) {
    // a folder does not go into another one: over an open folder it lands before or after all of it
    const other = tf || inside;
    if (other === dragTeam.tf) return null;
    if (!other || (tf && half === 'before')) return { b, how: half };
    const last = [...document.querySelectorAll(`#dside [data-in="${other}"]`)].pop();
    return { b: last || b, how: 'after' };
  }
  if (s && s === dragTeam.s) return null;
  if (inside) return { b, how: half };
  // (just below the name of an open folder is inside it)
  const open = tf && b.getAttribute('aria-expanded') === 'true';
  return { b, how: open && third === 'after' ? 'into' : third };
}

// Puts what was dragged there.
function dropTeam({ s: team, tf: folder }, { b, how }) {
  const { s: onTeam, tf: onFolder } = b.dataset;
  if (how === 'into' && onTeam) return newTeamFolder([onTeam, team]);
  if (how === 'into') return putTeamIn(team, onFolder);
  const rows = teamRows(),
    byFolder = (id) => rows.find((r) => r.folder && r.folder.id === id),
    target = onFolder ? byFolder(onFolder) : rowOfTeam(rows, onTeam),
    moved = folder ? byFolder(folder) : team && rowOfTeam(rows, team);
  if (!target || !moved) return; // the teams changed in the meantime
  const step = how === 'after' ? 1 : 0;
  if (folder) {
    rows.splice(rows.indexOf(moved), 1);
    rows.splice(rows.indexOf(target) + step, 0, moved);
    return saveTeamRows(rows);
  }
  const t = takeTeam(rows, team);
  if (target.folder && onTeam)
    target.teams.splice(target.teams.findIndex((x) => x.code === onTeam) + step, 0, t);
  else rows.splice(rows.indexOf(target) + step, 0, { teams: [t] });
  return saveTeamRows(rows);
}

document.addEventListener('dragstart', (e) => {
  const b = teamBtn(e);
  if (!b) return;
  dragTeam = { ...b.dataset };
  e.dataTransfer.effectAllowed = 'move';
  try {
    e.dataTransfer.setData('text/plain', dragTeam.s || dragTeam.tf);
  } catch {}
  b.classList.add('dragging');
});
document.addEventListener('dragover', (e) => {
  if (!dragTeam) return;
  teamClear(DROP_MARKS);
  const spot = dropSpot(e);
  if (!spot) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  spot.b.classList.add('drop-' + spot.how);
});
document.addEventListener(
  'drop',
  (e) => {
    if (!dragTeam) return;
    const spot = dd && dd.teams && dropSpot(e),
      moved = dragTeam;
    dragTeam = null;
    teamClear();
    if (!spot) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dropTeam(moved, spot);
  },
  true,
);
document.addEventListener('dragend', () => {
  dragTeam = null;
  teamClear();
});
