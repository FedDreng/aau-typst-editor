/*
 * Pictures in the preview. The compiler writes every picture into its preview as text
 * (href="data:image/png;base64,…"), again on every compile: megabytes for a report with photos.
 * Every page that changed was then parsed with its pictures inside, and the browser decoded them
 * again at full size (a 3840 × 3840 screenshot takes 60 MB once decoded), and old previews kept
 * that text alive. Here each picture becomes a blob: link instead, made once per project and the
 * same in every compile: a page is small text, a picture is decoded once, and a page that did not
 * change compares equal. A big picture is shown scaled down to what the preview can show (at most
 * PV_IMG_MAX pixels on its long side); its place and size on the page are set by the SVG, so
 * nothing moves, and the compiler and the PDF keep the original.
 */

const PV_IMG_MAX = 2400; // the widest page at 400 % zoom is about 3300 px; most pictures are less
const PV_IMG = 'data:image/';
const pvImgs = new Map(), // key (type, length and hash of the text) → {k, url, blob, n, h}
  pvImgUrl = new Map(); // url → the same entry (to find a picture's file, see pvAssetOf)

// A hash of s[a, b), as text. Pictures are hashed in steps of `step` characters (with their
// first and last 1024 in full): a changed picture changes much more than a few characters.
function pvHash(s, a = 0, b = s.length, step = 1) {
  let h1 = 0x811c9dc5 | 0,
    h2 = 0x9747b28c | 0;
  const mix = (i) => {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 ^= h2 >>> 13;
  };
  if (step === 1 || b - a < 4096) for (let i = a; i < b; i++) mix(i);
  else {
    for (let i = a; i < a + 1024; i++) mix(i);
    for (let i = a + 1024; i < b - 1024; i += step) mix(i);
    for (let i = b - 1024; i < b; i++) mix(i);
  }
  return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36);
}

// The pictures in a preview's text: [{a, b, end, mime, n, h, k}]. a: where the link starts, b:
// where its base64 starts, end: the quote after it. (Keys are made of short pieces only: a longer
// piece of the text would keep the whole text in memory.)
function pvImgFind(text) {
  const out = [];
  for (let i = text.indexOf(PV_IMG); i >= 0; i = text.indexOf(PV_IMG, i + 1)) {
    const end = text.indexOf('"', i),
      comma = text.indexOf(',', i);
    if (end < 0 || comma < 0 || comma > end) continue;
    const m = /^([\w+.-]{1,12});base64$/.exec(text.slice(i + PV_IMG.length, comma));
    if (!m) continue;
    const n = end - comma - 1,
      h = pvHash(text, comma + 1, end, 4);
    out.push({ a: i, b: comma + 1, end, mime: m[1], n, h, k: m[1] + ':' + n + ':' + h });
    i = end;
  }
  return out;
}

// A picture made smaller for the screen, or null if it is small enough (or can't be read)
async function pvImgShrink(blob) {
  if (typeof createImageBitmap !== 'function' || blob.size < 60000) return null;
  let bm;
  try {
    bm = await createImageBitmap(blob);
  } catch {
    return null;
  }
  const s = PV_IMG_MAX / Math.max(bm.width, bm.height);
  if (!(s < 1)) {
    bm.close();
    return null;
  }
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bm.width * s));
  cv.height = Math.max(1, Math.round(bm.height * s));
  const cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(bm, 0, 0, cv.width, cv.height);
  bm.close();
  // WebP keeps transparency and is small; a browser that can't write it gives a PNG
  const out = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.9));
  cv.width = cv.height = 0;
  return out;
}

// make the links for the pictures not seen yet, one at a time (each is decoded once, here)
async function pvImgMake(text, found) {
  const code = proj && proj.code;
  for (const f of found) {
    if (pvImgs.has(f.k)) continue;
    const bin = atob(text.slice(f.b, f.end)),
      bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    let blob = new Blob([bytes], { type: 'image/' + f.mime });
    if (f.mime !== 'svg+xml') blob = (await pvImgShrink(blob)) || blob;
    if ((proj && proj.code) !== code) return; // another project was opened meanwhile
    const e = { k: f.k, url: URL.createObjectURL(blob), blob, n: f.n, h: f.h };
    pvImgs.set(e.k, e);
    pvImgUrl.set(e.url, e);
  }
}

// The preview's text with links in place of its pictures (new ones are made first, so this may
// return a promise). Links of pictures no longer in the preview are let go, unless `part`: the text
// is only what changed (preview-diff.js), and the pages kept still show the others.
function pvImgLinks(text, part) {
  const found = pvImgFind(text);
  if (found.some((f) => !pvImgs.has(f.k)))
    return pvImgMake(text, found).then(() => pvImgPut(text, found, part));
  return pvImgPut(text, found, part);
}
function pvImgPut(text, found, part) {
  const parts = [],
    used = new Set();
  let last = 0;
  for (const f of found) {
    const e = pvImgs.get(f.k);
    if (!e) continue; // (a project switch while it was being made: left as it is)
    used.add(e);
    parts.push(text.slice(last, f.a), e.url);
    last = f.end;
  }
  if (!part) pvImgDrop(used);
  if (!parts.length) return text;
  parts.push(text.slice(last));
  return parts.join('');
}
// let go of the links no page of the preview shows any more (after it was patched)
function pvImgDropUnshown() {
  if (!pvImgs.size || !pvZ) return;
  const used = new Set();
  for (const im of pvZ.querySelectorAll('image'))
    for (const at of ['href', 'xlink:href']) {
      const e = pvImgUrl.get(im.getAttribute(at));
      if (e) used.add(e);
    }
  pvImgDrop(used);
}
// let go of the links not in `keep` (all of them when a project closes)
function pvImgDrop(keep) {
  for (const e of [...pvImgs.values()])
    if (!keep || !keep.has(e)) {
      URL.revokeObjectURL(e.url);
      pvImgs.delete(e.k);
      pvImgUrl.delete(e.url);
    }
}
// a picture of the preview as a data: link again (a picture made from the page's SVG, like the
// dashboard thumbnail, can't load blob: links)
function pvImgData(url) {
  const e = pvImgUrl.get(url);
  if (!e) return Promise.resolve(null);
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ok(null);
    r.readAsDataURL(e.blob);
  });
}
