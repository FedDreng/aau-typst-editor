/*
 * The preview: separate pages with gaps between them; double-click text to jump
 * to the source.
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
      const k = a.name.toLowerCase(),
        v = a.value.trim().toLowerCase();
      if (
        k.startsWith('on') ||
        ((k === 'href' || k === 'xlink:href' || k === 'src') &&
          /^(javascript|vbscript|data:text\/html)/.test(v))
      )
        n.removeAttribute(a.name);
    }
  });
}
function renderPreview(text) {
  wcSoon();
  if (text.length > 4e6 && !supLimited()) {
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
    if (keepPg && !keepPg.has(i)) return;
    const w = parseFloat(p.getAttribute('data-page-width')) || 595,
      h = parseFloat(p.getAttribute('data-page-height')) || 842;
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('class', 'pg');
    s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.style.aspectRatio = w + ' / ' + h;
    p.setAttribute('transform', 'translate(0, 0)');
    s.appendChild(p);
    frag.appendChild(s);
  });
  const sl = host.scrollLeft;
  host.replaceChildren(frag);
  host.scrollTop = st;
  host.scrollLeft = sl;
}
