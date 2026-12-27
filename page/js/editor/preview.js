/*
 * Putting a whole preview on the page: separate pages with gaps between them, with scripts and
 * unsafe links taken out. After an edit, preview-diff.js changes only what is new.
 */

const SVGNS = 'http://www.w3.org/2000/svg';
function stripHandlers(t) {
  return t.indexOf(' onclick="') < 0
    ? t
    : t.replace(
        / onclick="handleTypstLocation\(this, ([-\d.eE+]+), ([-\d.eE+]+), ([-\d.eE+]+)\); return false"/g,
        ' data-goto="$1,$2,$3"',
      );
}
function cleanSvg(root) {
  root.querySelectorAll('script').forEach((n) => n.remove());
  root.querySelectorAll('a[target]').forEach((a) => a.setAttribute('rel', 'noopener noreferrer'));
  root.querySelectorAll('*').forEach((n) => {
    for (const a of [...n.attributes]) {
      // (a browser leaves out spaces, tabs and line breaks in a link, so "java\tscript:" runs too;
      // only the start of a long value is looked at)
      const k = a.name.toLowerCase(),
        v = a.value
          .slice(0, 4096)
          .replace(/[\x00-\x20]/g, '')
          .toLowerCase();
      if (
        k.startsWith('on') ||
        ((k === 'href' || k === 'xlink:href' || k === 'src') &&
          (/^(javascript|vbscript|data:text\/html)/.test(v) || (!v && a.value.length > 4096)))
      )
        n.removeAttribute(a.name);
    }
  });
}
function renderPreview(text) {
  // pictures become links first (see preview-images.js); new ones take a moment, once
  const t = pvImgLinks(text),
    shown = t.then ? t.then(renderPreviewText) : renderPreviewText(t);
  // the pages are counted once all of them are there: a long report takes seconds to build
  if (shown && shown.then) return shown.then(wcSoon);
  wcSoon();
}
// A preview of more than a few pages is updated page by page: only the pages that changed are
// built again (long-documents.js). Building all of them on every compile (an 18-page report is
// 3 MB of SVG and 43 000 elements) made typing lag.
function renderPreviewText(text) {
  if (text.length > 5e5 && !supLimited()) {
    const r = renderPreviewBig(text).catch((e) => {
      pvPrev = [];
      return false;
    });
    return r.then((ok) => {
      if (!ok) {
        pvPrev = [];
        renderPreviewSmall(text);
      }
    });
  }
  return renderPreviewSmall(text);
}
function renderPreviewSmall(text) {
  const host = $('view'),
    st = host.scrollTop,
    tmp = document.createElement('div');
  tmp.innerHTML = stripHandlers(text);
  cleanSvg(tmp);
  const root = tmp.querySelector('svg.typst-doc');
  const pages = root
    ? [...root.children].filter((n) => n.classList && n.classList.contains('typst-page'))
    : [];
  if (!pages.length) {
    host.replaceChildren(...tmp.childNodes);
    return;
  }
  pages.forEach((p) => p.remove());
  lastPageCount = pages.length;
  const keepPg = supKeep(pages.length);
  root.setAttribute('class', 'typst-defs');
  ['viewBox', 'width', 'height', 'data-width', 'data-height', 'style'].forEach((a) =>
    root.removeAttribute(a),
  );
  const frag = document.createDocumentFragment();
  frag.appendChild(root);
  pages.forEach((p, i) => {
    if (!keepPg || keepPg.has(i)) frag.appendChild(pvWrapPage(p)); // (preview-diff.js)
  });
  const sl = host.scrollLeft;
  pvPages().replaceChildren(frag); // (the zoom's box, see panes-and-zoom.js)
  pvSync();
  host.scrollTop = st;
  host.scrollLeft = sl;
}
