/*
 * Thumbnails for the dashboard: a picture of a project's first page, made after
 * it compiles.
 */

let thumbT = null,
  thumbSig = '';
function scheduleThumb() {
  clearTimeout(thumbT);
  thumbT = setTimeout(uploadThumb, 4000);
}
async function uploadThumb() {
  clearTimeout(thumbT);
  thumbT = null;
  if (!proj || !proj.canEdit || proj.ws) return;
  const code = proj.code,
    pg = $('view').querySelector('svg.pg'),
    defs = $('view').querySelector('svg.typst-defs');
  if (!pg || !defs || !pg.firstElementChild) return;
  try {
    const vb = pg.getAttribute('viewBox').split(' ').map(Number),
      W = vb[2],
      H = vb[3];
    const out = document.createElementNS(SVGNS, 'svg');
    out.setAttribute('xmlns', SVGNS);
    out.setAttribute('viewBox', `0 0 ${W} ${H}`);
    out.setAttribute('width', W);
    out.setAttribute('height', H);
    [...defs.children].forEach((c) => out.appendChild(c.cloneNode(true)));
    const p = pg.firstElementChild.cloneNode(true);
    p.querySelectorAll('foreignObject').forEach((x) => x.remove());
    // pictures as data: links again: a picture made from SVG can't load the preview's blob: links
    for (const im of p.querySelectorAll('image'))
      for (const at of ['href', 'xlink:href']) {
        const u = im.getAttribute(at);
        if (u && u.startsWith('blob:')) {
          const d = await pvImgData(u);
          if (d) im.setAttribute(at, d);
          else im.removeAttribute(at);
        }
      }
    out.appendChild(p);
    const xml = new XMLSerializer().serializeToString(out);
    let h = 5381;
    for (let i = 0; i < xml.length; i++) h = ((h << 5) + h + xml.charCodeAt(i)) | 0;
    const sig = code + ':' + xml.length + ':' + h;
    if (sig === thumbSig) return;
    const img = new Image(),
      url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = () => no(new Error('thumbnail'));
      img.src = url;
    });
    URL.revokeObjectURL(url);
    const tw = 360,
      th = Math.max(1, Math.round((tw * H) / W)),
      cv = document.createElement('canvas');
    cv.width = tw;
    cv.height = th;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, tw, th);
    cx.drawImage(img, 0, 0, tw, th);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    if (!blob || blob.size > 390000) return;
    await api('POST', 'thumb/' + code, await blob.arrayBuffer(), 'bin-up');
    thumbSig = sig;
    if (mode === 'dash') loadDash(true);
  } catch (e) {}
}
const thumbCache = new Map(); // project id → { v: which version of the picture, url: its promise }
// The address of project `d`'s picture, or null when it has none.
function thumbUrl(d) {
  if (!d.thumb) return Promise.resolve(null);
  const got = thumbCache.get(d.id);
  if (got && got.v === d.thumb) return got.url;
  const url = fetch('/api/thumb/' + encodeURIComponent(d.id) + '?v=' + d.thumb, {
    headers: { Authorization: 'Bearer ' + token },
  })
    .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
    .catch(() => null);
  const now = { v: d.thumb, url };
  thumbCache.set(d.id, now);
  url.then((u) => {
    if (!u && thumbCache.get(d.id) === now) thumbCache.delete(d.id); // it may work next time
    // an older picture of the same project is not needed any more
    if (u && got) got.url.then((old) => old && URL.revokeObjectURL(old));
  });
  return url;
}
async function loadThumbs(ds) {
  await Promise.all(
    ds.map(async (d) => {
      const u = await thumbUrl(d),
        img = u && document.querySelector(`#dmain img[data-id="${d.id}"]`);
      if (!img) return;
      img.src = u;
      img.classList.add('on');
    }),
  );
}
