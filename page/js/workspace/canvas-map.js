/*
 * The overview map in the corner of the canvas: every card as a small block, the
 * part you see as a frame, and a dot for everybody else's pointer.
 */

/* Draws it in the <canvas> of `box`. `view`: the part of the board you see; `cards`: [{ c: card,
   r: its rectangle }]; `pointers`: [{ p: place, color }].
   → { sc, ox, oy }: a place x, y of the board is at x * sc + ox, y * sc + oy on the map
   (nothing when the map has no size yet) */
function cvDrawMap(box, { view, cards, pointers }) {
  const cv = box.querySelector('canvas'),
    W = cv.clientWidth,
    H = cv.clientHeight;
  if (!W || !H) return;
  const dpr = window.devicePixelRatio || 1,
    pxW = Math.round(W * dpr),
    pxH = Math.round(H * dpr);
  if (cv.width !== pxW || cv.height !== pxH) {
    cv.width = pxW;
    cv.height = pxH;
  }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  // everything has to fit: the cards and the part you see, with some room around them
  let { x: x0, y: y0 } = view,
    x1 = x0 + view.w,
    y1 = y0 + view.h;
  for (const { r } of cards) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.04 + 10,
    w = x1 - x0 + 2 * pad,
    h = y1 - y0 + 2 * pad,
    sc = Math.min(W / w, H / h),
    ox = (W - w * sc) / 2 - (x0 - pad) * sc,
    oy = (H - h * sc) / 2 - (y0 - pad) * sc,
    onMap = (r) => [r.x * sc + ox, r.y * sc + oy, r.w * sc, r.h * sc];

  const cs = getComputedStyle(box),
    accent = cs.getPropertyValue('--accent').trim() || '#2563eb';
  for (const { c, r } of cards) {
    const hue = cvHue(c.color),
      group = cvKind(c) === 'group',
      [x, y, bw, bh] = onMap(r);
    g.fillStyle = hue == null ? cs.color : `hsl(${hue < 0 ? 215 : hue} 60% 55%)`;
    g.globalAlpha = group ? 0.12 : 0.55;
    g.fillRect(x, y, Math.max(1.5, bw), Math.max(1.5, bh));
    if (group) {
      g.globalAlpha = 0.4;
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, Math.max(1, bw - 1), Math.max(1, bh - 1));
    }
  }
  // the part you see
  g.strokeStyle = g.fillStyle = accent;
  g.lineWidth = 1.5;
  g.globalAlpha = 0.1;
  g.fillRect(...onMap(view));
  g.globalAlpha = 1;
  g.strokeRect(...onMap(view));
  for (const { p, color } of pointers) {
    if (!p) continue;
    g.fillStyle = color;
    g.beginPath();
    g.arc(p.x * sc + ox, p.y * sc + oy, 2.6, 0, 6.3);
    g.fill();
  }
  return { sc, ox, oy };
}
