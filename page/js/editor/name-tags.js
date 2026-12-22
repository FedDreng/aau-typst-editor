// Name tags on collaborators' cursors in the editor.
// A tag shows the person's name while they move or type, then folds up into a small coloured
// flag after a moment, so it does not sit on top of the text for everyone else.
// Hovering over the flag opens the tag again. The look is in preview-and-tiles.css.

const NAME_TAG_MS = 2500; // how long a tag stays open after the person last moved
const nameTagCursors = new Map(); // client id -> their last cursor (as JSON), to spot real moves
const nameTagTimers = new Map(); // "colour|name" -> the timer that folds that tag again

// Runs on every change of what collaborators share (cursor, open file, name ...).
// Only a moved cursor opens the tag.
function nameTagsMoved({ added, updated, removed }) {
  const aw = provider && provider.awareness;
  if (!aw) return;
  for (const id of removed) nameTagCursors.delete(id);
  for (const id of added.concat(updated)) {
    if (id === aw.clientID) continue;
    const s = aw.getStates().get(id);
    const cur = JSON.stringify((s && s.cursor) || null);
    if (cur === nameTagCursors.get(id)) continue;
    nameTagCursors.set(id, cur);
    if (s && s.cursor && s.user) openNameTag(s.user);
  }
}

// The cursor elements of one person. The editor draws them itself and does not say whose they
// are, so they are found by their colour and the name written in the tag.
function nameTagCarets(user) {
  const probe = document.createElement('span');
  probe.style.color = user.color || '#30bced'; // the browser writes the colour as rgb(...)
  const color = probe.style.color,
    name = user.name || 'Anonymous';
  return [...document.querySelectorAll('#editor .cm-ySelectionCaret')].filter((c) => {
    const info = c.querySelector('.cm-ySelectionInfo');
    return c.style.backgroundColor === color && info && info.textContent === name;
  });
}

function openNameTag(user) {
  const key = (user.color || '') + '|' + (user.name || '');
  clearTimeout(nameTagTimers.get(key));
  // The editor redraws the cursor just after this change, so wait for that first.
  setTimeout(() => {
    for (const c of nameTagCarets(user)) c.classList.add('open');
  }, 0);
  nameTagTimers.set(
    key,
    setTimeout(() => {
      nameTagTimers.delete(key);
      for (const c of nameTagCarets(user)) c.classList.remove('open');
    }, NAME_TAG_MS),
  );
}
