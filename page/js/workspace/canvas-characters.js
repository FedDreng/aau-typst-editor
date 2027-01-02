/*
 * Characters from a screenplay on the canvas: a card that is a live view of a
 * character in a .final file of another project. On the card are `proj` (the
 * project's code), `file`, `rid` (the character's record id) and `name` (as it was
 * when it was put here, shown while the script loads). What is written about the
 * character and the picture are kept in the script, and typing in the card changes
 * them there (see linked.js).
 */

// `changed`: called from then on when the script changes.
// → { L, rec, nm: the name, cast: speeches and words } or { L, wait } or { L, gone }
function cvCharInfo(c, changed) {
  const L = lkOpen(c.proj);
  if (changed) L.subs.add(changed);
  if (!L.synced) return { L, wait: true };
  const r = lkFinal(L, c.file);
  if (!r) return { L, gone: 'file' };
  const rec = r.doc.characters.find((x) => x.id === c.rid);
  if (!rec) return { L, gone: 'char' };
  const nm = String(rec.name || '')
    .trim()
    .toUpperCase();
  if (!r.cast) r.cast = FL.cast(r.doc);
  return { L, rec, nm, cast: r.cast.find((x) => x.name === nm) };
}
// everything the card shows, as text: it is drawn again when this is different
function cvCharSig(c, changed) {
  const { L, wait, gone, rec, cast } = cvCharInfo(c, changed);
  return JSON.stringify([
    wait,
    gone,
    rec,
    cast && [cast.speeches, cast.words],
    rec && rec.img ? L.assets.get(rec.img) : null,
  ]);
}
// the card as plain text, for copying and exporting
function cvCharText(c) {
  const { nm, rec } = cvCharInfo(c);
  return [nm || c.name, rec && rec.desc, rec && rec.notes].filter(Boolean).join('\n\n');
}

// the picture (or the first letter) covers the whole left side, the text is next to it
function cvCharHtml(c, canEdit) {
  const { nm: inScript, wait, gone, rec, cast } = cvCharInfo(c),
    nm = inScript || c.name || 'Character';
  const html = (meta, more = '') =>
    `<div class="cv-chp" style="--h:${spHue(nm)}">` +
    esc((nm.match(/[A-Z0-9]/i) || ['?'])[0].toUpperCase()) +
    `<img alt="" draggable="false" hidden></div>` +
    `<div class="cv-chb"><b>${esc(nm)}</b>` +
    `<small>${meta}</small>${more}</div>`;
  const line = (cls, t) => (t ? `<div class="${cls}">${esc(t)}</div>` : '');

  if (wait) return html('Loading the script…');
  if (gone) {
    const why = gone === 'file' ? 'The script is no longer there' : 'No longer in the script';
    return html('Character', line('cv-chd miss', why));
  }
  const spoken =
    cast &&
    `${cast.speeches} ${cast.speeches === 1 ? 'speech' : 'speeches'} · ` +
      `${cast.words.toLocaleString()} words`;
  const empty = !rec.desc && !rec.notes && canEdit;
  return html(
    spoken || 'Not in the script yet',
    line('cv-chd', rec.desc) +
      line('cv-chn', rec.notes) +
      line('cv-chd cv-ph', empty && 'Double-click to describe them'),
  );
}
// puts the picture on card `el`, when there is one
async function cvCharPicture(el, c) {
  const { L, rec } = cvCharInfo(c),
    img = el.querySelector('.cv-chp img'),
    url = rec && rec.img && (await lkPicUrl(L, rec.img).catch(() => null));
  if (url) img.src = url;
  img.hidden = !url;
}

/* ---- typing in the card ---- */
const cvCharField = (f, name, hint) =>
  `<textarea class="cv-ta" rows="1" data-f="${f}" aria-label="${name}" ` +
  `placeholder="${hint}"></textarea>`;
// What is written in the fields is saved in the script while you type, and by the function that
// this gives back. `save(patch)` saves, `grew()` is called when a field gets taller.
function cvCharFields(fields, rec, save, grew) {
  const was = {}; // what the script has, so only what you changed is saved
  let timer = 0;
  const saveNow = () => {
    clearTimeout(timer);
    const patch = {};
    for (const { dataset, value } of fields)
      if (value !== was[dataset.f]) patch[dataset.f] = was[dataset.f] = value;
    if (Object.keys(patch).length) save(patch);
  };
  const grow = (t) => {
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
    grew();
  };
  for (const t of fields) {
    t.value = was[t.dataset.f] = rec[t.dataset.f] || '';
    grow(t);
    t.addEventListener('input', () => {
      grow(t);
      clearTimeout(timer);
      timer = setTimeout(saveNow, 900);
    });
  }
  return saveNow;
}
// The buttons on the picture: add or change it, and remove it.
function cvCharPicButtons(el, c, save) {
  const box = document.createElement('span');
  box.className = 'cv-chx';
  box.innerHTML =
    `<button type="button">${wsIc('image', 15)}<span></span></button>` +
    `<button type="button" title="Remove the picture" aria-label="Remove the picture">` +
    `${wsIc('trash', 15)}</button>`;
  el.querySelector('.cv-chp').append(box);
  const [pick, remove] = box.children;
  const paint = () => {
    const { rec } = cvCharInfo(c),
      has = !!(rec && rec.img);
    pick.querySelector('span').textContent = has ? 'Change' : 'Add picture';
    remove.hidden = !has;
    cvCharPicture(el, c);
  };
  const set = (img) => {
    if (save({ img }) && box.isConnected) paint();
  };
  pick.onclick = async () => {
    const img = await lkPickPic(cvCharInfo(c).L);
    if (img) set(img);
  };
  remove.onclick = () => set(null);
  paint();
}
// Turns what is written on card `el` into text fields where it stands, and puts buttons on the
// picture. `field`: where the cursor goes, 'desc' or 'notes'. `leave(byKey)` is called when you are
// done; the card has to be drawn again then. → a function that saves and stops
function cvCharEdit(el, c, field, { grew, leave }) {
  const { L, rec } = cvCharInfo(c),
    body = el.querySelector('.cv-chb');
  const save = (patch) => {
    const ok = lkRecSet(L, c.file, 'characters', c.rid, patch);
    if (!ok) toast('The script could not be changed');
    return ok;
  };
  body.querySelectorAll('.cv-chd,.cv-chn').forEach((n) => n.remove());
  body.insertAdjacentHTML(
    'beforeend',
    cvCharField('desc', 'Who they are', 'Who they are: age, look, what they want…') +
      cvCharField('notes', 'Notes', 'Notes'),
  );
  const fields = [...body.querySelectorAll('textarea')],
    saveText = cvCharFields(fields, rec, save, grew);
  cvCharPicButtons(el, c, save);

  let over = false;
  el.onkeydown = (e) => {
    if (e.key !== 'Escape' && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) return;
    e.preventDefault();
    e.stopPropagation();
    leave(true);
  };
  // (from one field to the other is not leaving)
  for (const t of fields)
    t.addEventListener('blur', () =>
      setTimeout(() => {
        if (!over && !el.contains(document.activeElement)) leave(false);
      }, 80),
    );
  // a press in here is not for the canvas, and one on a button leaves the cursor where it is
  el.onpointerdown = (e) => e.stopPropagation();
  el.onmousedown = (e) => {
    if (!e.target.closest('textarea')) e.preventDefault();
  };
  const first = fields.find((t) => t.dataset.f === field) || fields[0];
  first.focus({ preventScroll: true });
  first.setSelectionRange(first.value.length, first.value.length);
  return () => {
    over = true;
    saveText();
    el.onkeydown = el.onpointerdown = el.onmousedown = null;
  };
}
