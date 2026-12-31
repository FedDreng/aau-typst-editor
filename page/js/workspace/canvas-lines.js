/*
 * The lines between cards on the canvas: which sides they use, and their curve.
 * Only sums, nothing here touches the page. A card is its rectangle { x, y, w, h }.
 */

// Where a line touches a side of a card (x, y), and which way it leaves it (nx, ny).
function cvAnchor(r, side) {
  switch (side) {
    case 'top':
      return { x: r.x + r.w / 2, y: r.y, nx: 0, ny: -1 };
    case 'bottom':
      return { x: r.x + r.w / 2, y: r.y + r.h, nx: 0, ny: 1 };
    case 'left':
      return { x: r.x, y: r.y + r.h / 2, nx: -1, ny: 0 };
    default:
      return { x: r.x + r.w, y: r.y + r.h / 2, nx: 1, ny: 0 };
  }
}
// the way out of each side
const CV_OUT = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
// The sides a line from card `a` to card `b` uses → [side of a, side of b]. The ones that were
// chosen (fs, ts) count only while they face the other card.
function cvSides(a, b, fs, ts) {
  const [af, at] = cvAutoSides(a, b),
    dx = b.x + b.w / 2 - (a.x + a.w / 2),
    dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const f = fs && CV_OUT[fs] && CV_OUT[fs][0] * dx + CV_OUT[fs][1] * dy > 0 ? fs : af,
    t = ts && CV_OUT[ts] && -CV_OUT[ts][0] * dx - CV_OUT[ts][1] * dy > 0 ? ts : at;
  return [f, t];
}
// the two sides that face each other
function cvAutoSides(a, b) {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2),
    dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) / ((a.w + b.w) / 2) > Math.abs(dy) / ((a.h + b.h) / 2))
    return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}
// The curve between two of those places: `d` for a <path>, and `mid`, where its label goes.
function cvCurve(A, B) {
  const d = Math.hypot(B.x - A.x, B.y - A.y),
    o = cvClamp(d * 0.4, 36, 170);
  const c1 = { x: A.x + A.nx * o, y: A.y + A.ny * o },
    c2 = { x: B.x + B.nx * o, y: B.y + B.ny * o };
  return {
    d: `M${A.x} ${A.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${B.x} ${B.y}`,
    mid: { x: (A.x + 3 * c1.x + 3 * c2.x + B.x) / 8, y: (A.y + 3 * c1.y + 3 * c2.y + B.y) / 8 },
  };
}
// the arrow head at one of them
const cvArrow = (P) => {
  const deg = Math.round((Math.atan2(-P.ny, -P.nx) * 1800) / Math.PI) / 10;
  return (
    `<path class="cv-ar" d="M0 0L-12 -5.5L-12 5.5z" style="transform:translate(${P.x}px,` +
    `${P.y}px) rotate(${deg}deg) scale(var(--ak))"/>`
  );
};
