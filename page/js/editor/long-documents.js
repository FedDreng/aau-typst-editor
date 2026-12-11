/*
 * Long documents: the preview is built page by page in small steps, and only the
 * pages that changed are rebuilt.
 */

let pvPrev = [],
  pvTok = 0;
function pvBigSplit(text) {
  const mk = '<g class="typst-page"',
    idx = [];
  let p = 0;
  while ((p = text.indexOf(mk, p)) >= 0) {
    idx.push(p);
    p += mk.length;
  }
  if (idx.length < 2) return null;
  let end = text.lastIndexOf('<script');
  if (end < idx[idx.length - 1]) end = text.lastIndexOf('</svg>');
  if (end < idx[idx.length - 1]) return null;
  return {
    head: text.slice(0, idx[0]),
    tail: text.slice(end),
    pages: idx.map((a, i) => text.slice(a, i + 1 < idx.length ? idx[i + 1] : end)),
  };
}
const pvPageEl = (src, w, h) => {
  const t = document.createElement('div');
  t.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
    stripHandlers(src) +
    '</svg>';
  cleanSvg(t);
  const p = t.firstChild && t.firstChild.firstChild;
  if (!p || !p.classList || !p.classList.contains('typst-page')) return null;
  const pw = parseFloat(p.getAttribute('data-page-width')) || 595,
    ph = parseFloat(p.getAttribute('data-page-height')) || 842;
  p.remove();
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('class', 'pg');
  s.setAttribute('viewBox', `0 0 ${pw} ${ph}`);
  s.style.aspectRatio = pw + ' / ' + ph;
  p.setAttribute('transform', 'translate(0, 0)');
  s.appendChild(p);
  return s;
};
/* glyph outlines already in the page stay where they are (replacing them makes the browser rebuild
   every page), only new ones are added */
function pvMergeDefs(oldRoot, newRoot) {
  const have = new Set();
  oldRoot.querySelectorAll('[id]').forEach((e) => have.add(e.id));
  const olds = [...oldRoot.children],
    news = [...newRoot.children];
  if (olds.length !== news.length) return false;
  for (let k = 0; k < news.length; k++) {
    const o = olds[k],
      nw = news[k];
    if (o.tagName !== nw.tagName) return false;
    for (const g of [...nw.children])
      if (g.id && !have.has(g.id)) {
        o.appendChild(g);
        have.add(g.id);
      }
  }
  return true;
}
async function renderPreviewBig(text) {
  const sp = pvBigSplit(text);
  if (!sp) return false;
  const tok = ++pvTok,
    host = $('view');
  const tmp = document.createElement('div');
  tmp.innerHTML = stripHandlers(sp.head + sp.tail);
  cleanSvg(tmp);
  const root = tmp.querySelector('svg.typst-doc');
  if (!root) return false;
  root.setAttribute('class', 'typst-defs');
  ['viewBox', 'width', 'height', 'data-width', 'data-height', 'style'].forEach((a) =>
    root.removeAttribute(a),
  );
  const n = sp.pages.length;
  lastPageCount = n;
  const kids = host.children,
    okShape =
      kids.length >= 1 &&
      kids[0].classList &&
      kids[0].classList.contains('typst-defs') &&
      kids.length - 1 === pvPrev.length &&
      pvPrev.every((e, i) => kids[i + 1] === e.el);
  if (!okShape) {
    host.replaceChildren(root);
    pvPrev = [];
  } else if (!pvMergeDefs(kids[0], root)) host.replaceChild(root, kids[0]);
  let t0 = performance.now();
  const next = [];
  for (let i = 0; i < n; i++) {
    const src = sp.pages[i],
      old = pvPrev[i];
    if (old && old.s === src) {
      next.push(old);
      continue;
    }
    const el = pvPageEl(src);
    if (!el) continue;
    const cur = host.children[i + 1];
    if (cur && old && cur === old.el) host.replaceChild(el, cur);
    else if (cur) host.insertBefore(el, cur);
    else host.appendChild(el);
    next.push({ s: src, el });
    if (performance.now() - t0 > 12) {
      await new Promise((r) => setTimeout(r, 0));
      if (tok !== pvTok) return true;
      t0 = performance.now();
    }
  }
  while (host.children.length - 1 > next.length) host.lastChild.remove();
  pvPrev = next;
  return true;
}
