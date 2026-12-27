/*
 * The preview after an edit: the compiler sends only what changed (Typst's incremental mode, as
 * typst.app's preview uses it; see typst-worker.js), and it is put into the pages already shown.
 */

/* What comes: the whole document as SVG, but each page that is the same as before is only
   <g class="typst-page" data-tid="X" data-reuse-from="X"></g>. A page that changed names the one
   it was (data-reuse-from), and inside it each part that is the same as before is named the same
   way, so the parts that did not change stay as they are and only the new ones are built.

   The worker keeps the document it sent last, and each answer has a tag; the page sends back the
   tag of the preview it shows. If the pages are not the ones of that answer any more (another
   project, an error, the kept preview of preview-cache.js), no tag is sent and all of it comes
   again. */
// the answer shown: its tag, for which project and file, and its pages
let pvIncr = { tag: '', pk: '', els: null };

function pvIncrForget() {
  pvIncr = { tag: '', pk: '', els: null };
}
// the tag of the preview shown now, if its pages are still the ones put in for it ('' if not)
function pvIncrHave(pk) {
  const els = pvIncr.els,
    kids = pvZ && pvZ.isConnected ? pvZ.children : null;
  if (!pvIncr.tag || pvIncr.pk !== pk || !els || !kids) return '';
  if (kids.length !== els.length + 1 || !kids[0].classList.contains('typst-defs')) return '';
  for (let i = 0; i < els.length; i++) if (kids[i + 1] !== els[i]) return '';
  return pvIncr.tag;
}
// all of the preview was just put in (renderPreview) from the answer tagged `tag`
function pvIncrMark(tag, pk) {
  const kids = pvZ && pvZ.isConnected ? [...pvZ.children] : [];
  if (!kids.length || !kids[0].classList.contains('typst-defs')) return pvIncrForget();
  const els = kids.slice(1);
  if (!els.every((s) => s.firstElementChild && s.firstElementChild.getAttribute('data-tid')))
    return pvIncrForget();
  pvIncr = { tag, pk, els };
}

// a page of the compiler's SVG in an <svg> of its own (the preview shows each page apart)
function pvWrapPage(p) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('class', 'pg');
  pvPageSize(s, p);
  p.setAttribute('transform', 'translate(0, 0)');
  s.appendChild(p);
  return s;
}
function pvPageSize(s, p) {
  const w = parseFloat(p.getAttribute('data-page-width')) || 595,
    h = parseFloat(p.getAttribute('data-page-height')) || 842,
    vb = `0 0 ${w} ${h}`;
  if (s.getAttribute('viewBox') === vb) return;
  s.setAttribute('viewBox', vb);
  s.style.aspectRatio = w + ' / ' + h;
}

// tid → the elements of `els` with it
function pvByTid(els, tidOf) {
  const m = new Map();
  for (const e of els) {
    const t = tidOf(e);
    if (!t) continue;
    const l = m.get(t);
    if (l) l.push(e);
    else m.set(t, [e]);
  }
  return m;
}
// One element for each time `news` names one in `pool`: a part named twice (two same lines, say)
// gets a copy, made before any of them is changed. Throws if one is not there (then all of the
// preview comes again).
function pvPoolFill(pool, news) {
  const want = new Map();
  for (const c of news) {
    const f = c.nodeType === 1 && c.getAttribute('data-reuse-from');
    if (f) want.set(f, (want.get(f) || 0) + 1);
  }
  for (const [f, n] of want) {
    const l = pool.get(f);
    if (!l) throw new Error('preview: a part to keep is missing');
    while (l.length < n) l.push(l[0].cloneNode(true));
  }
}
// `e` gets the attributes of `c` (where it is now, say), all but data-reuse-from
function pvSameAttrs(e, c) {
  for (const a of [...e.attributes])
    if (!c.hasAttributeNS(a.namespaceURI, a.localName)) e.removeAttributeNode(a);
  for (const a of c.attributes)
    if (a.name !== 'data-reuse-from' && e.getAttributeNS(a.namespaceURI, a.localName) !== a.value)
      e.setAttributeNS(a.namespaceURI, a.name, a.value);
}
// a part of the compiler's answer that is new: nothing in it may name a part to keep
function pvNewPart(c) {
  if (c.nodeType === 1 && c.querySelector('[data-reuse-from]'))
    throw new Error('preview: a new part names one to keep');
  return c;
}
// `prev` (shown) becomes `next` (the answer, which names it): its parts that are the same stay,
// the ones that changed are patched the same way, and new ones come from `next`
function pvPatchKids(prev, next) {
  const news = [...next.childNodes],
    pool = pvByTid(prev.children, (e) => e.getAttribute('data-tid'));
  pvPoolFill(pool, news);
  const out = news.map((c) => {
    const f = c.nodeType === 1 && c.getAttribute('data-reuse-from');
    if (!f) return pvNewPart(c);
    const e = pool.get(f).shift();
    if (c.getAttribute('data-tid') !== f) pvPatchKids(e, c);
    pvSameAttrs(e, c);
    return e;
  });
  const now = prev.childNodes;
  if (out.length !== now.length || out.some((x, i) => now[i] !== x)) prev.replaceChildren(...out);
}

let pvImgScanT = null;
// Puts what changed (`text`, the worker's answer) into the preview shown. → whether it could; if
// not, all of it is asked for again.
async function pvApplyDiff(text) {
  if (!pvIncrHave(pvIncr.pk)) return false;
  let t = pvImgLinks(text, true); // (the pages kept still show the other pictures)
  if (t.then) t = await t;
  const tmp = document.createElement('div');
  tmp.innerHTML = stripHandlers(t);
  cleanSvg(tmp);
  const root = tmp.querySelector('svg.typst-doc'),
    els = pvIncr.els;
  if (!root || !els || !pvZ) return false;
  const news = [...root.children].filter((n) => n.classList.contains('typst-page'));
  news.forEach((p) => p.remove());
  const pool = pvByTid(els, (s) => s.firstElementChild.getAttribute('data-tid'));
  try {
    pvPoolFill(pool, news);
  } catch {
    return false; // (nothing changed yet)
  }
  // new glyph outlines go with the others (the ones shown stay, see pvMergeDefs)
  if (!pvMergeDefs(pvZ.children[0], root)) return false;
  const out = [];
  try {
    for (const p of news) {
      const f = p.getAttribute('data-reuse-from');
      if (!f) {
        out.push(pvWrapPage(pvNewPart(p)));
        continue;
      }
      const s = pool.get(f).shift(),
        g = s.firstElementChild;
      if (p.getAttribute('data-tid') !== f) {
        pvPatchKids(g, p);
        reportPageKind.delete(s); // it can be another kind of page now (see table-editor.js)
      }
      pvSameAttrs(g, p);
      g.setAttribute('transform', 'translate(0, 0)'); // (each page is drawn on its own)
      pvPageSize(s, g);
      out.push(s);
    }
  } catch (e) {
    console.warn('Could not update the preview in place; building it again', e);
    return false;
  }
  // the pages in their order (a page put in or taken out moves only that one)
  const kids = pvZ.children;
  for (let i = 0; i < out.length; i++)
    if (kids[i + 1] !== out[i]) pvZ.insertBefore(out[i], kids[i + 1] || null);
  while (kids.length > out.length + 1) pvZ.lastChild.remove();
  pvIncr.els = out;
  pvPrev = []; // (long-documents.js's record of the pages no longer fits them)
  lastPageCount = out.length;
  wcSoon();
  // links of pictures no page shows any more go a little later (that looks through all pages)
  if (pvImgs.size) {
    clearTimeout(pvImgScanT);
    pvImgScanT = setTimeout(pvImgDropUnshown, 5000);
  }
  return true;
}
