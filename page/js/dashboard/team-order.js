/*
 * Dragging your teams into the order you like (kept on the server, so it follows
 * you to other devices).
 */

let dragTeam = null;
const teamBtn = (e) =>
  e.target && e.target.closest
    ? e.target.closest('#dside [data-d=scope][data-s]:not([data-s=""])')
    : null;
const teamClear = () =>
  document
    .querySelectorAll('#dside .nav.dragging,#dside .nav.drop-before,#dside .nav.drop-after')
    .forEach((b) => b.classList.remove('dragging', 'drop-before', 'drop-after'));
const teamAfter = (b, e) => {
  const r = b.getBoundingClientRect();
  return matchMedia('(max-width:760px)').matches
    ? e.clientX > r.left + r.width / 2
    : e.clientY > r.top + r.height / 2;
};
document.addEventListener('dragstart', (e) => {
  const b = teamBtn(e);
  if (!b) return;
  dragTeam = b.dataset.s;
  e.dataTransfer.effectAllowed = 'move';
  try {
    e.dataTransfer.setData('text/plain', dragTeam);
  } catch {}
  b.classList.add('dragging');
});
document.addEventListener('dragover', (e) => {
  if (!dragTeam) return;
  const b = teamBtn(e);
  if (!b || b.dataset.s === dragTeam) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  document
    .querySelectorAll('#dside .nav.drop-before,#dside .nav.drop-after')
    .forEach((x) => x.classList.remove('drop-before', 'drop-after'));
  b.classList.add(teamAfter(b, e) ? 'drop-after' : 'drop-before');
});
document.addEventListener(
  'drop',
  async (e) => {
    if (!dragTeam) return;
    const b = teamBtn(e);
    const from = dragTeam;
    dragTeam = null;
    if (!b || b.dataset.s === from || !dd || !dd.teams) {
      teamClear();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    const after = teamAfter(b, e),
      list = dd.teams.filter((t) => t.code !== from),
      mv = dd.teams.find((t) => t.code === from);
    if (!mv) {
      teamClear();
      return;
    }
    const i = list.findIndex((t) => t.code === b.dataset.s);
    list.splice(i + (after ? 1 : 0), 0, mv);
    dd.teams = list;
    teamClear();
    renderDash();
    try {
      await api('PUT', 'teamorder', { order: list.map((t) => t.code) });
    } catch (x) {
      toast(x.message);
      loadDash(true);
    }
  },
  true,
);
document.addEventListener('dragend', () => {
  dragTeam = null;
  teamClear();
});
