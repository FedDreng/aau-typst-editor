/*
 * A project on the canvas: a card with its first page on the left and its name next
 * to it. The card keeps "project:CODE|Title" in `file` (see shell.js).
 */

// the project on card `c`, or undefined: it is gone, or the list of projects is not here yet
function cvProjOf(c) {
  const { code } = wsProjParts(c.file);
  return (wsProjects() || []).find((p) => codeIs(p, code));
}
// everything the card shows: it is drawn again when this is different
function cvProjSig(c) {
  const p = cvProjOf(c);
  return JSON.stringify([!!wsProjects(), p && [p.title, p.thumb, homeChanged(p.updated)]]);
}
function cvProjHtml(c) {
  const p = cvProjOf(c),
    title = (p || wsProjParts(c.file)).title || 'Untitled',
    gone = !p && !!wsProjects();
  return (
    `<div class="cv-pc"><div class="cv-pp">${wsIc('docs', 26)}` +
    `<img alt="" draggable="false" hidden></div>` +
    // (a long name_like_this may break after a _)
    `<div class="cv-pb"><b>${esc(title).replace(/_/g, '_<wbr>')}</b>` +
    (gone
      ? `<small class="miss">This project no longer exists</small>`
      : `<small>${p ? esc(homeChanged(p.updated)) : ''}</small>` +
        `<button type="button" class="cv-open" data-a="open">Open ${wsIc('arrow', 13)}</button>`) +
    `</div></div>`
  );
}
// puts the picture of the first page on card `el`
async function cvProjCover(el, c) {
  const p = cvProjOf(c),
    img = el.querySelector('.cv-pp img'),
    url = p && (await thumbUrl(p));
  if (!url) return;
  img.onload = () => {
    // as wide as the page is, so all of it shows
    img.parentNode.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight);
    img.hidden = false;
  };
  img.src = url;
}
