/*
 * Right-click on a project or a folder: a menu with what its tile can do. It
 * works wherever the tiles are: Projects, Favorites and the Dashboard.
 */

const menuIcon = (paths) =>
  `<svg class="wsi" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
// where the mouse is, as the place for a menu
const menuSpot = ({ clientX: x, clientY: y }) => {
  return { left: x, right: x, top: y, bottom: y, width: 0 };
};

// Each item's `v` is an action in `dact`, which gets the tile as if its own button was clicked.
function projectMenuItems(d) {
  const fav = favSet().has(d.id),
    // the folders of the place you are looking at are the only ones that are loaded
    canMove = !homeOn && dd.docs.some((x) => x.id === d.id);
  return [
    { v: 'open', t: 'Open', ic: 'projects' },
    { v: 'newtab', t: 'Open in a new tab', ic: 'link' },
    { sep: 1 },
    { v: 'fav', t: fav ? 'Remove from favorites' : 'Add to favorites', lead: menuIcon(DI.star) },
    { v: 'renproj', t: 'Rename…', ic: 'edit' },
    ...(canMove ? [{ v: 'moveproj', t: 'Move…', lead: menuIcon(DI.fold) }] : []),
    { sep: 1 },
    { v: 'delproj', t: 'Delete…', ic: 'trash', danger: true },
  ];
}
const FOLDER_MENU = [
  { v: 'open', t: 'Open', ic: 'projects' },
  { v: 'renfolder', t: 'Rename…', ic: 'edit' },
  { sep: 1 },
  { v: 'delfolder', t: 'Delete…', ic: 'trash', danger: true },
];

async function tileMenu(tile, at) {
  const d = tile.dataset.c && tileDoc(tile.dataset.c);
  if (!d && !tile.dataset.f) return;
  const v = await wsMenu(at, d ? projectMenuItems(d) : FOLDER_MENU);
  if (!v) return;
  if (v === 'open') return dact[tile.dataset.d](tile);
  if (v === 'newtab') return window.open(location.pathname + '#' + d.code, '_blank', 'noopener');
  await dact[v](v === 'fav' ? { dataset: { c: d.code, id: d.id } } : tile);
}
$('dash').addEventListener('contextmenu', (e) => {
  const tile = e.target.closest('.cell') && e.target.closest('.cell').querySelector('.tile');
  if (!tile) return;
  e.preventDefault();
  tileMenu(tile, menuSpot(e)).catch((err) => toast(err.message));
});
