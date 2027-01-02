/*
 * Drawing on a picture of the canvas (the Draw button of canvas-picture.js): a
 * see-through sheet over the picture that keeps the lines you draw on it.
 */

const CV_PENS = ['#e5383b', '#f2a600', '#12a150', '#2f6fed', '#111318', '#ffffff'];
const CV_PEN_SIZES = [
  ['Thin', 3],
  ['Medium', 7],
  ['Thick', 16],
];

// Draws `lines` on ctx. A place on the picture goes from 0 to 1 in both directions, and a width is
// in thousandths of the longest side, so a line looks the same on a small screen as in the file.
function cvDrawLines(ctx, lines, w, h) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { color, size, pts } of lines) {
    const at = (i) => [pts[i][0] * w, pts[i][1] * h];
    ctx.strokeStyle = color;
    ctx.lineWidth = (size * Math.max(w, h)) / 1000;
    ctx.beginPath();
    ctx.moveTo(...at(0));
    // curves through the middle between two points, or a fast line gets corners
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = at(i),
        [x2, y2] = at(i + 1);
      ctx.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2);
    }
    ctx.lineTo(...at(pts.length - 1)); // one point only: a dot
    ctx.stroke();
  }
}

// Puts the sheet over `img`, in the box it is in. `changed()` is called after each line.
// → { pen: { color, size } to change, lines, undo(), clear(), remove() }
function cvDrawSheet(img, changed) {
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d'),
    lines = [],
    pen = { color: CV_PENS[0], size: CV_PEN_SIZES[1][1] };
  sheet.className = 'cv-sheet';
  img.after(sheet);
  let line = null, // the line being drawn
    raf = 0;
  const paint = () => {
    raf = 0;
    const w = Math.round(sheet.clientWidth * devicePixelRatio),
      h = Math.round(sheet.clientHeight * devicePixelRatio);
    // setting the size also wipes the sheet
    sheet.width = w;
    sheet.height = h;
    cvDrawLines(ctx, lines, w, h);
  };
  const soon = () => {
    if (!raf) raf = requestAnimationFrame(paint);
  };
  const add = (e) => {
    const r = sheet.getBoundingClientRect();
    line.pts.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
  };
  sheet.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || line) return;
    e.preventDefault();
    sheet.setPointerCapture(e.pointerId);
    line = { ...pen, pts: [], id: e.pointerId };
    lines.push(line);
    add(e);
    soon();
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!line || e.pointerId !== line.id) return;
    // the places between two frames too, for a fast hand
    const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const x of all.length ? all : [e]) add(x);
    soon();
  });
  const end = (e) => {
    if (!line || e.pointerId !== line.id) return;
    line = null;
    changed();
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
  const sizes = new ResizeObserver(soon); // the window changed size
  sizes.observe(sheet);
  const take = (n) => {
    if (line) return;
    lines.splice(lines.length - n, n);
    soon();
    changed();
  };
  return {
    pen,
    lines,
    undo: () => take(Math.min(1, lines.length)),
    clear: () => take(lines.length),
    remove() {
      sizes.disconnect();
      cancelAnimationFrame(raf);
      sheet.remove();
    },
  };
}
