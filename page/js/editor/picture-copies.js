/*
 * Smaller copies of big pictures, for the compiler.
 *
 * Typst unpacks every picture in full while it compiles (a 3840 × 3840 screenshot is 60 MB in the
 * compiler, which never gives memory back), and writes all of it into each preview. So the
 * preview's compiles get a copy of each big PNG or JPEG that is a whole number of times smaller
 * (2, 3, … so its shape stays exactly the same), with EXIF that gives it a DPI that many times
 * lower: Typst then sets it at exactly the same size on the page. The PDF and the page exports get
 * the originals (prepare(true) in typst-queue.js). Copies are kept in this browser, like pictures.
 */

const PV_PIC_MAX = 2400, // pixels on the long side the copies go down to
  PV_PIC_V = 1; // the way copies are made: a new number makes them again
const pvPics = new Map(); // file name → {src: the original's bytes, out: what the compiler gets}

const pvAt = (b, i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
// EXIF (a TIFF block at b[a, end)): the DPI Typst takes from it (the larger of x and y, as a
// fraction [num, den]; the unit is not looked at), and its orientation. bad: unreadable.
function picExif(b, a, end) {
  if (a + 8 > end || !(pvAt(b, a, 'II') || pvAt(b, a, 'MM'))) return { bad: true };
  const le = b[a] === 0x49,
    u16 = (i) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]),
    u32 = (i) =>
      le
        ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 16777216
        : b[i] * 16777216 + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  const ifd = a + u32(a + 4);
  if (ifd + 2 > end) return { bad: true };
  const out = {},
    res = [];
  for (let k = 0, n = u16(ifd); k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > end) return { bad: true };
    const tag = u16(e);
    if ((tag === 0x011a || tag === 0x011b) && u16(e + 2) === 5) {
      const o = a + u32(e + 8);
      if (o + 8 > end) return { bad: true };
      res.push([u32(o), u32(o + 4)]);
    } else if (tag === 0x0112) out.turn = u16(e + 8);
  }
  if (res.some(([n, d]) => !n || !d)) return { bad: true };
  if (res.length) out.dpi = res.reduce((x, y) => (y[0] / y[1] > x[0] / x[1] ? y : x));
  return out;
}
// A PNG's or JPEG's size in pixels and its DPI as Typst reads it, a fraction [num, den]: from EXIF,
// else a JPEG's JFIF density, else a PNG's pHYs, else 72; always the larger of x and y (checked
// against the Typst in this editor). null: not a PNG or JPEG, or something odd about it.
function picInfo(b) {
  const be16 = (i) => (b[i] << 8) | b[i + 1],
    be32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  let w = 0,
    h = 0,
    exif = null,
    other = null,
    kind = '';
  if (b.length > 33 && be32(0) === 0x89504e47) {
    kind = 'png';
    for (let i = 8; i + 12 <= b.length;) {
      const len = be32(i),
        t = be32(i + 4);
      if (t === 0x49484452)
        [w, h] = [be32(i + 8), be32(i + 12)]; // IHDR
      else if (t === 0x70485973 && b[i + 16] === 1)
        other = [Math.max(be32(i + 8), be32(i + 12)) * 254, 10000]; // pHYs, dots per metre
      else if (t === 0x65584966)
        exif = picExif(b, i + 8, i + 8 + len); // eXIf
      else if (t === 0x49454e44) break; // IEND
      i += 12 + len;
    }
  } else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    kind = 'jpeg';
    for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m === 0xff) {
        i++;
        continue;
      }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
        i += 2;
        continue;
      }
      const len = be16(i + 2),
        s = i + 4;
      if (m === 0xe0 && pvAt(b, s, 'JFIF\0')) {
        const d = Math.max(be16(s + 8), be16(s + 10));
        if (d && b[s + 7] === 1) other = [d, 1];
        else if (d && b[s + 7] === 2) other = [d * 254, 100]; // dots per cm
      } else if (m === 0xe1 && pvAt(b, s, 'Exif\0\0') && !exif)
        exif = picExif(b, s + 6, i + 2 + len);
      else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        [h, w] = [be16(s + 1), be16(s + 3)]; // the frame's size
        break;
      }
      i += 2 + len;
    }
  } else return null;
  if (!w || !h || (exif && exif.bad)) return null;
  return { kind, w, h, dpi: (exif && exif.dpi) || other || [72, 1], turn: exif && exif.turn };
}
// how many times smaller the copy is: the least whole number that gets it to PV_PIC_MAX, or as
// close as one can that divides both sides (else its shape would change a little); 0: none
function picStep(w, h) {
  if (Math.max(w, h) <= PV_PIC_MAX) return 0;
  const fits = (m) => w % m === 0 && h % m === 0;
  for (let m = 2; m <= 8; m++) if (fits(m) && Math.max(w, h) / m <= PV_PIC_MAX) return m;
  for (let m = 8; m >= 2; m--) if (fits(m)) return m;
  return 0;
}
// EXIF (little-endian TIFF) with only a DPI: x = y = num / den per inch
function picExifBytes(num, den) {
  const t = new Uint8Array(58),
    v = new DataView(t.buffer);
  t.set([0x49, 0x49, 42, 0]);
  v.setUint32(4, 8, true);
  v.setUint16(8, 3, true); // 3 entries; their values start at 8 + 2 + 36 + 4 = 50 (one is shared)
  [
    [0x011a, 5, 1, 50],
    [0x011b, 5, 1, 50],
    [0x0128, 3, 1, 2], // the unit: inches
  ].forEach(([tag, type, n, val], k) => {
    const e = 10 + k * 12;
    v.setUint16(e, tag, true);
    v.setUint16(e + 2, type, true);
    v.setUint32(e + 4, n, true);
    if (type === 3) v.setUint16(e + 8, val, true);
    else v.setUint32(e + 8, val, true);
  });
  v.setUint32(50, num, true);
  v.setUint32(54, den, true);
  return t;
}
// a PNG with its pHYs and eXIf taken out and our EXIF put in after the IHDR
function pngWithExif(b, ex) {
  const be32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0,
    parts = [b.subarray(0, 33)];
  const ch = new Uint8Array(12 + ex.length),
    v = new DataView(ch.buffer);
  v.setUint32(0, ex.length);
  ch.set([0x65, 0x58, 0x49, 0x66], 4); // eXIf
  ch.set(ex, 8);
  v.setUint32(8 + ex.length, crc32(ch.subarray(4, 8 + ex.length)));
  parts.push(ch);
  for (let i = 33; i + 12 <= b.length;) {
    const len = be32(i),
      t = be32(i + 4);
    if (t !== 0x70485973 && t !== 0x65584966) parts.push(b.subarray(i, i + 12 + len));
    i += 12 + len;
  }
  return pvJoin(parts);
}
// a JPEG with our EXIF put in after its start (a browser writes none of its own)
function jpegWithExif(b, ex) {
  const seg = new Uint8Array(10 + ex.length);
  seg.set([0xff, 0xe1, (ex.length + 8) >> 8, (ex.length + 8) & 255]);
  seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // Exif\0\0
  seg.set(ex, 10);
  return pvJoin([b.subarray(0, 2), seg, b.subarray(2)]);
}
function pvJoin(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
// the smaller copy, or null (it can't be made here, or it didn't come out right)
async function picShrink(data, info, m) {
  const num = info.dpi[0],
    den = info.dpi[1] * m;
  if (num > 0xffffffff || den > 0xffffffff) return null;
  const bm = await createImageBitmap(new Blob([data], { type: 'image/' + info.kind }));
  const cv = document.createElement('canvas');
  cv.width = info.w / m;
  cv.height = info.h / m;
  const ok = bm.width === info.w && bm.height === info.h;
  if (ok) {
    const cx = cv.getContext('2d');
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(bm, 0, 0, cv.width, cv.height);
  }
  bm.close();
  const blob = ok && (await new Promise((r) => cv.toBlob(r, 'image/' + info.kind, 0.92)));
  cv.width = cv.height = 0;
  if (!blob || blob.type !== 'image/' + info.kind) return null;
  const raw = new Uint8Array(await blob.arrayBuffer()),
    ex = picExifBytes(num, den),
    out = info.kind === 'png' ? pngWithExif(raw, ex) : jpegWithExif(raw, ex);
  return picSame(out, info, m) ? out : null;
}
// whether `out` reads as the original made m times smaller, at the same size on the page
function picSame(out, info, m) {
  const o = picInfo(out);
  return (
    !!o &&
    o.kind === info.kind &&
    o.w * m === info.w &&
    o.h * m === info.h &&
    o.dpi[0] === info.dpi[0] &&
    o.dpi[1] === info.dpi[1] * m &&
    !(o.turn && o.turn !== 1)
  );
}
// What the preview's compile gets for the file `n` with the bytes `data`: a smaller copy if it is a
// big PNG or JPEG (made once, then kept), else the file itself.
async function pvPicFor(n, data) {
  const c = pvPics.get(n);
  if (c && c.src === data) return c.out;
  let out = data;
  const ext = (/\.(png|jpe?g)$/i.exec(n) || [])[1],
    info = ext && typeof createImageBitmap === 'function' ? picInfo(data) : null,
    m =
      info && info.kind === (ext.toLowerCase() === 'png' ? 'png' : 'jpeg') && !(info.turn > 1)
        ? picStep(info.w, info.h)
        : 0;
  if (m) {
    const meta = assets.get(n) || {},
      base = proj && proj.id ? pvcUrl('small', proj.id, n) + '/' : '',
      url = base && base + encodeURIComponent(`${PV_PIC_V}-${meta.v || 0}-${data.length}`);
    const r = await pvcGet(PVC_SMALL, url),
      kept = r && new Uint8Array(await r.arrayBuffer());
    if (kept && picSame(kept, info, m)) out = kept;
    else
      try {
        const s = await picShrink(data, info, m);
        if (s) {
          out = s;
          pvcPut(PVC_SMALL, url, s, PVC_KEEP_ASSETS, base);
        }
      } catch {}
  }
  pvPics.set(n, { src: data, out });
  return out;
}
