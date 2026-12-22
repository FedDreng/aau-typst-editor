/*
 * Dragging the panes to resize them (remembered), and zooming the preview.
 */

function gripDrag(grip, onMove) {
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('drag');
    document.body.classList.add('dragging');
    const mv = (ev) => onMove(ev.clientX),
      up = () => {
        grip.classList.remove('drag');
        document.body.classList.remove('dragging');
        grip.removeEventListener('pointermove', mv);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
      };
    grip.addEventListener('pointermove', mv);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}
const setSideW = (w) => {
  const mw = $('ed').clientWidth;
  w = Math.max(200, Math.min(w, Math.min(640, mw - 460)));
  $('side').style.width = w + 'px';
  return w;
};
const setEditW = (w) => {
  const mw =
    $('ed').clientWidth - ($('side').classList.contains('shut') ? 50 : $('side').offsetWidth);
  w = Math.max(220, Math.min(w, mw - 220));
  $('epane').style.flex = '0 1 ' + w + 'px';
  return w;
};
gripDrag($('sdiv'), (x) =>
  store.set('aau:sidew', String(Math.round(setSideW(x - $('side').getBoundingClientRect().left)))),
);
gripDrag($('divider'), (x) =>
  store.set('aau:editw', String(Math.round(setEditW(x - $('epane').getBoundingClientRect().left)))),
);
$('sdiv').ondblclick = () => {
  $('side').style.width = '';
  store.set('aau:sidew', '');
};
$('divider').ondblclick = () => {
  $('epane').style.flex = '';
  store.set('aau:editw', '');
};
function restorePanes() {
  if (innerWidth < 760) return;
  const a = parseFloat(store.get('aau:sidew')),
    b = parseFloat(store.get('aau:editw'));
  if (a) setSideW(a);
  if (b) setEditW(b);
}
/* ---------- zoom ----------
   The pages are laid out once, at the width they have at 100 % (as wide as the preview, at most
   PV_W), in a box (pvZ) that a CSS transform scales to the zoom. A box around it (pvS) has the
   scaled size, so the preview scrolls as far as the pages reach. Zooming never lays the pages out
   again (a long report has hundreds of thousands of elements).
   While a gesture goes on (wheel, pinch, the buttons) only pvZ's transform changes, and pvZ is a
   layer of its own (will-change), so the browser just moves and stretches what it drew (a little
   blurry). The scaled size and the scroll position wait until the gesture stops: setting them on
   every step made the browser lay out the preview each time. Then it is also drawn sharp.
   Pages out of view are skipped altogether (content-visibility in preview-and-tiles.css); without
   that, Chrome goes through all of them on every step, even if only the transform changes. */
const ZSTEPS = [0.4, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const PV_W = 820; // the widest the pages are at 100 %
let zoom = Math.min(4, Math.max(0.4, parseFloat(store.get('aau:zoom')) || 1)); // as shown now
let pvS = null, // the box with the scaled size of the pages
  pvZ = null, // in it, the pages at 100 %, scaled
  pvW = 0, // their width at 100 %
  pvH = 0, // and their height
  pvRoom = 0, // the preview's width inside its padding
  pvPad = [0, 0, 0], // its padding: left, top, bottom
  pvMoved = [0, 0]; // where the pages are moved to in pvS now
// the box the pages go in (made once; put back in the preview after a message was shown instead)
function pvPages() {
  const host = $('view');
  if (!pvZ) {
    pvS = document.createElement('div');
    pvS.className = 'pvs';
    pvZ = document.createElement('div');
    pvZ.className = 'pvz';
    pvS.appendChild(pvZ);
    if (typeof ResizeObserver === 'function') {
      // the pages' height changed (another preview): the scaled box follows
      new ResizeObserver((es) => {
        pvH = es[es.length - 1].contentRect.height;
        pvApply();
      }).observe(pvZ);
      // the preview's width changed: the pages' width at 100 % may change with it
      new ResizeObserver(() => pvMeasure() && pvApply()).observe(host);
    } else addEventListener('resize', pvSync);
  }
  if (host.firstChild !== pvS || host.childNodes.length !== 1) host.replaceChildren(pvS);
  if (!pvW) pvMeasure();
  return pvZ;
}
// the pages' width at 100 % from the preview's width (it lays them out again only if it changed)
function pvMeasure() {
  const host = $('view');
  if (!pvZ || !pvZ.isConnected || !host.clientWidth) return false; // (hidden: measured when shown)
  const cs = getComputedStyle(host);
  pvPad = [cs.paddingLeft, cs.paddingTop, cs.paddingBottom].map((p) => parseFloat(p) || 0);
  pvRoom = Math.max(0, host.clientWidth - pvPad[0] - (parseFloat(cs.paddingRight) || 0));
  const w = Math.round(Math.max(100, Math.min(PV_W, pvRoom)));
  if (w !== pvW) {
    pvW = w;
    pvZ.style.width = w + 'px';
  }
  return true;
}
// where the pages start, left of the box: in the middle while they are narrower than the preview
const pvTx = (z) => Math.max(0, (pvRoom - pvW * z) / 2);
function pvPlace(x, y) {
  pvMoved = [x, y];
  pvZ.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
}
// sizes the boxes for the zoom shown now (in the middle of a gesture: zoomEnd does it)
function pvApply() {
  if (!pvZ || !pvW || zoomGoal !== null) return;
  pvS.style.width = Math.max(pvRoom, pvW * zoom) + 'px';
  pvS.style.height = pvH * zoom + 'px';
  pvPlace(pvTx(zoom), 0);
}
// after new pages were put in: measured now, so the scroll position can be set straight away
function pvSync() {
  if (!pvMeasure()) return;
  pvH = pvZ.offsetHeight;
  pvApply();
}
// Shows zoom z, keeping the point at (ax, ay) of the preview (from its top left) where it is.
// In a gesture the preview is not scrolled: the pages are moved to where they will be once it is.
function zoomTo(z, ax, ay) {
  const host = $('view'),
    old = zoom;
  zoom = z;
  $('zval').textContent = Math.round(z * 100) + '%';
  if (!pvZ || !pvZ.isConnected || !pvW) return; // no pages: they come at this zoom
  // (all that is read comes before the pages change, so they are not laid out again for it)
  const sl = host.scrollLeft,
    st = host.scrollTop,
    // the point under (ax, ay), in the pages' own size (at 100 %)
    u = (sl + ax - pvPad[0] - pvMoved[0]) / old,
    v = (st + ay - pvPad[1] - pvMoved[1]) / old,
    // where the preview has to be scrolled to
    left = pvPad[0] + pvTx(z) + u * z - ax,
    top = pvPad[1] + v * z - ay;
  if (zoomGoal === null) {
    pvApply();
    host.scrollLeft = left;
    host.scrollTop = top;
    return;
  }
  // not further than it can be scrolled at this zoom, or the pages would jump at the end
  const maxLeft = Math.max(0, pvW * z - pvRoom),
    maxTop = Math.max(0, pvPad[1] + pvH * z + pvPad[2] - host.clientHeight);
  pvPlace(
    pvTx(z) + sl - Math.max(0, Math.min(left, maxLeft)),
    st - Math.max(0, Math.min(top, maxTop)),
  );
}
// Zoom to z at once, e.g. from the menu (the point at (ax, ay) stays where it is)
function setZoom(z, ax, ay) {
  zoomEnd();
  const host = $('view');
  z = Math.min(4, Math.max(0.4, Math.round(z * 100) / 100));
  if (z === zoom) return;
  zoomTo(
    z,
    ax === undefined ? host.clientWidth / 2 : ax,
    ay === undefined ? host.clientHeight / 2 : ay,
  );
  zoomSave();
}
// the zoom is remembered, but not on every step of a zoom gesture
let zoomSaveT = null;
function zoomSave() {
  clearTimeout(zoomSaveT);
  zoomSaveT = setTimeout(() => store.set('aau:zoom', String(zoom)), 400);
}

/* Smooth zoom with the mouse wheel, a trackpad pinch or the zoom buttons: at most one step a frame,
   and when no step came for a moment, the zoom is rounded to whole percents and drawn sharp. */
let zoomGoal = null, // where a gesture is going (null: none going on)
  zoomPt = [0, 0], // around which point
  zoomRaf = 0,
  zoomEndT = null;
function zoomSmooth(z, ax, ay) {
  z = Math.min(4, Math.max(0.4, z));
  if (zoomGoal === null && pvZ) {
    pvZ.style.willChange = 'transform';
    pvS.style.overflow = 'visible'; // (it keeps its size for now, and must not cut the pages off)
  }
  zoomGoal = z;
  zoomPt = [ax, ay];
  $('zval').textContent = Math.round(z * 100) + '%';
  if (!zoomRaf)
    zoomRaf = requestAnimationFrame(() => {
      zoomRaf = 0;
      if (zoomGoal !== null) zoomTo(zoomGoal, zoomPt[0], zoomPt[1]);
    });
  clearTimeout(zoomEndT);
  zoomEndT = setTimeout(zoomEnd, 180);
}
function zoomEnd() {
  if (zoomGoal === null) return;
  clearTimeout(zoomEndT);
  cancelAnimationFrame(zoomRaf);
  zoomRaf = 0;
  const z = Math.round(zoomGoal * 100) / 100;
  zoomGoal = null;
  zoomTo(z, zoomPt[0], zoomPt[1]);
  if (pvZ) {
    pvZ.style.willChange = '';
    pvS.style.overflow = '';
  }
  zoomSave();
}
// No text gets selected while a zoom goes on. (This used to be a class on the preview that turned
// selecting off in CSS; but Chrome passes that setting down to every element of every page, so it
// restyled all of them, hundreds of thousands in a long report, when a zoom began and again when it
// ended. Stopping the selection where it starts costs nothing.)
$('view').addEventListener('selectstart', (e) => {
  if (zoomGoal !== null) e.preventDefault();
});
// the + and - buttons: the next step from where the zoom is going (also in the middle of a zoom,
// so clicking quickly several times adds up), zoomed smoothly around the middle of the preview
const stepZoom = (dir) => {
  const now = zoomGoal !== null ? Math.round(zoomGoal * 100) / 100 : zoom;
  const i =
    dir > 0
      ? ZSTEPS.findIndex((x) => x > now + 0.005)
      : ZSTEPS.length - 1 - [...ZSTEPS].reverse().findIndex((x) => x < now - 0.005);
  const t = dir > 0 ? (i < 0 ? 4 : ZSTEPS[i]) : i >= ZSTEPS.length ? 0.4 : ZSTEPS[i];
  zoomCentre(t);
};
const zoomCentre = (z) => zoomSmooth(z, $('view').clientWidth / 2, $('view').clientHeight / 2);
$('zval').textContent = Math.round(zoom * 100) + '%';
$('zin').onclick = () => stepZoom(1);
$('zout').onclick = () => stepZoom(-1);
const ZPRE = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
function closeZmenu() {
  $('zmenu').hidden = true;
}
$('zval').onclick = (e) => {
  e.stopPropagation();
  const m = $('zmenu');
  if (!m.hidden) {
    closeZmenu();
    return;
  }
  m.innerHTML = ZPRE.map(
    (z) =>
      `<button data-z="${z}" class="${Math.abs(z - zoom) < 0.005 ? 'on' : ''}">` +
      `<span>${Math.round(z * 100)}%</span>` +
      (z === 1 ? '<small>fit width</small>' : '') +
      `</button>`,
  ).join('');
  m.hidden = false;
};
$('zmenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-z]');
  if (!b) return;
  e.stopPropagation();
  zoomCentre(parseFloat(b.dataset.z));
  closeZmenu();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#zoomctl')) closeZmenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeZmenu();
});
$('view').addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const r = $('view').getBoundingClientRect();
    const from = zoomGoal !== null ? zoomGoal : zoom;
    zoomSmooth(
      from * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.14 : 0.0055)),
      e.clientX - r.left,
      e.clientY - r.top,
    );
  },
  { passive: false },
);
