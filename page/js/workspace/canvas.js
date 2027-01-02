/*
 * Canvas (WCV): an infinite board of notes, text, pictures, links, documents and
 * tasks, in the spirit of JSON Canvas. Boards inside boards, connections, groups
 * and columns, panning and zooming, the overview map, other people's pointers,
 * copy and paste, and JSON Canvas import and export.
 * Parts that stand on their own have files next to this one: canvas-look.js (kinds,
 * colours and the toolbar of a card), canvas-lines.js, canvas-map.js, canvas-files.js,
 * canvas-picture.js, canvas-draw.js, canvas-characters.js and canvas-projects.js.
 */

Object.assign(WSI, {
  board:
    '<rect x="3.5" y="4" width="7" height="16" rx="1.8"/><rect x="13.5" y="4" width="7" height="9" rx="1.8"/>',
  up2: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  front:
    '<rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2"/>' +
    '<path d="M5 15V6a1 1 0 0 1 1-1h9"/>',
  // not "back": that is the arrow of the screenplay setup
  toback:
    '<rect x="4" y="4" width="11" height="11" rx="2"/>' +
    '<rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" fill-opacity=".2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
});
// a board to open, or a group or column to show, once the canvas draws (from a script's notes)
let cvWantBoard = null;
const WCV = (function () {
  const SNAP = 8,
    KEYC = () => 'aau:ws:cv:' + ((proj && proj.id) || '') + (cur ? ':' + cur : '');
  let host = null,
    vp = null,
    world = null,
    gL = null,
    cL = null,
    eSvg = null,
    lL = null,
    curL = null, // the other people's pointers
    ui = null,
    ctxEl = null,
    mini = null,
    mctx = null;
  const V = { x: 0, y: 0, z: 1 };
  let mouse = { x: 0, y: 0 },
    cursors = new Map(),
    sel = new Set(),
    selE = null,
    tool = 'select',
    drag = null,
    editId = null,
    editNew = false,
    connect = null,
    space = false,
    pend = null,
    pre = null,
    clip = null,
    raf = 0,
    showMini = true,
    pointers = new Map(),
    lastClick = 0,
    drawn = 0;
  const els = new Map(),
    imgUrls = new Map();
  /* boards: a board is a card that opens into its own canvas; every card says which board it is on
     (bd), the main canvas has none */
  let cur = '';
  const bdOf = (c) => (c && c.bd) || '';
  const CARDS = () => WSD.cards().filter((c) => bdOf(c) === cur);
  const inCur = (id) => {
    const c = WSD.card(id);
    return !!c && bdOf(c) === cur;
  };
  const kids = (id) => WSD.cards().filter((c) => bdOf(c) === id);
  function descend(ids) {
    const out = new Set(ids),
      todo = [...ids];
    while (todo.length) {
      const id = todo.pop(),
        c = WSD.card(id);
      if (c && c.type === 'board')
        for (const k of kids(id))
          if (!out.has(k.id)) {
            out.add(k.id);
            todo.push(k.id);
          }
    }
    return out;
  }
  const trail = (id) => {
    const t = [];
    let x = id,
      n = 0;
    while (x && n++ < 60) {
      const c = WSD.card(x);
      if (!c) break;
      t.unshift(c);
      x = bdOf(c);
    }
    return t;
  };
  try {
    showMini = localStorage.getItem('aau:ws:cvmini') !== '0';
  } catch {}
  const snap = (v) => Math.round(v / SNAP) * SNAP;
  const nextZ = () => {
    let m = 0;
    for (const c of WSD.cards()) if (c.type !== 'group' && (c.z | 0) > m) m = c.z | 0;
    return m + 1;
  };
  const toWorld = (cx, cy) => {
    const r = vp.getBoundingClientRect();
    return { x: (cx - r.left - V.x) / V.z, y: (cy - r.top - V.y) / V.z };
  };
  const toScreen = (x, y) => ({ x: x * V.z + V.x, y: y * V.z + V.y });
  const vpSize = () => ({ w: vp ? vp.clientWidth : 1000, h: vp ? vp.clientHeight : 700 });
  /* ---- geometry ---- */
  function withContents(ids) {
    const out = new Set(ids),
      todo = [...ids].filter((id) => {
        const c = WSD.card(id);
        return c && c.type === 'group';
      }),
      all = CARDS();
    while (todo.length) {
      const gid = todo.pop(),
        gr = rectOf(gid);
      if (!gr) continue;
      for (const c of all) {
        if (out.has(c.id)) continue;
        const r = rectOf(c.id);
        if (
          r &&
          r.x >= gr.x - 1 &&
          r.y >= gr.y - 1 &&
          r.x + r.w <= gr.x + gr.w + 1 &&
          r.y + r.h <= gr.y + gr.h + 1
        ) {
          out.add(c.id);
          if (c.type === 'group') todo.push(c.id);
        }
      }
    }
    return out;
  }
  // a board is a small app icon: a rounded square (.cv-bt) with its name underneath, in at most two
  // lines; the name may be wider than the square
  const BW = 84,
    BH = 96,
    // in a column a board is a row as wide as the other cards there: `row` is that width
    BROW = 56;
  const boardSize = ({ row }) => (row ? { w: row, h: BROW } : { w: BW, h: BH });
  // A note is as tall as its text. 140 is the height every note used to get when it was made, so
  // only another height is one somebody chose.
  const NOTEH = 64,
    minHeight = (c, k) => (k === 'note' && (c.height | 0) === 140 ? NOTEH : c.height);
  function rectOf(id) {
    const c = WSD.card(id);
    if (!c) return null;
    const pv = pre && pre.get(id);
    if (pv) return pv;
    if (c.type === 'board') return { x: c.x || 0, y: c.y || 0, ...boardSize(c) };
    const el = els.get(id);
    return {
      x: c.x || 0,
      y: c.y || 0,
      w: c.width || (c.type === 'group' ? 480 : 240),
      h: (el && el.offsetHeight) || c.height || 120,
    };
  }
  const bboxOf = (ids) => {
    let a = 1e12,
      b = 1e12,
      c2 = -1e12,
      d = -1e12,
      n = 0;
    for (const id of ids) {
      const r = rectOf(id);
      if (!r) continue;
      n++;
      a = Math.min(a, r.x);
      b = Math.min(b, r.y);
      c2 = Math.max(c2, r.x + r.w);
      d = Math.max(d, r.y + r.h);
    }
    return n ? { x: a, y: b, w: c2 - a, h: d - b } : null;
  };
  /* ---- the picture: viewport ---- */
  let to = null, // where the view is gliding to, or null
    glideRaf = 0,
    glideAt = 0;
  // shows the view V at once
  function applyV() {
    to = null;
    paintV();
  }
  // Moves the view to x, y, z in a few quick steps, so your eyes can follow it.
  function glideTo(x, y, z) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(V, { x, y, z });
      return applyV();
    }
    to = { x, y, z };
    if (glideRaf) return;
    glideAt = performance.now();
    glideRaf = requestAnimationFrame(glideStep);
  }
  function glideStep() {
    glideRaf = 0;
    if (!to || !world) return;
    const now = performance.now(),
      // the part of the way to go now: the same speed on a 60 Hz and a 120 Hz screen
      part = 1 - Math.exp(-Math.max(8, now - glideAt) / 50),
      far = Math.max(Math.abs(to.x - V.x), Math.abs(to.y - V.y), Math.abs(to.z / V.z - 1) * 500);
    glideAt = now;
    if (far < 0.5) {
      Object.assign(V, to);
      to = null;
    } else {
      for (const k of ['x', 'y', 'z']) V[k] += (to[k] - V[k]) * part;
      glideRaf = requestAnimationFrame(glideStep);
    }
    paintV();
  }
  // What keeps its size on the screen, or changes size in its own way, when you zoom. Only the
  // layers that use these get them: on `world` the browser would go through every card each time.
  let zoomShown = 0;
  function paintZoom() {
    zoomShown = V.z;
    for (const layer of [ui, curL]) layer.style.setProperty('--iz', 1 / V.z);
    eSvg.style.setProperty('--ak', Math.max(1, 0.85 / V.z));
    // the titles of groups and columns grow when you zoom out, so you can still read them (in
    // steps, as every change makes the browser lay them out again)
    const big = Math.round(cvClamp(0.8 / V.z, 1, 1.7) * 10) / 10;
    if (gL._big !== big) gL.style.setProperty('--big', (gL._big = big));
  }
  function paintV() {
    if (!world) return;
    world.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.z})`;
    if (zoomShown !== V.z) paintZoom();
    // zoomed out, only every second (or fourth) dot is left
    let g = 24 * V.z;
    while (g < 17) g *= 2;
    vp.style.backgroundSize = `${g}px ${g}px`;
    vp.style.backgroundPosition = `${V.x}px ${V.y}px`;
    const zl = host && host.querySelector('[data-a="zlbl"]');
    if (zl) zl.textContent = Math.round(V.z * 100) + '%';
    placeCtx();
    drawMini();
    saveV();
  }
  let svT = 0;
  const saveV = () => {
    clearTimeout(svT);
    svT = setTimeout(() => {
      try {
        localStorage.setItem(KEYC(), JSON.stringify(V));
      } catch {}
    }, 400);
  };
  function loadV() {
    try {
      const o = JSON.parse(localStorage.getItem(KEYC()) || 'null');
      if (o && isFinite(o.x) && isFinite(o.y) && isFinite(o.z)) {
        V.x = o.x;
        V.y = o.y;
        V.z = cvClamp(o.z, 0.1, 3);
        return true;
      }
    } catch {}
    return false;
  }
  // Zooms f times, and what is at cx, cy on the screen stays there. `glide`: in a few quick steps.
  function zoomAt(cx, cy, f, glide) {
    const r = vp.getBoundingClientRect(),
      from = to || V, // the next notch of the wheel goes on from where the last one ends
      z = cvClamp(from.z * f, 0.1, 3);
    if (z === from.z) return;
    const px = cx - r.left,
      py = cy - r.top,
      x = px - (px - from.x) * (z / from.z),
      y = py - (py - from.y) * (z / from.z);
    if (glide) return glideTo(x, y, z);
    Object.assign(V, { x, y, z });
    applyV();
  }
  function fit(ids, anim) {
    const bb = bboxOf(ids || CARDS().map((c) => c.id)),
      s = vpSize();
    if (!bb) {
      V.z = 1;
      V.x = s.w / 2;
      V.y = s.h / 2;
      applyV();
      return;
    }
    const pad = 70,
      z = cvClamp(
        Math.min((s.w - pad * 2) / Math.max(bb.w, 1), (s.h - pad * 2) / Math.max(bb.h, 1)),
        0.15,
        1.2,
      );
    const x = (s.w - bb.w * z) / 2 - bb.x * z,
      y = (s.h - bb.h * z) / 2 - bb.y * z;
    if (anim) return glideTo(x, y, z);
    Object.assign(V, { x, y, z });
    applyV();
  }
  function focusCard(id) {
    const cc = WSD.card(id);
    if (cc && bdOf(cc) !== cur) setBoard(bdOf(cc));
    const r = rectOf(id);
    if (!r || !vp) return;
    const s = vpSize();
    const z = cvClamp(Math.max(V.z, 0.8), 0.1, 1.4);
    glideTo(s.w / 2 - (r.x + r.w / 2) * z, s.h / 2 - (r.y + r.h / 2) * z, z);
    sel = new Set([id]);
    selE = null;
    paintSel();
    const el = els.get(id);
    if (el) {
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1400);
    }
  }
  /* ---- card contents ---- */
  const hostOf = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return u;
    }
  };
  const pathOf = (u) => {
    try {
      const x = new URL(u);
      const p = (x.pathname + x.search).replace(/\/$/, '');
      return p.length > 1 ? p : '';
    } catch {
      return '';
    }
  };
  function docPreview(n) {
    const t = files && files.get(n);
    if (!t) return null;
    let s = '';
    try {
      s = t.toString();
    } catch {}
    return s.slice(0, 420);
  }
  function sigOf(c, k) {
    const base = [
      c.type,
      c.style,
      c.x,
      c.y,
      c.width,
      c.height,
      c.color,
      c.text,
      c.file,
      c.url,
      c.label,
      c.z,
      c.fs,
      c.ref,
      k,
      c.col,
      c.row,
    ];
    if (c.col) base.push(colMembers(c).length);
    if (k === 'item') {
      const it = WSD.item(c.ref);
      base.push(
        it
          ? JSON.stringify([
              it.title,
              it.k,
              it.col,
              it.due,
              it.start,
              it.done,
              it.pri,
              it.tags,
              it.who,
              it.prog,
              (it.cl || []).length,
              (it.att || []).length,
              it.ek,
              it.end,
              it.allday,
            ])
          : 'gone',
        JSON.stringify(WSD.cfg().cols.map((x) => [x.id, x.h, x.n])),
        JSON.stringify(WSD.cfg().tags),
      );
    }
    if (k === 'todo') base.push(WTD.sig(c));
    if (k === 'char') base.push(cvCharSig(c, scriptChanged));
    if (k === 'doc' && wsIsProjRef(c.file)) base.push(cvProjSig(c));
    else if (k === 'doc') {
      base.push(
        docPreview(c.file),
        files && files.has(c.file),
        assets && assets.has(c.file) ? JSON.stringify(assets.get(c.file)) : '',
      );
    }
    if (k === 'img')
      base.push(assets && assets.has(c.file) ? JSON.stringify(assets.get(c.file)) : 'missing');
    if (k === 'board')
      base.push(
        kids(c.id)
          .slice(0, 9)
          .map((x) => x.type + (x.style || '') + (x.color || '') + (x.file || ''))
          .join(','),
        kids(c.id).length,
      );
    return JSON.stringify(base);
  }
  function itemInner(c) {
    const it = WSD.item(c.ref);
    if (!it)
      return (
        `<div class="cv-it gone"><b>${wsIc('trash', 14)}Deleted</b>` +
        `<span>This item was removed from the workspace.</span></div>`
      );
    const due = it.k === 'task' || it.k === 'ms' ? wsDue(it) : null,
      tags = WSD.cfg().tags,
      col = it.k === 'task' ? WSD.colOf(it) : null,
      pri = it.pri | 0;
    const when =
      it.k === 'ev'
        ? it.allday || String(it.start || '').length <= 10
          ? wsFmtD(String(it.start).slice(0, 10))
          : wsFmtD(String(it.start).slice(0, 10)) + ' ' + String(it.start).slice(11, 16)
        : '';
    const mark =
      it.k === 'task'
        ? `<button type="button" class="cv-ck${it.done ? ' on' : ''}" data-a="ck" aria-label="` +
          (it.done ? 'Mark as not done' : 'Mark as done') +
          `">${wsIc('check', 11)}</button>`
        : `<i class="cv-ii" title="${wsKindName(it.k)}">` +
          (it.k === 'ms' ? '<i class="cm-dia"></i>' : wsIc('event', 16)) +
          `</i>`;
    const cl = it.cl || [];
    // the column, only when it says more than the tick does: not for "To do" and "Done"
    const meta =
      (col && !it.done && !col.dn && col !== WSD.cfg().cols[0]
        ? `<span class="cv-st"><i class="ws-dot"></i>${esc(col.n)}</span>`
        : '') +
      (due
        ? `<span class="cv-tdue ${due.cls}">${esc(due.label)}</span>`
        : when
          ? `<span class="cv-tdue">${esc(when)}</span>`
          : '') +
      (pri
        ? `<span class="kb-m kb-pri p${pri}" title="${esc(WS_PRI[pri][1])} priority">` +
          `${wsIc('flag', 13)}</span>`
        : '') +
      (cl.length
        ? `<span class="kb-m" title="Checklist">${wsIc('check', 13)}` +
          `${cl.filter((x) => x.d).length}/${cl.length}</span>`
        : '') +
      (it.tags || [])
        .map((t) => tags.find((y) => y.id === t))
        .filter(Boolean)
        .map((t) => `<span class="ws-chip ws-tone" style="${wsTone(t.h)}">${esc(t.n)}</span>`)
        .join('') +
      ((it.who || []).length
        ? `<span class="ws-avs">` +
          it.who
            .slice(0, 3)
            .map((w) => wsAvatar(w, 18))
            .join('') +
          `</span>`
        : '');
    return (
      `<div class="cv-it ws-tone" style="${wsTone(wsHue(it))}">${mark}<div class="cv-ib">` +
      `<div class="cv-it-t${it.done ? ' done' : ''}">${esc(it.title || '(untitled)')}</div>` +
      (meta ? `<div class="cv-im">${meta}</div>` : '') +
      `</div></div>`
    );
  }
  /* ---- characters from a screenplay (canvas-characters.js) ---- */
  // a script on the canvas changed
  const scriptChanged = () => {
    if (world && host && host.isConnected) sync();
  };
  let stopChar = null; // ends the typing in a character's card
  // `field`: where the cursor goes, 'desc' or 'notes'
  function editChar(id, field) {
    const { wait, rec } = cvCharInfo(WSD.card(id));
    if (!rec) {
      if (wait) toast('The script is still loading');
      return;
    }
    commitEdit();
    editId = id;
    editNew = false;
    const el = els.get(id);
    el.classList.add('editing');
    stopChar = cvCharEdit(el, WSD.card(id), field, {
      grew: later,
      leave(byKey) {
        commitEdit();
        if (byKey && vp) vp.focus({ preventScroll: true });
      },
    });
    paintSel();
  }
  function inner(c, k) {
    if (k === 'note' || k === 'card' || k === 'plain')
      return (
        `<div class="cv-tx${cvBigText(c)}" style="${c.fs ? `font-size:${+c.fs}px` : ''}">` +
        (c.text ? wsMd(c.text) : '<span class="cv-ph">Empty</span>') +
        `</div>`
      );
    if (k === 'img')
      return (
        `<img alt="${esc(c.file || '')}" draggable="false">` +
        `<span class="cv-miss" hidden>${wsIc('image', 22)}<small>` +
        `${esc(c.file || '')}` +
        `</small>This picture is no longer in the project</span>`
      );
    if (k === 'link') {
      const u = cvUrl(c.url) || '';
      return (
        `<div class="cv-lk"><i>${wsIc('link', 18)}</i><span class="cv-lh"><b>` +
        `${esc(c.text || hostOf(u) || 'Link')}</b><small>${esc(hostOf(u))}` +
        `${esc(pathOf(u))}</small></span><a class="cv-lo" ` +
        `href="${esc(u)}" target="_blank" rel="noopener noreferrer" draggable="false" ` +
        `aria-label="Open the link" title="Open the link">` +
        `${wsIc('open', 15)}</a></div>`
      );
    }
    if (k === 'doc' && wsIsProjRef(c.file)) return cvProjHtml(c);
    if (k === 'doc') {
      const pv = docPreview(c.file),
        isAsset = assets && assets.has(c.file);
      return (
        `<div class="cv-dh">${wsIc('docs', 16)}<b>${esc(c.file || 'Document')}</b></div>` +
        (pv != null
          ? `<pre class="cv-dp">${esc(pv)}</pre><div class="cv-df">` +
            `<button type="button" class="cv-open" data-a="open">Open document ` +
            `${wsIc('arrow', 13)}</button></div>`
          : isAsset
            ? `<div class="cv-dm">File</div><div class="cv-df">` +
              `<button type="button" class="cv-open" data-a="open">Open ` +
              `${wsIc('arrow', 13)}</button></div>`
            : `<div class="cv-dm miss">This document no longer exists</div>`)
      );
    }
    if (k === 'item') return itemInner(c);
    if (k === 'char') return cvCharHtml(c, WS.canEdit());
    if (k === 'board') {
      const ks = kids(c.id),
        n = ks.length;
      return (
        `<div class="cv-bt" title="${n ? n + (n === 1 ? ' card' : ' cards') : 'Empty board'}">` +
        (n
          ? ks
              .slice(0, 9)
              .map((x) => {
                const kk = cvKind(x);
                return (
                  `<i class="cv-bmini k-${kk}"` +
                  (x.color && cvHue(x.color) != null ? ` style="--bh:${cvHue(x.color)}"` : '') +
                  `></i>`
                );
              })
              .join('')
          : wsIc('board', 24)) +
        `</div><div class="cv-bl">${esc(c.label || 'Board')}</div>` +
        (c.row ? `<small>${n || 'Empty'}</small>` : '')
      );
    }
    if (c.col)
      return (
        `<div class="cv-gl"><span class="cv-gt">${esc(c.label || 'Column')}` +
        `</span><span class="cv-gcnt">${colMembers(c).length}</span></div>` +
        `<i class="cv-gb t"></i><i class="cv-gb r"></i><i class="cv-gb b"></i>` +
        `<i class="cv-gb l"></i>`
      );
    return (
      `<div class="cv-gl">${esc(c.label || 'Group')}</div><i class="cv-gb t">` +
      `</i><i class="cv-gb r"></i><i class="cv-gb b"></i><i class="cv-gb l">` +
      `</i>`
    );
  }
  // how large a card is that has no size of its own
  const USUAL_W = { group: 480, img: 280, link: 280, doc: 280, item: 280, todo: 260, char: 260 },
    USUAL_H = { group: 320, img: 200 };
  function cardCss(c, k) {
    if (k === 'board') {
      const { w, h } = boardSize(c);
      return (
        `left:${c.x || 0}px;top:${c.y || 0}px;width:${w}px;height:${h}` +
        `px;z-index:${(c.z | 0) % 2000000000};${cvTone(c.color)}`
      );
    }
    const w = c.width || (c.col ? 288 : USUAL_W[k] || 220),
      // a task card is as tall as what is on it, also the older ones, which were made taller
      h = k === 'item' ? 0 : minHeight(c, k) || USUAL_H[k] || 60;
    return (
      `left:${c.x || 0}px;top:${c.y || 0}px;width:${w}px;` +
      (k === 'img' || k === 'group' ? 'height' : 'min-height') +
      `:${h}px;--ph:${h}px;z-index:${(c.z | 0) % 2000000000};${cvTone(c.color)}`
    );
  }
  async function loadImg(el, c) {
    const im = el.querySelector('img');
    if (!im) return;
    const n = c.file;
    if (!assets || !assets.has(n)) {
      im.hidden = true;
      const m = el.querySelector('.cv-miss');
      if (m) m.hidden = false;
      return;
    }
    const meta = assets.get(n) || {},
      key = n + '|' + meta.size + '|' + meta.v,
      got = imgUrls.get(n);
    if (got && got.key === key) {
      im.src = got.url;
      return;
    }
    try {
      const data = await getAsset(n),
        ext = (n.split('.').pop() || '').toLowerCase(),
        url = URL.createObjectURL(
          new Blob([data], { type: (typeof MIME === 'object' && MIME[ext]) || 'image/png' }),
        );
      if (got) URL.revokeObjectURL(got.url);
      imgUrls.set(n, { key, url });
      if (el.isConnected) im.src = url;
    } catch {
      im.hidden = true;
      const m = el.querySelector('.cv-miss');
      if (m) m.hidden = false;
    }
  }
  function fill(el, c, k) {
    el.className =
      'cv-card cv-' +
      (k === 'card' ? 'box' : k) +
      (c.col && k === 'group' ? ' col' : '') +
      (c.row && k === 'board' ? ' row' : '') +
      (c.color ? '' : ' cv-nocol') +
      ' ws-tone' +
      (sel.has(c.id) ? ' sel' : '') +
      (editId === c.id ? ' editing' : '');
    el.style.cssText = cardCss(c, k);
    if (k === 'todo') {
      WTD.draw(el, c);
      return;
    }
    el.innerHTML = inner(c, k);
    if (k === 'img') loadImg(el, c);
    if (k === 'char') cvCharPicture(el, c);
    if (k === 'doc' && wsIsProjRef(c.file)) cvProjCover(el, c);
  }
  /* ---- what is on the board ---- */
  const rowDrag = () => !!(drag && drag.kind === 'row' && drag.go);
  function sync() {
    if (!world) return;
    if (cvWantBoard && WSD.card(cvWantBoard)) {
      const b = cvWantBoard;
      cvWantBoard = null;
      if (WSD.card(b).type === 'board') {
        setBoard(b);
        return;
      }
      setTimeout(() => focusCard(b), 0); // a group or column: once its board has drawn
    }
    treeMemo = null;
    if (cur && !WSD.card(cur)) {
      setBoard('');
      return;
    }
    const cards = CARDS(),
      ids = new Set();
    for (const c of cards) {
      ids.add(c.id);
      const k = cvKind(c);
      let el = els.get(c.id);
      if (!el) {
        el = document.createElement('div');
        el.dataset.id = c.id;
        els.set(c.id, el);
        (k === 'group' ? gL : cL).appendChild(el);
      } else if (el._k !== k) {
        (k === 'group' ? gL : cL).appendChild(el);
      }
      if (editId === c.id) {
        el.style.left = (c.x || 0) + 'px';
        el.style.top = (c.y || 0) + 'px';
        el._k = k;
        // a list also shows what others change while you type in it
        if (k === 'todo' && !rowDrag()) {
          const sg = sigOf(c, k);
          if (el._sig !== sg) WTD.draw(el, c);
          el._sig = sg;
        }
        continue;
      }
      // an item is being dragged: the lists are drawn again when it is let go
      if (k === 'todo' && rowDrag()) continue;
      const sg = sigOf(c, k);
      if (el._sig !== sg || el._k !== k) {
        fill(el, c, k);
        el._sig = sg;
        el._k = k;
      }
    }
    for (const [id, el] of els)
      if (!ids.has(id)) {
        el.remove();
        els.delete(id);
        sel.delete(id);
        if (editId === id) editId = null;
      }
    for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
    if (selE && !WSD.edge(selE)) selE = null;
    if (pend) {
      const p = pend;
      if (els.has(p.id)) {
        pend = null;
        if (p.select) {
          sel = new Set([p.id]);
          selE = null;
        }
        if (p.edit) startEdit(p.id, true);
      }
    }
    crumbs();
    paintSel();
    edges();
    drawMini();
    const emp = host && host.querySelector('.cv-empty');
    if (emp) emp.hidden = cards.length > 0;
    colSoon();
  }
  const later = () => {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        paintSel();
        edges();
        drawMini();
      });
  };
  /* ---- connections ---- */
  function edges() {
    if (!eSvg) return;
    let h = '',
      lab = '';
    for (const e of WSD.edges()) {
      if (!inCur(e.fromNode) || !inCur(e.toNode)) continue;
      const a = rectOf(e.fromNode),
        b = rectOf(e.toNode);
      if (!a || !b) continue;
      const [fs, ts] = cvSides(a, b, e.fromSide, e.toSide),
        A = cvAnchor(a, fs),
        B = cvAnchor(b, ts),
        cv = cvCurve(A, B);
      const col = cvHue(e.color),
        stroke = col == null ? '' : `style="--ec:hsl(${col < 0 ? 210 : col} 55% 46%)"`,
        on = selE === e.id;
      h +=
        `<g class="cv-e${on ? ' sel' : ''}${col != null ? ' col' : ''}" data-id="${esc(e.id)}" ` +
        `${stroke}><path class="cv-eh" d="${cv.d}"/><path class="cv-ep" d="${cv.d}"/>` +
        `${e.toEnd !== 'none' ? cvArrow(B) : ''}` +
        `${e.fromEnd === 'arrow' ? cvArrow(A) : ''}</g>`;
      if (e.label || on)
        lab +=
          `<div class="cv-el${on ? ' sel' : ''}${e.label ? '' : ' empty'}" ` +
          `data-id="${esc(e.id)}" ` +
          `style="left:${cv.mid.x}px;top:${cv.mid.y}px">${e.label ? esc(e.label) : 'Add a label'}</div>`;
    }
    eSvg.innerHTML = h;
    lL.innerHTML = lab;
    if (connect && connect.cur) {
      const a = rectOf(connect.from);
      if (a) {
        let A,
          P = connect.cur,
          tn;
        if (connect.target) {
          const tr = rectOf(connect.target);
          if (tr) {
            const [f, t] = cvSides(a, tr, connect.side, connect.ts);
            A = cvAnchor(a, f);
            const an = cvAnchor(tr, t);
            P = { x: an.x, y: an.y };
            tn = an;
          }
        }
        if (!A) A = cvAnchor(a, connect.side || 'right');
        tn = tn || { nx: -A.nx, ny: -A.ny };
        eSvg.insertAdjacentHTML(
          'beforeend',
          `<path class="cv-tmp" d="${cvCurve(A, { x: P.x, y: P.y, nx: tn.nx, ny: tn.ny }).d}"/>`,
        );
      }
    }
  }
  /* ---- selection ---- */
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  function paintSel() {
    for (const [id, el] of els) el.classList.toggle('sel', sel.has(id));
    if (!ui) return;
    const ids = [...sel].filter((id) => WSD.card(id)),
      bb = bboxOf(ids);
    if (!bb || editId) {
      ui.hidden = true;
      placeCtx();
      return;
    }
    ui.hidden = false;
    ui.style.cssText =
      `left:${bb.x}px;top:${bb.y}px;width:${bb.w}px;height:${bb.h}px;` +
      `--iz:${1 / V.z}`; // (see paintZoom)
    ui.classList.toggle('multi', ids.length > 1);
    const one = ids.length === 1 && WS.canEdit();
    const isB = one && WSD.card(ids[0]).type === 'board';
    ui.innerHTML = one
      ? (isB ? [] : HANDLES).map((h) => `<i class="cv-h h-${h}" data-h="${h}"></i>`).join('') +
        ['top', 'right', 'bottom', 'left']
          .map((s) => `<i class="cv-cn c-${s}" data-cn="${s}" title="Drag to connect"></i>`)
          .join('')
      : '';
    placeCtx();
  }
  function setSel(ids, e) {
    sel = new Set(ids);
    selE = e || null;
    paintSel();
    edges();
  }
  function selectCard(id, add) {
    if (add) {
      const s = new Set(sel);
      s.has(id) ? s.delete(id) : s.add(id);
      sel = s;
    } else sel = new Set([id]);
    selE = null;
    paintSel();
    edges();
  }
  /* ---- the toolbar that floats over a selection ---- */
  function openPalette(btn, a) {
    const node = document.createElement('div'),
      c = a === 'ecolor' ? WSD.edge(selE) : sel.size === 1 ? WSD.card([...sel][0]) : null;
    node.className = 'cv-pal';
    node.innerHTML = cvSwatches((c && c.color) || '', a);
    node.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      wsFloatClose();
      WSD.stopUndo();
      if (a === 'color') recolor(b.dataset.v);
      else {
        WSD.setEdge(selE, { color: b.dataset.v || null });
        sync();
      }
    });
    wsFloat(btn, node, { minW: 10 });
  }
  let ctxSig = '';
  // the buttons for what is selected: a line, or cards
  function ctxHtml() {
    if (!WS.canEdit()) return '';
    if (selE) {
      const line = WSD.edge(selE);
      return line ? cvLineTools(line) : '';
    }
    const cards = [...sel].map((id) => WSD.card(id)).filter(Boolean);
    return cards.length && !editId ? cvCardTools(cards) : '';
  }
  function placeCtx() {
    if (!ctxEl) return;
    const html = ctxHtml();
    if (!html || fresh || (drag && drag.go && drag.kind !== 'pan')) {
      ctxEl.hidden = true;
      return;
    }
    if (ctxSig !== html) {
      ctxEl.innerHTML = html;
      ctxSig = html;
    }
    let bb, pos;
    if (selE) {
      const e = WSD.edge(selE),
        a = e && rectOf(e.fromNode),
        b = e && rectOf(e.toNode);
      if (!a || !b) {
        ctxEl.hidden = true;
        return;
      }
      bb = {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x),
        h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y),
      };
    } else bb = bboxOf([...sel]);
    if (!bb) {
      ctxEl.hidden = true;
      return;
    }
    ctxEl.hidden = false;
    ctxEl.style.left = '0px';
    const s = toScreen(bb.x + bb.w / 2, bb.y),
      sz = vpSize(),
      w = ctxEl.offsetWidth,
      h = ctxEl.offsetHeight;
    let top = s.y - h - 14;
    if (top < 8) top = Math.min(sz.h - h - 8, toScreen(0, bb.y + bb.h).y + 14);
    ctxEl.style.left = cvClamp(s.x - w / 2, 8, Math.max(8, sz.w - w - 8)) + 'px';
    ctxEl.style.top = Math.max(8, top) + 'px';
  }
  /* ---- editing ---- */
  // the picture of a card in a large window, where it can also be drawn on and cropped
  async function openPicture({ id, file }) {
    if (!assets || !assets.has(file)) return toast('This picture no longer exists');
    try {
      const data = await getAsset(file),
        name = file.split('/').pop(),
        picture = new File([data], name, { type: MIME[cvExt(name)] || 'image/png' });
      cvPictureWindow(picture, WS.canEdit() && ((f, shape) => changePicture(id, f, shape)));
    } catch (x) {
      toast(x.message);
    }
  }
  // Gives a card the changed picture `f` (see cvPictureWindow). It is saved as a file of its own,
  // so Ctrl+Z brings the old one back, and other cards with the same picture keep it.
  async function changePicture(id, f, shape) {
    const name = cvBase(f.name).replace(/-edited(-\d+)?$/, '').slice(0, 45),
      named = new File([f], `${name}-edited.${cvExt(f.name)}`, { type: f.type }),
      old = WSD.card(id),
      dir = old ? old.file.slice(0, old.file.lastIndexOf('/') + 1) : '',
      [added] = old ? await uploadFiles([named], dir, 'both') : [];
    if (!added) return null; // uploadFiles has said why
    const width = rectOf(id) && rectOf(id).w;
    WSD.stopUndo();
    WSD.setCard(id, {
      file: added.n,
      ...(shape && width ? { width, height: Math.max(32, Math.round(width * shape)) } : {}),
    });
    sync();
    return new File([f], added.n.split('/').pop(), { type: f.type });
  }
  function openCard(c) {
    const k = cvKind(c);
    if (k === 'board') {
      setBoard(c.id);
      return;
    }
    if (k === 'char') {
      openWant = c.file;
      openProject(c.proj).catch((x) => toast(x.message || 'The script could not be opened'));
      return;
    }
    if (k === 'img') openPicture(c);
    else if (k === 'doc') {
      if (c.file) WS.openFile(c.file);
    } else if (k === 'item') WS.openItem(c.ref);
    else if (k === 'link') {
      const u = cvUrl(c.url);
      if (u) window.open(u, '_blank', 'noopener,noreferrer');
    }
  }
  async function editLink(id) {
    const c = WSD.card(id);
    if (!c) return;
    const u = await askText('Link', { value: c.url || '', placeholder: 'https://…', ok: 'Next' });
    if (!u) return;
    const url = cvUrl(u);
    if (!url) {
      toast('That does not look like a web link');
      return;
    }
    const t = await askText('Title (optional)', {
      value: c.text || '',
      placeholder: hostOf(url),
      ok: 'Save',
    });
    WSD.setCard(id, { url, text: t == null ? c.text || null : t.trim() || null });
    sync();
  }
  // Asks for the name of a board, column or group. `isNew`: it was just made, so the box starts
  // empty and Cancel takes it away again, instead of leaving it there without a name.
  async function editLabel(id, isNew) {
    const c = WSD.card(id);
    if (!c) return;
    const t = await askText(
      c.type === 'board' ? 'Name of the board' : c.col ? 'Name of the column' : 'Name of the group',
      { value: isNew ? '' : c.label || '', placeholder: c.label || '', ok: isNew ? 'Add' : 'Save' },
    );
    if (t == null) {
      if (isNew && WSD.card(id)) {
        WSD.delCards([id]);
        sync();
      }
      return;
    }
    WSD.setCard(id, { label: t.trim().slice(0, 80) });
    sync();
  }
  function startEdit(id, isNew, at) {
    const c = WSD.card(id),
      el = els.get(id);
    if (!c || !el || !WS.canEdit()) return;
    const k = cvKind(c);
    if (k === 'todo') return typeIn({ cid: id, rid: at || WTD.ADD, pos: null }, isNew);
    if (k === 'char') return editChar(id, at);
    if (k === 'group') return editLabel(id);
    if (k === 'link') return editLink(id);
    if (k === 'item' || k === 'doc' || k === 'img') return openCard(c);
    commitEdit();
    editId = id;
    editNew = !!isNew;
    const tx = el.querySelector('.cv-tx');
    if (!tx) return;
    el.classList.add('editing');
    const ta = document.createElement('textarea');
    ta.className = 'cv-ta' + cvBigText(c);
    ta.value = c.text || '';
    ta.placeholder = 'Type something…';
    ta.setAttribute('aria-label', 'Text');
    if (c.fs) ta.style.fontSize = +c.fs + 'px';
    tx.replaceWith(ta);
    const grow = () => {
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
      later();
    };
    if (!isNew) WSD.stopUndo();
    WSD.hold(120000);
    let st = 0;
    ta.addEventListener('input', () => {
      grow();
      clearTimeout(st);
      st = setTimeout(() => {
        const k = WSD.card(id);
        if (k && editId === id && ta.isConnected && ta.value.trim() && ta.value !== (k.text || ''))
          WSD.setCard(id, { text: ta.value });
      }, 900);
    });
    ta._stop = () => clearTimeout(st);
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        commitEdit();
        return;
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commitEdit();
        return;
      }
    });
    ta.addEventListener('blur', () =>
      setTimeout(() => {
        if (editId === id && document.activeElement !== ta) commitEdit();
      }, 80),
    );
    ta.addEventListener('pointerdown', (e) => e.stopPropagation());
    paintSel();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    grow();
  }
  // Makes the selected note a to-do list: one item per line.
  function noteToTodo(id) {
    const c = WSD.card(id);
    if (!c || c.type !== 'text') return;
    const todos = WTD.parseAll(c.text);
    WSD.setCard(id, {
      type: 'todo',
      todos,
      style: null,
      text: null,
      fs: null,
      height: 60,
      width: Math.max(c.width || 0, 280),
    });
    const el = els.get(id);
    if (el) el._sig = '';
    sync();
  }
  // Puts the cursor in a to-do list: `at` is { cid: the card, rid: the item, pos: the letter }.
  function typeIn(at, isNew) {
    if (!WS.canEdit() || !els.get(at.cid)) return;
    if (editId !== at.cid) {
      commitEdit();
      editId = at.cid;
      editNew = !!isNew;
      els.get(editId).classList.add('editing');
      if (!isNew) WSD.stopUndo();
      WSD.hold(120000);
    }
    WTD.focus(at.cid, at.rid, at.pos);
    paintSel();
  }
  // Stops typing in a list when the cursor has left it (not while something is being pressed).
  function listBlurred() {
    const c = editId && WSD.card(editId),
      el = editId && els.get(editId);
    if (!c || c.type !== 'todo' || drag) return;
    if (!el || !el.contains(document.activeElement)) commitEdit();
  }
  WTD.view({
    el: (id) => els.get(id),
    zoom: () => V.z,
    later: () => later(),
    blurred: listBlurred,
    finish() {
      commitEdit();
      if (vp) vp.focus({ preventScroll: true });
    },
    redraw(id) {
      const el = els.get(id);
      if (!el || !world) return;
      el._sig = '';
      sync();
    },
  });
  function commitEdit() {
    if (!editId) return;
    const id = editId,
      isNew = editNew;
    editId = null;
    editNew = false;
    const c = WSD.card(id),
      el = els.get(id),
      ta = el && el.querySelector('.cv-ta');
    if (c && c.type === 'todo') {
      WTD.leave();
      const now = WSD.card(id);
      if (now && isNew && !now.label && !WTD.rows(now).length) WSD.delCards([id]);
      WSD.hold(500);
      if (el) el._sig = '';
      sync();
      return;
    }
    if (c && c.type === 'char') {
      if (stopChar) stopChar();
      stopChar = null;
      if (el) el._sig = '';
      sync();
      return;
    }
    if (ta && ta._stop) ta._stop();
    if (c && ta) {
      const v = ta.value,
        h = Math.ceil(el.offsetHeight);
      if (!v.trim() && isNew) WSD.delCards([id]);
      else {
        const p = {};
        if (v !== (c.text || '')) p.text = v;
        if (h > (c.height || 0) + 1 && cvKind(c) !== 'img') p.height = h;
        if (Object.keys(p).length) WSD.setCard(id, p);
      }
    }
    WSD.hold(500);
    if (el) el._sig = '';
    sync();
  }
  /* ---- making things ---- */
  const viewCenter = () => {
    const s = vpSize();
    return { x: (s.w / 2 - V.x) / V.z, y: (s.h / 2 - V.y) / V.z };
  };
  function spot(w, h) {
    /* the first free place near the middle of what is on screen, so a new card never lands on top
       of another */
    const c = viewCenter(),
      s = vpSize(),
      vw = s.w / V.z,
      vh = s.h / V.z,
      gx = w + 24,
      gy = h + 24;
    const all = CARDS()
      .filter((k) => k.type !== 'group')
      .map((k) => rectOf(k.id))
      .filter(Boolean);
    const hit = (x, y) =>
      all.some(
        (r) => x < r.x + r.w + 12 && x + w + 12 > r.x && y < r.y + r.h + 12 && y + h + 12 > r.y,
      );
    const ring = [[0, 0]];
    for (let k = 1; k <= 6; k++) {
      for (let i = -k; i <= k; i++) {
        ring.push([i, -k], [i, k]);
        if (Math.abs(i) < k) ring.push([-k, i], [k, i]);
      }
    }
    for (const [i, j] of ring) {
      const x = snap(c.x - w / 2 + i * gx),
        y = snap(c.y - h / 2 + j * gy);
      if (x < c.x - vw / 2 || x + w > c.x + vw / 2 || y < c.y - vh / 2 || y + h > c.y + vh / 2)
        continue;
      if (!hit(x, y)) return { x, y };
    }
    const n = CARDS().length % 8;
    return { x: snap(c.x - w / 2 + 24 * n), y: snap(c.y - h / 2 + 24 * n) };
  }
  function add(f, o) {
    if (!WS.canEdit()) {
      toast('This project is view-only');
      return null;
    }
    const id = WSD.addCard(Object.assign({ z: nextZ() }, cur ? { bd: cur } : {}, f));
    if (!id) return null;
    pend = { id, select: !o || o.select !== false, edit: !!(o && o.edit) };
    sel = new Set([id]);
    selE = null;
    sync();
    return id;
  }
  function newNote(pos, kind) {
    const plain = kind === 'text',
      w = plain ? 260 : 220,
      p = pos ? { x: snap(pos.x - w / 2), y: snap(pos.y - 24) } : spot(w, plain ? 48 : NOTEH);
    return add(
      {
        type: 'text',
        style: plain ? 'plain' : 'sticky',
        text: '',
        x: p.x,
        y: p.y,
        width: w,
        height: plain ? 40 : NOTEH,
      },
      { edit: true },
    );
  }
  function newTodo(pos) {
    const p = pos ? { x: snap(pos.x - 150), y: snap(pos.y - 24) } : spot(300, 140);
    return add(
      { type: 'todo', color: '6', x: p.x, y: p.y, width: 300, height: 60 },
      { edit: true },
    );
  }
  function newGroup(pos) {
    const p = pos ? { x: snap(pos.x - 240), y: snap(pos.y - 30) } : spot(480, 320);
    const id = add({
      type: 'group',
      label: 'Group',
      x: p.x,
      y: p.y,
      width: 480,
      height: 320,
      color: '5',
    });
    if (id) setTimeout(() => editLabel(id, true), 60);
    return id;
  }
  /* a column: cards dropped into it stack up under its title, in the order they were dropped, and
     the column grows to fit */
  const COLH = 52,
    COLP = 12,
    COLG = 10;
  function newColumn(pos) {
    const p = pos ? { x: snap(pos.x - 144), y: snap(pos.y - 30) } : spot(288, 320);
    const id = add({
      type: 'group',
      col: 1,
      label: 'Column',
      x: p.x,
      y: p.y,
      width: 288,
      height: 320,
      color: '5',
    });
    if (id) setTimeout(() => editLabel(id, true), 60);
    return id;
  }
  // Which column each card is in. A card belongs to the narrowest column its middle is over; a
  // column belongs to the narrowest wider column its title bar is over, so columns can sit inside
  // columns, and one can never end up inside itself (each one in is narrower). Plain groups are
  // never put in a column.
  // → Map: column id → [{ c: card, q: its rectangle }], top to bottom
  let treeMemo = null;
  function colTree() {
    if (treeMemo) return treeMemo;
    const cols = [],
      others = [];
    for (const c of CARDS()) {
      const q = rectOf(c.id);
      if (!q) continue;
      if (c.type === 'group' && c.col) cols.push({ c, q });
      else if (c.type !== 'group') others.push({ c, q });
    }
    const out = new Map(cols.map((g) => [g.c.id, []]));
    const over = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y + 8 && y <= r.y + r.h + 40;
    const parentOf = (m, x, y, wider) => {
      let best = null;
      for (const g of cols)
        if (g !== m && (!wider || g.q.w > m.q.w) && over(g.q, x, y) && (!best || g.q.w < best.q.w))
          best = g;
      return best;
    };
    for (const m of others) {
      const g = parentOf(m, m.q.x + m.q.w / 2, m.q.y + m.q.h / 2, false);
      if (g) out.get(g.c.id).push(Object.assign({ at: m.q.y + m.q.h / 2 }, m));
    }
    for (const m of cols) {
      const g = parentOf(m, m.q.x + m.q.w / 2, m.q.y + COLH / 2, true);
      if (g) out.get(g.c.id).push(Object.assign({ at: m.q.y + COLH / 2 }, m));
    }
    for (const list of out.values()) list.sort((a, b) => a.at - b.at);
    treeMemo = out;
    queueMicrotask(() => (treeMemo = null));
    return out;
  }
  const colMembers = (g) => colTree().get(g.id) || [];
  let colT = 0;
  const colSoon = () => {
    if (colT) return;
    colT = requestAnimationFrame(() => {
      colT = 0;
      colArrange();
    });
  };
  // Lays out column `g` with its top left corner at x, y and width w: the cards in it stack under
  // its title, a column in it the same way (with its own cards laid out inside it), and the column
  // grows to fit. The changes go into `ops` as [id, fields]. → { h: its height, again }
  function colLay(g, x, y, w, tree, ops, nested) {
    const near = (a, b, t) => Math.abs((a || 0) - b) <= t;
    const p0 = {};
    if (nested) {
      if (!near(g.x, x, 2)) p0.x = x;
      if (!near(g.y, y, 2)) p0.y = y;
      if (!near(g.width, w, 2)) p0.width = w;
    }
    let yy = y + COLH,
      again = false;
    for (const m of tree.get(g.id) || []) {
      if (m.c.type === 'group') {
        // a column inside: one step narrower, and drawn above the column it is in
        if ((m.c.z | 0) <= (g.z | 0)) ops.push([m.c.id, { z: (g.z | 0) + 1 }]);
        const r = colLay(m.c, x + COLP, yy, w - 2 * COLP, tree, ops, true);
        again = again || r.again;
        yy += r.h + COLG;
        continue;
      }
      const k = cvKind(m.c),
        isB = k === 'board',
        cw = w - 2 * COLP,
        cx = x + COLP,
        p = {};
      if (!near(m.c.x, cx, 2)) p.x = cx;
      if (!near(m.c.y, yy, 2)) p.y = yy;
      if (isB && !near(m.c.row, cw, 2)) p.row = cw;
      if (!isB && !near(m.c.width || m.q.w, cw, 2)) {
        p.width = cw;
        again = true;
        if (k === 'img') {
          const ow = m.c.width || m.q.w || cw;
          p.height = Math.round(((m.c.height || m.q.h) * cw) / ow);
        }
      }
      if (Object.keys(p).length) ops.push([m.c.id, p]);
      const el = els.get(m.c.id);
      yy +=
        (isB
          ? BROW
          : k === 'img'
            ? p.height || m.c.height || m.q.h
            : (el && el.offsetHeight) || m.q.h) + COLG;
    }
    const h = Math.max(nested ? 96 : 200, Math.round(yy - y - COLG + COLP));
    if (!near(g.height, h, 3)) p0.height = h;
    if (Object.keys(p0).length) ops.push([g.id, p0]);
    return { h, again };
  }
  function colArrange() {
    if (!world || !WS.canEdit() || (drag && drag.go) || editId) return;
    treeMemo = null;
    const tree = colTree();
    if (!tree.size) return;
    const inside = new Set();
    for (const list of tree.values()) for (const m of list) inside.add(m.c.id);
    const ops = [];
    let again = false;
    for (const id of tree.keys()) {
      if (inside.has(id)) continue; // laid out by the column it is in
      const g = WSD.card(id),
        r = rectOf(id);
      if (g && r) again = colLay(g, r.x, r.y, r.w, tree, ops, false).again || again;
    }
    if (ops.length)
      WSD.batch(() => {
        for (const [id, p] of ops) WSD.setCard(id, p);
      });
    if (again) colSoon();
  }
  // Boards `ids` were dropped outside a column: they are icons again, in the middle of where the
  // row was.
  function boardsOut(ids) {
    treeMemo = null;
    const inside = new Set([...colTree().values()].flat().map((m) => m.c.id));
    for (const id of ids) {
      const c = WSD.card(id);
      if (c && c.row && !inside.has(id))
        WSD.setCard(id, { row: null, x: snap((c.x || 0) + (c.row - BW) / 2) });
    }
    treeMemo = null;
  }
  // Columns dropped on column `target` (with the pointer at world point pw): each is made narrow
  // enough to fit in it, with its title where the pointer is, so it goes into the stack there.
  // Cards dropped on it need nothing: colArrange takes them in.
  function colAdopt(target, ids, pw) {
    const t = rectOf(target),
      tc = WSD.card(target);
    if (!t || !tc) return;
    treeMemo = null;
    const tree = colTree(),
      inDragged = new Set(),
      walk = (id) => {
        for (const m of tree.get(id) || []) {
          inDragged.add(m.c.id);
          walk(m.c.id);
        }
      };
    for (const id of ids) walk(id);
    const roots = ids
      .map((id) => WSD.card(id))
      .filter((c) => c && c.type === 'group' && c.col && c.id !== target && !inDragged.has(c.id))
      .sort((a, b) => (a.y || 0) - (b.y || 0));
    if (!roots.length) return;
    const ops = [],
      y0 = roots[0].y || 0;
    for (const c of roots) {
      if ((c.z | 0) <= (tc.z | 0)) ops.push([c.id, { z: (tc.z | 0) + 1 }]);
      const y = pw.y - COLH / 2 + ((c.y || 0) - y0);
      colLay(c, t.x + COLP, y, t.w - 2 * COLP, tree, ops, true);
    }
    WSD.batch(() => {
      for (const [id, p] of ops) WSD.setCard(id, p);
    });
    treeMemo = null;
  }
  async function newLink(pos) {
    const u = await askText('Add a link', { placeholder: 'https://…', ok: 'Add' });
    if (!u) return;
    const url = cvUrl(u);
    if (!url) {
      toast('That does not look like a web link');
      return;
    }
    const p = pos ? { x: snap(pos.x - 140), y: snap(pos.y - 30) } : spot(280, 64);
    return add({ type: 'link', url, x: p.x, y: p.y, width: 280, height: 64 });
  }
  function newDocCard(name, pos) {
    const p = pos ? { x: snap(pos.x - 140), y: snap(pos.y - 30) } : spot(280, 170);
    return add({ type: 'file', file: name, x: p.x, y: p.y, width: 280, height: 170 });
  }
  function newItemCard(ref, pos) {
    const p = pos ? { x: snap(pos.x - 140), y: snap(pos.y - 30) } : spot(280, 100);
    return add({ type: 'item', ref, x: p.x, y: p.y, width: 280, height: 90 });
  }
  function pickProj(anchor, pos) {
    wsDashLoad();
    const pl = wsProjects() || [];
    wsMenu(
      anchor || host.querySelector('[data-a="t-doc"]') || vp,
      [
        { hdr: 1, t: 'Projects' },
        ...pl.map((p) => ({ v: p.code, t: p.title || 'Untitled', ic: 'docs' })),
        ...(pl.length
          ? []
          : [{ hdr: 1, t: wsProjects() === null ? 'Loading projects…' : 'No projects here yet' }]),
      ],
      { w: 260, search: pl.length > 8 },
    ).then((v) => {
      if (!v) return;
      const p = pl.find((x) => x.code === v);
      if (p) newDocCard(wsProjRef(p.code, p.title), pos);
    });
  }
  function pickItem(anchor, pos) {
    const its = WSD.items().sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    wsMenu(
      anchor || host.querySelector('[data-a="t-task"]') || vp,
      [
        { v: '__task', t: 'New task', ic: 'plus', k: 'K' },
        { v: '__many', t: 'Several tasks…', ic: 'task' },
        { v: '__ms', t: 'New milestone…', ic: 'ms' },
        { v: '__ev', t: 'New event…', ic: 'event' },
        ...(its.length
          ? [
              { sep: 1 },
              { hdr: 1, t: 'Already in the workspace' },
              ...its.map((i) => ({
                v: i.id,
                t: i.title || '(untitled)',
                sub: wsKindName(i.k) + (i.due || i.start ? ' · ' + wsRel(i.due || i.start) : ''),
                ic: i.k === 'ms' ? 'ms' : i.k === 'ev' ? 'event' : 'task',
              })),
            ]
          : []),
      ],
      { w: 300, search: its.length > 6 },
    ).then(async (v) => {
      if (!v) return;
      if (v === '__many') return newTasks(pos);
      if (v === '__task') return typeTask(pos);
      if (v === '__ms' || v === '__ev') {
        const id = await wsItemDialog(null, { k: v === '__ms' ? 'ms' : 'ev' });
        if (id && typeof id === 'string') newItemCard(id, pos);
        return;
      }
      newItemCard(v, pos);
    });
  }
  /* ---- typing tasks straight onto the canvas ---- */
  // An empty task card to type in. Enter makes the task and goes on with the next one under it,
  // Enter on an empty one, Escape or clicking elsewhere finishes. A pasted list makes a task of
  // each line.
  let typing = null; // ends it, when there is one
  function typeTask(pos) {
    if (!WS.canEdit()) {
      toast('This project is view-only');
      return;
    }
    commitEdit();
    if (typing) typing();
    const p = pos ? { x: snap(pos.x - 140), y: snap(pos.y - 24) } : spot(280, 90),
      el = document.createElement('div');
    el.className = 'cv-card cv-item cv-newtask editing';
    el.innerHTML =
      `<i class="cv-ck"></i><textarea class="cv-ta" rows="1" aria-label="New task" ` +
      `placeholder="What needs to be done?"></textarea>`;
    const ta = el.querySelector('textarea');
    const place = () => {
      el.style.cssText = `left:${p.x}px;top:${p.y}px;width:280px;z-index:2000000000`;
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
    };
    const make = (title) => {
      WSD.stopUndo();
      let id = null;
      WSD.batch(() => {
        const ref = WSD.addItem({ k: 'task', title: title.slice(0, 200) });
        id =
          ref &&
          WSD.addCard({
            type: 'item',
            ref,
            x: p.x,
            y: p.y,
            width: 280,
            height: 60,
            z: nextZ(),
            ...(cur ? { bd: cur } : {}),
          });
      });
      sync();
      const r = id && rectOf(id);
      if (r) p.y = Math.ceil((p.y + r.h + 12) / SNAP) * SNAP;
    };
    const end = () => {
      if (typing !== end) return;
      typing = null;
      const v = ta.value.trim();
      ta.value = '';
      el.remove();
      if (v) make(v);
    };
    typing = end;
    ta.addEventListener('input', place);
    ta.addEventListener('keydown', (e) => {
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault();
      e.stopPropagation();
      const v = ta.value.trim();
      if (e.key === 'Escape' || !v) {
        end();
        vp.focus({ preventScroll: true });
        return;
      }
      ta.value = '';
      make(v);
      place();
    });
    ta.addEventListener('paste', (e) => {
      const L = WTD.parseAll(e.clipboardData && e.clipboardData.getData('text/plain'));
      if (L.length < 2) return;
      e.preventDefault();
      for (const x of L) make(x.t);
      place();
    });
    ta.addEventListener('blur', () => setTimeout(end, 80));
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('dblclick', (e) => e.stopPropagation());
    cL.appendChild(el);
    sel = new Set();
    selE = null;
    paintSel();
    place();
    ta.focus({ preventScroll: true });
  }
  /* ---- several tasks at once ---- */
  // Asks for task names, one per line (a pasted list works too, bullets are dropped).
  // → the names, or null when cancelled
  const askTaskTitles = () =>
    modal((c, done) => {
      c.innerHTML =
        `<b>Add several tasks</b>` +
        `<p class="mm">One task per line. You can also paste a list. ` +
        `${wsKbd('Ctrl')}+Enter adds them.</p>` +
        `<textarea class="cv-many" rows="8" ` +
        `placeholder="Write the introduction&#10;Find sources&#10;Make the figures"></textarea>` +
        `<div class="row"><button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok" disabled>Add tasks</button></div>`;
      const t = c.querySelector('textarea'),
        ok = c.querySelector('[data-r=ok]');
      const titles = () =>
        t.value
          .split('\n')
          .map((x) => x.replace(/^\s*[-*•]\s+/, '').trim())
          .filter(Boolean)
          .map((x) => x.slice(0, 200));
      t.addEventListener('input', () => {
        const n = titles().length;
        ok.disabled = !n;
        ok.textContent = n === 1 ? 'Add 1 task' : n ? 'Add ' + n + ' tasks' : 'Add tasks';
      });
      t.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !ok.disabled) {
          e.preventDefault();
          done(titles());
        }
      });
      ok.onclick = () => done(titles());
      c.querySelector('[data-r=x]').onclick = () => done(null);
      t.focus();
    });
  // Makes a task for each name, with a card for each. The cards go into the column `colId` when
  // given (it grows to make room, then stacks them in order, see colArrange), else in a stack at
  // `pos` or in a free spot. The new cards end up selected, so they can be moved together, and one
  // Ctrl+Z takes them all back.
  async function newTasks(pos, colId) {
    if (!WS.canEdit()) {
      toast('This project is view-only');
      return;
    }
    const titles = await askTaskTitles();
    if (!titles) return;
    const W = 280,
      H = 44,
      GAP = 16,
      col = colId && WSD.card(colId) ? rectOf(colId) : null;
    const p = col
      ? { x: col.x + Math.round((col.w - W) / 2), y: col.y + col.h }
      : pos
        ? { x: snap(pos.x - W / 2), y: snap(pos.y - 30) }
        : spot(W, titles.length * (H + GAP) - GAP);
    const ids = [];
    WSD.stopUndo();
    WSD.batch(() => {
      if (col) WSD.setCard(colId, { height: col.h + titles.length * (H + GAP) });
      titles.forEach((title, i) => {
        const ref = WSD.addItem({ k: 'task', title });
        const id =
          ref &&
          WSD.addCard({
            type: 'item',
            ref,
            x: p.x,
            y: p.y + i * (H + GAP),
            width: W,
            height: H,
            z: nextZ() + i,
            ...(cur ? { bd: cur } : {}),
          });
        if (id) ids.push(id);
      });
    });
    pend = null;
    sel = new Set(ids);
    sync();
    // a long name makes a card taller than H: move the cards apart by their real height
    // (a column does this by itself)
    if (!col) {
      const moves = [];
      let y = p.y;
      for (const id of ids) {
        const r = rectOf(id);
        if (!r) continue;
        if (r.y !== y) moves.push([id, y]);
        y = Math.ceil((y + r.h + GAP) / SNAP) * SNAP;
      }
      if (moves.length) WSD.batch(() => moves.forEach(([id, y]) => WSD.setCard(id, { y })));
    }
    toast(ids.length === 1 ? 'Added 1 task' : 'Added ' + ids.length + ' tasks');
  }
  async function placeFiles(fl, pos) {
    if (!WS.canEdit()) {
      toast('This project is view-only');
      return;
    }
    const added = await uploadFiles([...fl], '');
    if (!added.length) return;
    let p = pos
      ? { x: pos.x, y: pos.y }
      : (() => {
          const c = viewCenter();
          return { x: c.x - 140, y: c.y - 100 };
        })();
    const ids = [];
    for (const a of added) {
      let w = 280,
        h = 170;
      if (a.img) {
        try {
          const bm = await new Promise((res, rej) => {
            const u = URL.createObjectURL(a.orig),
              im = new Image();
            im.onload = () => {
              res({ w: im.naturalWidth, h: im.naturalHeight });
              URL.revokeObjectURL(u);
            };
            im.onerror = () => {
              rej();
              URL.revokeObjectURL(u);
            };
            im.src = u;
          });
          w = Math.min(320, Math.max(120, bm.w));
          h = Math.round(w * (bm.h / Math.max(bm.w, 1)));
        } catch {
          w = 280;
          h = 200;
        }
      }
      const id = WSD.addCard({
        type: 'file',
        file: a.n,
        x: snap(p.x),
        y: snap(p.y),
        width: w,
        height: h,
        z: nextZ() + ids.length,
        ...(cur ? { bd: cur } : {}),
      });
      if (id) ids.push(id);
      p = { x: p.x + 28, y: p.y + 28 };
    }
    if (ids.length) {
      pend = null;
      sel = new Set(ids);
      sync();
      toast(
        ids.length === 1 ? 'Added to the canvas' : 'Added ' + ids.length + ' items to the canvas',
      );
    }
  }
  /* ---- actions on the selection ---- */
  async function delSel() {
    if (selE) {
      WSD.delEdge(selE);
      selE = null;
      sync();
      return;
    }
    const ids = [...sel].filter((id) => WSD.card(id));
    if (!ids.length) return;
    const all = [...descend(ids)],
      extra = all.length - ids.length;
    if (
      extra > 0 &&
      !(await askConfirm(
        ids.length === 1 ? 'Delete this board?' : 'Delete these boards?',
        'Everything on ' +
          (ids.length === 1 ? 'it' : 'them') +
          ' (' +
          extra +
          (extra === 1 ? ' card' : ' cards') +
          ') is deleted too.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    const left = all
      .map((id) => WSD.card(id))
      .filter((c) => c.type === 'todo')
      .reduce((n, c) => n + WTD.rows(c).filter((r) => r.ref).length, 0);
    WSD.delCards(all);
    sel = new Set();
    sync();
    if (left)
      toast(
        left === 1
          ? 'Its task is still in Tasks'
          : 'The ' + left + ' tasks in it are still in Tasks',
      );
  }
  function cloneSet(ids0, dx, dy) {
    const ids = [...descend(ids0)],
      set = new Set(ids);
    return insertClones(
      ids.map((id) => WTD.snapshot(WSD.card(id))),
      WSD.edges()
        .filter((e) => set.has(e.fromNode) && set.has(e.toNode))
        .map((e) => ({ ...e })),
      dx,
      dy,
    );
  }
  function dupSel() {
    const ids = [...sel].filter((id) => WSD.card(id));
    if (!ids.length || !WS.canEdit()) return;
    const out = cloneSet(ids, 24, 24);
    sel = new Set(out);
    selE = null;
    sync();
  }
  function groupSel() {
    const ids = [...sel].filter((id) => WSD.card(id) && WSD.card(id).type !== 'group');
    if (ids.length < 1 || !WS.canEdit()) return;
    const bb = bboxOf(ids),
      id = WSD.addCard({
        type: 'group',
        label: 'Group',
        x: snap(bb.x - 24),
        y: snap(bb.y - 52),
        width: snap(bb.w + 48) + 8,
        height: snap(bb.h + 76) + 8,
        color: '5',
        z: 0,
        ...(cur ? { bd: cur } : {}),
      });
    if (id) {
      sel = new Set([id]);
      sync();
      setTimeout(() => editLabel(id), 60);
    }
  }
  function order(front) {
    const ids = [...sel].filter((id) => WSD.card(id));
    if (!ids.length) return;
    const zs = CARDS().map((c) => c.z | 0),
      top = Math.max(0, ...zs),
      bot = Math.min(0, ...zs);
    WSD.batch(() => {
      ids.forEach((id, i) => WSD.setCard(id, { z: front ? top + 1 + i : bot - ids.length + i }));
    });
    sync();
  }
  function recolor(v) {
    const ids = [...sel].filter((id) => WSD.card(id));
    WSD.batch(() => ids.forEach((id) => WSD.setCard(id, { color: v || null })));
    sync();
  }
  function nudge(dx, dy) {
    const ids = [...sel].filter((id) => WSD.card(id));
    if (!ids.length) return;
    WSD.batch(() =>
      ids.forEach((id) => {
        const c = WSD.card(id);
        WSD.setCard(id, { x: (c.x || 0) + dx, y: (c.y || 0) + dy });
      }),
    );
    sync();
  }
  /* ---- boards: go in, go out, make one, move cards into one ---- */
  function crumbs() {
    const el = host && host.querySelector('.cv-crumbs');
    if (!el) return;
    const t = trail(cur),
      can = WS.canEdit();
    // (the same element with and without a board open, or the name would jump a little)
    const h = t.length
      ? `<button type="button" class="cv-bc" data-bc="">Canvas</button>` +
        t
          .map((c, i) =>
            i === t.length - 1
              ? `<span class="cv-bs">/</span><b class="cv-bc cur" ` +
                `title="Board">${esc(c.label || 'Board')}</b>`
              : `<span class="cv-bs">/</span>` +
                `<button type="button" class="cv-bc" data-bc="${esc(c.id)}">` +
                `${esc(c.label || 'Board')}</button>`,
          )
          .join('')
      : `<b class="cv-bc cur">Canvas</b>`;
    if (el._h !== h) {
      el._h = h;
      el.innerHTML = h;
    }
    host.querySelector('.cv-root').classList.toggle('inboard', !!cur);
  }
  function setBoard(id) {
    id = id || '';
    if (id && !WSD.card(id)) id = '';
    if (id === cur) {
      crumbs();
      return;
    }
    if (to) Object.assign(V, to);
    to = null;
    if (typing) typing();
    if (editId)
      try {
        commitEdit();
      } catch {}
    clearTimeout(svT);
    try {
      localStorage.setItem(KEYC(), JSON.stringify(V));
    } catch {}
    sel = new Set();
    selE = null;
    editId = null;
    connect = null;
    pend = null;
    pre = null;
    drag = null;
    cur = id;
    for (const [, el] of els) el.remove();
    els.clear();
    const ok = loadV();
    if (!ok) {
      const s = vpSize();
      V.x = s.w / 2;
      V.y = s.h / 2;
      V.z = 1;
    }
    sync();
    if (!ok && CARDS().length) fit(null, false);
    else applyV();
    hideMyCursor();
    placeCtx();
    WSB.draw();
    if (vp) vp.focus({ preventScroll: true });
  }
  const upBoard = () => {
    if (cur) {
      const c = WSD.card(cur);
      setBoard(c ? bdOf(c) : '');
    }
  };
  function newBoard(pos) {
    const p = pos ? { x: snap(pos.x - BW / 2), y: snap(pos.y - BH / 2) } : spot(BW, BH);
    const id = add({
      type: 'board',
      label: 'Board',
      x: p.x,
      y: p.y,
      width: BW,
      height: BH,
      color: '6',
    });
    if (id) setTimeout(() => editLabel(id, true), 60);
    return id;
  }
  /* move cards (and what is inside groups) to another board; where they land is the free space to
     the right of what is already there */
  function moveTo(ids, target) {
    target = target || '';
    if (target === cur || !WS.canEdit()) return;
    const set = new Set(ids),
      bb = bboxOf(ids);
    if (!bb) return;
    const have = kids(target).length ? bboxOf(kids(target).map((c) => c.id)) : null,
      x0 = have ? have.x + have.w + 40 : 80,
      y0 = have ? have.y : 80,
      dx = snap(x0 - bb.x),
      dy = snap(y0 - bb.y);
    WSD.batch(() => {
      for (const id of ids) {
        const c = WSD.card(id);
        if (!c) continue;
        WSD.setCard(id, { bd: target || null, x: (c.x || 0) + dx, y: (c.y || 0) + dy });
        if (c.row) WSD.setCard(id, { row: null });
      }
      for (const e of WSD.edges()) if (set.has(e.fromNode) !== set.has(e.toNode)) WSD.delEdge(e.id);
    });
    sel = new Set();
    sync();
    const n = ids.length,
      t = target ? (WSD.card(target) || {}).label || 'the board' : 'the main canvas';
    toast(n === 1 ? 'Moved to ' + t : 'Moved ' + n + ' cards to ' + t);
  }
  function dropTarget(e, ids) {
    const p = toWorld(e.clientX, e.clientY),
      ex = new Set(ids);
    let b = null;
    for (const c of CARDS()) {
      if (c.type !== 'board' || ex.has(c.id)) continue;
      // on a row in a column only the middle counts: near its edge, a card goes into the column
      const r = rectOf(c.id),
        edge = c.row ? BROW / 4 : 0;
      if (p.x < r.x || p.x > r.x + r.w || p.y < r.y + edge || p.y > r.y + r.h - edge) continue;
      b = c.id;
    }
    if (b) return { b };
    const under = document.elementFromPoint(e.clientX, e.clientY),
      bc = under && under.closest && under.closest('[data-bc]');
    if (bc && bc.dataset.bc !== cur) return { c: bc.dataset.bc };
    return null;
  }
  /* ---- pointer: pan, zoom, select, move, resize, connect ---- */
  let pinch = null,
    suppress = 0,
    // the press that selected this card is still going on: its toolbar waits until you let go, or
    // it would flash each time you drag a card
    fresh = false;
  function startPan(e) {
    drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: V.x, vy: V.y, go: false };
    vp.classList.add('panning');
  }
  function startMove(e, card) {
    if (!WS.canEdit()) return;
    const ids = withContents(sel);
    const orig = new Map();
    for (const id of ids) {
      const r = rectOf(id);
      if (r) orig.set(id, { ...r });
    }
    drag = {
      kind: 'move',
      sx: e.clientX,
      sy: e.clientY,
      ids: [...ids],
      orig,
      go: false,
      primary: card.dataset.id,
      add: e.shiftKey || e.ctrlKey || e.metaKey,
      id: card.dataset.id,
    };
  }
  function startResize(e, hd) {
    const id = [...sel][0],
      r = rectOf(id),
      c = WSD.card(id);
    if (!r || !c || !WS.canEdit()) return;
    const k = cvKind(c);
    drag = {
      kind: 'resize',
      h: hd,
      id,
      k,
      sx: e.clientX,
      sy: e.clientY,
      orig: { ...r },
      go: false,
      keep: k === 'img' && hd.length === 2,
      ar: r.w / Math.max(r.h, 1),
    };
  }
  function startConnect(e, side) {
    const id = [...sel][0];
    if (!id || !WS.canEdit()) return;
    drag = { kind: 'connect', sx: e.clientX, sy: e.clientY, from: id, side, go: false };
    connect = { from: id, side, cur: null };
  }
  function startMarquee(e) {
    const r = vp.getBoundingClientRect(),
      box = document.createElement('div');
    box.className = 'cv-marq';
    vp.appendChild(box);
    drag = {
      kind: 'marquee',
      sx: e.clientX,
      sy: e.clientY,
      go: false,
      box,
      base: new Set(e.shiftKey || e.ctrlKey || e.metaKey ? sel : []),
      r,
    };
  }
  function pdown(e) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.button <= 2) WSD.stopUndo();
    if (pointers.size === 2) {
      drag = null;
      pre = null;
      fresh = false;
      to = null;
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (e.pointerType === 'mouse' && e.button > 2) return;
    const t = e.target;
    const onCard = t.closest('.cv-card');
    // a press inside the list you are typing in keeps it open: it may put the cursor elsewhere
    if (
      editId &&
      !t.closest('.cv-ta') &&
      !(onCard && onCard.dataset.id === editId && cvKind(WSD.card(editId)) === 'todo')
    )
      commitEdit();
    if (t.closest('.cv-ctx,.cv-tools,.cv-zoom,.cv-mini,.cv-empty button')) return;
    to = null; // a press holds the canvas where it is
    if (e.button === 1 || (e.button === 0 && (space || tool === 'hand'))) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0 || (WS_MAC && e.ctrlKey)) return; // Ctrl+click is a right click on a Mac
    vp.focus({ preventScroll: true });
    if (connect && connect.armed) {
      const card = t.closest('.cv-card');
      if (card && card.dataset.id !== connect.from) finishConnect(card.dataset.id, null);
      else {
        connect = null;
        vp.classList.remove('connecting');
        edges();
      }
      e.preventDefault();
      return;
    }
    const hd = t.closest('[data-h]');
    if (hd) {
      e.preventDefault();
      startResize(e, hd.dataset.h);
      return;
    }
    const cn = t.closest('[data-cn]');
    if (cn) {
      e.preventDefault();
      startConnect(e, cn.dataset.cn);
      return;
    }
    const eh = t.closest('.cv-eh'),
      el = t.closest('.cv-el');
    if (eh || el) {
      const id = eh ? eh.closest('.cv-e').dataset.id : el.dataset.id;
      sel = new Set();
      selE = id;
      paintSel();
      edges();
      return;
    }
    const card = t.closest('.cv-card');
    if (card && !t.closest('.cv-ta')) {
      const id = card.dataset.id;
      if (e.shiftKey || e.ctrlKey || e.metaKey) selectCard(id, true);
      else if (!sel.has(id) || selE) {
        fresh = true;
        selectCard(id, false);
      }
      if (t.closest('a,button') && !t.closest('.cv-open')) return;
      const grip = t.closest('[data-tdg]');
      if (grip) {
        e.preventDefault();
        drag = {
          kind: 'row',
          sx: e.clientX,
          sy: e.clientY,
          cid: id,
          rid: grip.closest('[data-r]').dataset.r,
          go: false,
        };
        return;
      }
      startMove(e, card);
      // let go without dragging: the cursor goes where you pressed
      if (drag && !drag.add) drag.text = WTD.hit(t, e, id);
      return;
    }
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      sel = new Set();
      selE = null;
      paintSel();
      edges();
    }
    if (e.pointerType !== 'mouse') startPan(e);
    else startMarquee(e);
  }
  // these drags go on when the view moves under them
  const pansAlong = (d) => d && d.go && ['move', 'marquee', 'connect', 'resize'].includes(d.kind);
  // moves the view while something is being dragged, which stays under the pointer
  function panDragging(d, dx, dy) {
    V.x += dx;
    V.y += dy;
    d.sx += dx;
    d.sy += dy;
    applyV();
    pmove({
      clientX: mouse.x,
      clientY: mouse.y,
      altKey: d.alt,
      preventDefault() {},
      pointerId: -1,
    });
  }
  // near the edge of the screen the view moves along by itself
  function autoPan() {
    const d = drag;
    if (!pansAlong(d)) return;
    cancelAnimationFrame(d.raf);
    const step = () => {
      if (drag !== d) return;
      const r = vp.getBoundingClientRect();
      let dx = 0,
        dy = 0,
        m = 48;
      if (mouse.x < r.left + m) dx = 12;
      else if (mouse.x > r.right - m) dx = -12;
      if (mouse.y < r.top + m) dy = 12;
      else if (mouse.y > r.bottom - m) dy = -12;
      if (dx || dy) {
        panDragging(d, dx, dy);
        d.raf = requestAnimationFrame(step);
      }
    };
    d.raf = requestAnimationFrame(step);
  }
  function pmove(e) {
    if (e.pointerId >= 0 && pointers.has(e.pointerId))
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mouse = { x: e.clientX, y: e.clientY };
    if (pinch && pointers.size >= 2) return pinchMove();
    const d = drag;
    if (!d) return;
    // how far the pointer is from where it went down
    const dx = e.clientX - d.sx,
      dy = e.clientY - d.sy;
    d.alt = e.altKey;
    if (!d.go) {
      if (Math.hypot(dx, dy) < 4) return; // a click with a shaky hand
      startDrag(d, e);
    }
    if (e.preventDefault) e.preventDefault();
    DRAGS[d.kind](d, e, dx, dy);
  }
  // two fingers: zoom, and move along with them
  function pinchMove() {
    const [a, b] = [...pointers.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y),
      cx = (a.x + b.x) / 2,
      cy = (a.y + b.y) / 2;
    zoomAt(cx, cy, d / Math.max(pinch.d, 1));
    V.x += cx - pinch.cx;
    V.y += cy - pinch.cy;
    pinch = { d, cx, cy };
    applyV();
  }
  function startDrag(d, e) {
    d.go = true;
    if (e.pointerId >= 0)
      try {
        vp.setPointerCapture(e.pointerId);
      } catch {}
    if (d.kind === 'pan' || d.kind === 'marquee') return;
    vp.classList.add('dragging');
    placeCtx();
    if (d.kind === 'row') WTD.dragStart(d);
  }
  // What each kind of drag does when the pointer moves by dx, dy (in pixels on the screen).
  const DRAGS = {
    row: (d, e) => WTD.dragMove(d, e), // an item of a to-do list
    pan: (d, e, dx, dy) => {
      V.x = d.vx + dx;
      V.y = d.vy + dy;
      applyV();
    },
    move: moveCards,
    resize: resizeCard,
    marquee: selectInBox,
    connect: dragLine,
  };
  function moveCards(d, e, dx, dy) {
    let ax = dx / V.z,
      ay = dy / V.z;
    // the card you hold snaps to the grid, the others keep their distance to it
    const o = !e.altKey && d.orig.get(d.primary);
    if (o) {
      ax = snap(o.x + ax) - o.x;
      ay = snap(o.y + ay) - o.y;
    }
    pre = new Map();
    for (const [id, o] of d.orig) {
      pre.set(id, { x: o.x + ax, y: o.y + ay, w: o.w, h: o.h });
      const el = els.get(id);
      if (el) {
        el.style.left = o.x + ax + 'px';
        el.style.top = o.y + ay + 'px';
      }
    }
    d.dx = ax;
    d.dy = ay;
    d.dt = dropTarget(e, d.ids);
    showDropTarget(d);
    showDropColumn(d, e);
    later();
    autoPan();
  }
  // Lights up the board card (dt.b), or the board in the path at the top (dt.c), that the cards
  // would go into.
  function showDropTarget(d) {
    const { b, c } = d.dt || {},
      key = b ? 'b:' + b : d.dt ? 'c:' + c : '';
    if (d.dk === key) return;
    d.dk = key;
    vp.querySelectorAll('.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
    host.querySelectorAll('.cv-bc.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
    const el = b ? els.get(b) : c != null && host.querySelector(`.cv-bc[data-bc="${c}"]`);
    if (el) el.classList.add('cv-drop');
  }
  // Lights up the innermost column under the pointer.
  function showDropColumn(d, e) {
    const p = toWorld(e.clientX, e.clientY);
    let id = '',
      width = Infinity;
    for (const g of CARDS()) {
      if (g.type !== 'group' || !g.col || d.ids.includes(g.id)) continue;
      const r = rectOf(g.id);
      if (!r || r.w >= width) continue;
      // a bit below the column counts too
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h + 40) {
        id = g.id;
        width = r.w;
      }
    }
    if (d.ck === id) return;
    if (d.ck && els.get(d.ck)) els.get(d.ck).classList.remove('cv-coldrop');
    if (id && els.get(id)) els.get(id).classList.add('cv-coldrop');
    d.ck = id;
  }
  // `d.h`: the handle, by the sides it moves (n, e, s, w, or two of them)
  function resizeCard(d, e, dx, dy) {
    const o = d.orig,
      hd = d.h;
    let L = o.x,
      T = o.y,
      R = o.x + o.w,
      B = o.y + o.h;
    const ax = dx / V.z,
      ay = dy / V.z,
      sn = (v) => (e.altKey ? v : snap(v));
    if (hd.includes('w')) L = sn(o.x + ax);
    if (hd.includes('e')) R = sn(o.x + o.w + ax);
    if (hd.includes('n')) T = sn(o.y + ay);
    if (hd.includes('s')) B = sn(o.y + o.h + ay);
    if (R - L < 72) {
      if (hd.includes('w')) L = R - 72;
      else R = L + 72;
    }
    if (B - T < 32) {
      if (hd.includes('n')) T = B - 32;
      else B = T + 32;
    }
    if (d.keep) {
      const h2 = (R - L) / d.ar;
      if (hd.includes('n')) T = B - h2;
      else B = T + h2;
    }
    pre = new Map([[d.id, { x: L, y: T, w: R - L, h: B - T }]]);
    const el = els.get(d.id);
    if (el) {
      el.style.left = L + 'px';
      el.style.top = T + 'px';
      el.style.width = R - L + 'px';
      el.style.setProperty('--ph', B - T + 'px');
      el.style[d.k === 'img' || d.k === 'group' ? 'height' : 'minHeight'] = B - T + 'px';
    }
    d.res = { x: L, y: T, width: R - L, height: B - T };
    later();
    autoPan();
  }
  // the box you draw around cards: a group must be all inside it, other cards only touch it
  function selectInBox(d, e) {
    const x0 = Math.min(d.sx, e.clientX),
      y0 = Math.min(d.sy, e.clientY),
      x1 = Math.max(d.sx, e.clientX),
      y1 = Math.max(d.sy, e.clientY);
    d.box.style.cssText =
      `left:${x0 - d.r.left}px;top:${y0 - d.r.top}px;width:${x1 - x0}px;height:${y1 - y0}px`;
    const a = toWorld(x0, y0),
      b = toWorld(x1, y1);
    sel = new Set(d.base);
    for (const c of CARDS()) {
      const q = rectOf(c.id);
      if (!q) continue;
      const touches = q.x < b.x && q.x + q.w > a.x && q.y < b.y && q.y + q.h > a.y,
        inside = q.x >= a.x && q.y >= a.y && q.x + q.w <= b.x && q.y + q.h <= b.y;
      if (c.type === 'group' ? inside : touches) sel.add(c.id);
    }
    paintSel();
    autoPan();
  }
  // a line from a card's dot; over another card it sticks to the nearest side
  function dragLine(d, e) {
    const p = toWorld(e.clientX, e.clientY),
      hit = document.elementFromPoint(e.clientX, e.clientY),
      card = hit && hit.closest && hit.closest('.cv-card');
    vp.querySelectorAll('.cv-card.ctarget').forEach((x) => x.classList.remove('ctarget'));
    connect.cur = p;
    connect.target = null;
    connect.tn = null;
    if (card && card.dataset.id !== d.from) {
      connect.target = card.dataset.id;
      card.classList.add('ctarget');
      const r = rectOf(connect.target),
        nx = (p.x - (r.x + r.w / 2)) / r.w,
        ny = (p.y - (r.y + r.h / 2)) / r.h;
      if (Math.abs(nx) > Math.abs(ny)) connect.ts = nx > 0 ? 'right' : 'left';
      else connect.ts = ny > 0 ? 'bottom' : 'top';
      connect.tn = cvAnchor(r, connect.ts);
      connect.cur = { x: connect.tn.x, y: connect.tn.y };
    }
    later();
    autoPan();
  }
  function finishConnect(toId, sides) {
    const from = connect && connect.from;
    connect = null;
    vp.classList.remove('connecting');
    if (!from || !toId || from === toId) return;
    const dup = WSD.edges().some((e) => e.fromNode === from && e.toNode === toId);
    if (!dup) {
      const a = rectOf(from),
        b = rectOf(toId),
        sd = sides && a && b ? cvSides(a, b, sides.fromSide, sides.toSide) : null;
      const id = WSD.addEdge(
        Object.assign(
          { fromNode: from, toNode: toId },
          sd ? { fromSide: sd[0], toSide: sd[1] } : {},
        ),
      );
      if (id) {
        sel = new Set();
        selE = id;
      }
    }
    sync();
  }
  /* ---- letting go ---- */
  // the cards go into the board they are over (d.dt: see showDropTarget)
  function dropOnBoard(d) {
    host.querySelectorAll('.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
    for (const [id, o] of d.orig)
      if (els.get(id)) {
        els.get(id).style.left = o.x + 'px';
        els.get(id).style.top = o.y + 'px';
      }
    pre = null;
    moveTo(
      d.ids.filter((id) => WSD.card(id)),
      d.dt.b || d.dt.c || '',
    );
  }
  // the cards stay where they are now, or go into the column they are over (d.ck)
  function dropCards(d, e) {
    const moved = d.dx || d.dy;
    if (moved)
      WSD.batch(() => {
        for (const [id, o] of d.orig) WSD.setCard(id, { x: o.x + d.dx, y: o.y + d.dy });
      });
    pre = null;
    if (moved && d.ck) colAdopt(d.ck, d.ids, toWorld(e.clientX, e.clientY));
    if (moved) boardsOut(sel);
    sync();
  }
  // a new line ends at the card it is over, or else at a new note
  function dropLine() {
    const { from, side, target, ts, cur: p } = connect || {};
    if (target) finishConnect(target, { fromSide: side, toSide: ts });
    connect = null;
    if (p && !target) {
      const at = { x: snap(p.x - 110), y: snap(p.y - 30), width: 220, height: NOTEH },
        nid = add({ type: 'text', style: 'sticky', text: '', ...at }, { edit: true });
      if (nid)
        WSD.addEdge({
          fromNode: from,
          toNode: nid,
          fromSide: side,
          toSide: { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }[side],
        });
    }
    sync();
  }
  function pup(e) {
    pointers.delete(e.pointerId);
    const waited = fresh;
    fresh = false;
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      return;
    }
    const d = drag;
    drag = null;
    if (waited) placeCtx();
    if (!d) return;
    cancelAnimationFrame(d.raf);
    vp.classList.remove('dragging', 'panning');
    if (d.go) suppress = performance.now() + 260;
    vp.querySelectorAll('.cv-card.ctarget').forEach((x) => x.classList.remove('ctarget'));
    vp.querySelectorAll('.cv-coldrop').forEach((x) => x.classList.remove('cv-coldrop'));
    if (d.kind === 'marquee') {
      d.box.remove();
      placeCtx();
      return;
    }
    if (!d.go) {
      if (d.kind === 'move' && !d.add && sel.size > 1 && !selE) {
        sel = new Set([d.id]);
        paintSel();
      }
      if (d.kind === 'connect') {
        connect = null;
        edges();
      }
      if (d.text && e.type === 'pointerup') typeIn(d.text);
      listBlurred();
      return;
    }
    if (d.kind === 'row') {
      WTD.dragEnd(d);
      listBlurred();
      return;
    }
    if (d.kind === 'move' && d.dt) dropOnBoard(d);
    else if (d.kind === 'move') dropCards(d, e);
    else if (d.kind === 'resize') {
      if (d.res) WSD.setCard(d.id, d.res);
      pre = null;
      const el = els.get(d.id);
      if (el) el._sig = '';
      sync();
    } else if (d.kind === 'connect') dropLine();
    placeCtx();
  }
  function dbl(e) {
    if (!WS.canEdit() && !e.target.closest('.cv-card')) return;
    const t = e.target,
      el = t.closest('.cv-el');
    if (el) {
      editEdgeLabel(el.dataset.id);
      return;
    }
    const card = t.closest('.cv-card');
    if (card) {
      if (t.closest('a,button,.cv-ta')) return;
      const id = card.dataset.id,
        c = WSD.card(id);
      sel = new Set([id]);
      selE = null;
      paintSel();
      if (c && (cvKind(c) === 'link' || cvKind(c) === 'board')) {
        openCard(c);
        return;
      }
      // (a character: the cursor goes to the text you clicked)
      const at = c && c.type === 'char' && t.closest('.cv-chn') ? 'notes' : undefined;
      if (editId !== id) startEdit(id, false, at);
      return;
    }
    if (t.closest('.cv-ctx,.cv-tools,.cv-zoom,.cv-mini,.cv-empty button')) return;
    const eh = t.closest('.cv-eh');
    if (eh) {
      editEdgeLabel(eh.closest('.cv-e').dataset.id);
      return;
    }
    newNote(toWorld(e.clientX, e.clientY));
  }
  async function editEdgeLabel(id) {
    const e = WSD.edge(id);
    if (!e || !WS.canEdit()) return;
    const t = await askText('Label for the connection', {
      value: e.label || '',
      placeholder: 'for example "leads to"',
      ok: 'Save',
    });
    if (t != null) {
      WSD.setEdge(id, { label: t.trim().slice(0, 60) || null });
      sync();
    }
  }
  const ZOOM_MOST = 0.15; // the most the wheel zooms in one go: about 16%
  let ctrlDown = false,
    zoomT = 0,
    zoomLeft = 0;
  // A touchpad sends many small steps. The wheel of a mouse sends few big ones, a multiple of 120.
  const byMouse = (e) => e.deltaMode === 1 || (!!e.wheelDeltaY && e.wheelDeltaY % 120 === 0);
  // How much one wheel event zooms. A pinch on a touchpad also comes as Ctrl + wheel, but without
  // the key; it follows the fingers. The wheel of a mouse has a limit for each moment (80 ms),
  // since one notch can be 4 pixels or several hundred, and one event or ten.
  function wheelZoom(e) {
    const mouse = byMouse(e),
      by = -e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.01);
    if (!mouse && !e.metaKey && !ctrlDown) return by;
    if (e.timeStamp - zoomT > 80) {
      zoomT = e.timeStamp;
      zoomLeft = ZOOM_MOST;
    }
    const size = Math.min(Math.max(Math.abs(by), mouse ? 0.08 : 0), zoomLeft);
    zoomLeft -= size;
    return Math.sign(by) * size;
  }
  function wheel(e) {
    e.preventDefault();
    const glide = byMouse(e),
      k = e.deltaMode === 1 ? 16 : 1;
    if (pansAlong(drag)) return panDragging(drag, -e.deltaX * k, -e.deltaY * k);
    if (e.ctrlKey || e.metaKey) {
      zoomAt(e.clientX, e.clientY, Math.exp(wheelZoom(e)), glide);
      return;
    }
    const from = to || V,
      x = from.x - e.deltaX * k,
      y = from.y - e.deltaY * k;
    if (glide) return glideTo(x, y, from.z);
    V.x = x;
    V.y = y;
    V.z = from.z;
    applyV();
  }
  /* ---- the toolbar over a selection and the tools at the bottom ---- */
  function ctxClick(e) {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    WSD.stopUndo();
    const a = b.dataset.a,
      v = b.dataset.v;
    const one = [...sel][0];
    if (a === 'palette') openPalette(b, v);
    else if (a === 'cmore') {
      const q = b.getBoundingClientRect();
      cardMenu(q.left, q.bottom + 6, one);
    } else if (a === 'earrow') {
      WSD.setEdge(
        selE,
        v === 'none'
          ? { toEnd: 'none', fromEnd: null }
          : v === 'to'
            ? { toEnd: null, fromEnd: null }
            : { toEnd: null, fromEnd: 'arrow' },
      );
      sync();
    } else if (a === 'elabel') editEdgeLabel(selE);
    else if (a === 'edel') delSel();
    else if (a === 'del') delSel();
    else if (a === 'group') groupSel();
    else if (a === 'edit') startEdit(one);
    else if (a === 'editlabel') editLabel(one);
    else if (a === 'coltasks') newTasks(null, one);
    else if (a === 'editlink') editLink(one);
    else if (a === 'openlink') {
      const c = WSD.card(one);
      if (c) openCard(c);
    } else if (a === 'open') {
      const c = WSD.card(one);
      if (c) openCard(c);
    } else if (a === 'openitem') {
      const c = WSD.card(one);
      if (c) WS.openItem(c.ref);
    } else if (a === 'style' && one) {
      WSD.setCard(one, { style: v });
      const el = els.get(one);
      if (el) el._sig = '';
      sync();
    } else if (a === 'fs' && one) pickTextSize(b, one);
  }
  async function pickTextSize(button, id) {
    const fs = await wsMenu(button, cvTextSizes(WSD.card(id)), { w: 170 });
    if (fs === undefined || !WSD.card(id)) return;
    WSD.setCard(id, { fs: fs || null });
    sync();
  }
  function cardClick(e) {
    const card = e.target.closest('.cv-card');
    if (!card || performance.now() < suppress) return;
    WSD.stopUndo();
    if (WTD.click(e, card.dataset.id)) return;
    const ck = e.target.closest('[data-a="ck"]');
    if (ck && WS.canEdit()) {
      const c = WSD.card(card.dataset.id);
      if (c) WSD.tick(c.ref);
      return;
    }
    if (e.target.closest('[data-a="open"]')) {
      const c = WSD.card(card.dataset.id);
      if (c) openCard(c);
    }
  }
  function setTool(t) {
    tool = t;
    host &&
      host
        .querySelectorAll('[data-a="t-select"],[data-a="t-hand"]')
        .forEach((b) => b.classList.toggle('on', b.dataset.a === 't-' + tool));
    if (vp) vp.classList.toggle('hand', tool === 'hand');
  }
  function toolClick(e) {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    WSD.stopUndo();
    const a = b.dataset.a;
    if (e.detail > 0 && vp && b.matches('button'))
      setTimeout(() => {
        if (
          vp &&
          !document.querySelector('.modal,.ws-pop') &&
          (document.activeElement === b || document.activeElement === document.body)
        )
          vp.focus({ preventScroll: true });
      }, 0);
    if (a === 't-select') setTool('select');
    else if (a === 't-hand') setTool('hand');
    else if (a === 't-note') newNote();
    else if (a === 't-text') newNote(null, 'text');
    else if (a === 't-todo') newTodo();
    else if (a === 't-group') newGroup();
    else if (a === 't-col') newColumn();
    else if (a === 't-board') newBoard();
    else if (a === 't-link') newLink();
    else if (a === 't-img') host.querySelector('input.cv-file').click();
    else if (a === 't-doc') pickProj(b);
    else if (a === 't-task') pickItem(b);
    else if (a === 'zin') zoomBy(1.25);
    else if (a === 'zout') zoomBy(1 / 1.25);
    else if (a === 'zfit') fit(sel.size ? [...sel] : null, true);
    else if (a === 'zlbl') zoomFull();
    else if (a === 'mini') {
      showMini = !showMini;
      try {
        localStorage.setItem('aau:ws:cvmini', showMini ? '1' : '0');
      } catch {}
      host.querySelector('.cv-mini').hidden = !showMini;
      b.classList.toggle('on', showMini);
      drawMini();
    } else if (a === 'more') moreMenu(b);
  }
  /* ---- menus ---- */
  const atPt = (x, y) => ({ left: x, right: x, top: y, bottom: y, width: 0 });
  // The menu of card `c` when only that one is selected: what you can do with its kind of card.
  function kindMenu(c, can) {
    const k = cvKind(c),
      L = [];
    if (can && (k === 'note' || k === 'card' || k === 'plain'))
      L.push(
        { v: 'edit', t: 'Edit text', ic: 'edit', k: 'Enter' },
        { v: 'totodo', t: 'Make it a to-do list', ic: 'todo' },
      );
    if (can && k === 'todo') L.push({ v: 'edit', t: 'Add an item', ic: 'plus', k: 'Enter' });
    if (k === 'char') {
      if (can) L.push({ v: 'edit', t: 'Edit the details', ic: 'edit', k: 'Enter' });
      L.push({ v: 'open', t: 'Open the script', ic: 'open' });
    }
    if (k === 'link') {
      L.push({ v: 'open', t: 'Open the link', ic: 'open' });
      if (can) L.push({ v: 'editlink', t: 'Edit link…', ic: 'edit' });
    }
    if (k === 'doc') L.push({ v: 'open', t: 'Open the project', ic: 'open', k: 'Enter' });
    if (k === 'img') L.push({ v: 'open', t: 'Open the picture', ic: 'open', k: 'Enter' });
    if (k === 'item') L.push({ v: 'open', t: 'Open details', ic: 'open', k: 'Enter' });
    if (k === 'board') {
      L.push({ v: 'open', t: 'Open the board', ic: 'open', k: 'Enter' });
      if (can) L.push({ v: 'editlabel', t: 'Rename the board', ic: 'edit' });
    }
    if (can && k === 'group') {
      L.push({ v: 'editlabel', t: `Rename the ${c.col ? 'column' : 'group'}`, ic: 'edit' });
      if (c.col) L.push({ v: 'coltasks', t: 'Add tasks…', ic: 'task' });
      L.push({ v: 'tocol', t: c.col ? 'Make it a plain group' : 'Make it a column', ic: 'cols' });
    }
    return L;
  }
  // The rest of the menu, for one card or all selected ones.
  function selectionMenu(can, multi, group) {
    const L = [{ v: 'copy', t: 'Copy', ic: 'copy2', k: wsKbd('Ctrl') + '+C' }];
    if (!can) return L;
    L.push(
      { v: 'dup', t: 'Duplicate', ic: 'copy', k: wsKbd('Ctrl') + '+D' },
      multi
        ? { v: 'group', t: 'Group these cards', ic: 'group', k: wsKbd('Ctrl') + '+G' }
        : { v: 'connect', t: 'Connect to another card…', ic: 'dep' },
    );
    if (cur) L.push({ sep: 1 }, { v: 'moveup', t: 'Move to the parent board', ic: 'up2' });
    L.push(
      { sep: 1 },
      { v: 'front', t: 'Bring to front', ic: 'front' },
      { v: 'back', t: 'Send to back', ic: 'toback' },
      { sep: 1 },
      {
        v: 'del',
        t: group ? 'Delete the group (keeps its cards)' : 'Delete',
        ic: 'trash',
        danger: true,
        k: 'Del',
      },
    );
    return L;
  }
  // what the menu does, by the item's v; `id`: the first selected card
  const CARD_ACTS = {
    edit: (id) => startEdit(id),
    totodo: (id) => noteToTodo(id),
    open: (id) => WSD.card(id) && openCard(WSD.card(id)),
    editlink: (id) => editLink(id),
    editlabel: (id) => editLabel(id),
    coltasks: (id) => newTasks(null, id),
    tocol: (id) => toggleColumn(id),
    copy: () => copyToClipboard(),
    dup: () => dupSel(),
    group: () => groupSel(),
    front: () => order(true),
    back: () => order(false),
    del: () => delSel(),
    moveup: () => {
      const board = WSD.card(cur);
      moveTo(
        [...sel].filter((id) => WSD.card(id)),
        board ? bdOf(board) : '',
      );
    },
    connect: (id) => {
      connect = { from: id, side: null, armed: true };
      vp.classList.add('connecting');
      toast('Click the card you want to connect to');
    },
  };
  // a group becomes a column (its cards stack up in it), and the other way round
  function toggleColumn(id) {
    const c = WSD.card(id);
    if (!c) return;
    WSD.setCard(id, c.col ? { col: 0 } : { col: 1, width: Math.max(c.width || 0, 288) });
    const el = els.get(id);
    if (el) el._sig = ''; // draw it again
    sync();
  }
  async function cardMenu(x, y, id) {
    const c = WSD.card(id);
    if (!c) return;
    if (!sel.has(id)) {
      sel = new Set([id]);
      selE = null;
      paintSel();
      edges();
    }
    const can = WS.canEdit(),
      multi = sel.size > 1,
      own = multi ? [] : kindMenu(c, can),
      items = [
        ...own,
        ...(own.length ? [{ sep: 1 }] : []),
        ...selectionMenu(can, multi, !multi && cvKind(c) === 'group'),
      ];
    const v = await wsMenu(atPt(x, y), items, { w: 240 });
    if (!v) return;
    WSD.stopUndo();
    CARD_ACTS[v]([...sel][0]);
  }
  async function edgeMenu(x, y, id) {
    const e = WSD.edge(id);
    if (!e || !WS.canEdit()) return;
    selE = id;
    sel = new Set();
    paintSel();
    edges();
    const v = await wsMenu(
      atPt(x, y),
      [
        { v: 'label', t: e.label ? 'Change the label…' : 'Add a label…', ic: 'text' },
        { v: 'rev', t: 'Reverse the direction', ic: 'dep' },
        { sep: 1 },
        { v: 'del', t: 'Delete the connection', ic: 'trash', danger: true, k: 'Del' },
      ],
      { w: 230 },
    );
    WSD.stopUndo();
    if (v === 'label') editEdgeLabel(id);
    else if (v === 'rev') {
      WSD.setEdge(id, {
        fromNode: e.toNode,
        toNode: e.fromNode,
        fromSide: e.toSide || null,
        toSide: e.fromSide || null,
      });
      sync();
    } else if (v === 'del') {
      WSD.delEdge(id);
      selE = null;
      sync();
    }
  }
  async function spaceMenu(x, y) {
    const can = WS.canEdit(),
      p = toWorld(x, y),
      L = [];
    if (can)
      L.push(
        { v: 'note', t: 'New note here', ic: 'note' },
        { v: 'text', t: 'New text here', ic: 'text' },
        { v: 'todo', t: 'New to-do list here', ic: 'todo' },
        { v: 'task', t: 'New task here', ic: 'task' },
        { v: 'link', t: 'Add a link…', ic: 'link' },
        { v: 'group', t: 'New group', ic: 'group' },
        { v: 'column', t: 'New column', ic: 'cols' },
        { v: 'board', t: 'New board', ic: 'board' },
        { sep: 1 },
        { v: 'doc', t: 'Add a project…', ic: 'docs' },
        { v: 'img', t: 'Upload pictures or files…', ic: 'image' },
        { v: 'item', t: 'Add a milestone, event or existing task…', ic: 'task' },
        { sep: 1 },
      );
    if (can && clip) L.push({ v: 'paste', t: 'Paste here', ic: 'copy2', k: wsKbd('Ctrl') + '+V' });
    L.push(
      { v: 'all', t: 'Select all', ic: 'cursor', k: wsKbd('Ctrl') + '+A' },
      { v: 'fit', t: 'Zoom to fit', ic: 'fit', k: 'F' },
    );
    const v = await wsMenu(atPt(x, y), L, { w: 250 });
    if (!v) return;
    WSD.stopUndo();
    if (v === 'note') newNote(p);
    else if (v === 'text') newNote(p, 'text');
    else if (v === 'todo') newTodo(p);
    else if (v === 'task') typeTask(p);
    else if (v === 'link') newLink(p);
    else if (v === 'group') newGroup(p);
    else if (v === 'column') newColumn(p);
    else if (v === 'board') newBoard(p);
    else if (v === 'doc') pickProj(atPt(x, y), p);
    else if (v === 'item') pickItem(atPt(x, y), p);
    else if (v === 'img') {
      pendPos = p;
      host.querySelector('input.cv-file').click();
    } else if (v === 'paste') pasteClip(p);
    else if (v === 'all') {
      selectAll();
    } else if (v === 'fit') fit(null, true);
  }
  let pendPos = null;
  async function moreMenu(anchor) {
    const can = WS.canEdit();
    const v = await wsMenu(
      anchor,
      [
        { v: 'all', t: 'Select all', ic: 'cursor', k: wsKbd('Ctrl') + '+A' },
        { v: 'fit', t: 'Zoom to fit', ic: 'fit', k: 'F' },
        { v: 'z100', t: 'Zoom to 100%' },
        { v: 'mini', t: showMini ? 'Hide the overview map' : 'Show the overview map', ic: 'map' },
        { sep: 1 },
        { v: 'export', t: 'Export as JSON Canvas…', ic: 'download' },
        ...(can ? [{ v: 'import', t: 'Import a JSON Canvas file…', ic: 'upload' }] : []),
        { sep: 1 },
        { v: 'keys', t: 'Keyboard shortcuts', ic: 'kbd', k: '?' },
      ],
      { right: true, w: 260 },
    );
    if (v === 'all') selectAll();
    else if (v === 'fit') fit(null, true);
    else if (v === 'z100') zoomFull();
    else if (v === 'mini') toolClick({ target: host.querySelector('[data-a="mini"]') });
    else if (v === 'export') exportCanvas();
    else if (v === 'import') host.querySelector('input.cv-imp').click();
    else if (v === 'keys') wsKeys();
  }
  function selectAll() {
    setSel(
      CARDS().map((c) => c.id),
      null,
    );
  }
  let pasteN = 0; // how often the same cards were pasted without a place
  /* ---- clipboard: cards copied here paste back as cards; plain text and pictures from elsewhere
     become notes and pictures ---- */
  const textOf = (c) => {
    switch (c.type) {
      case 'text':
        return c.text || '';
      case 'link':
        return c.url || '';
      case 'file':
        return c.file || '';
      case 'board':
      case 'group':
        return c.label || '';
      case 'item':
        return (WSD.item(c.ref) || {}).title || '';
      case 'todo':
        return WTD.md(c);
      case 'char':
        return cvCharText(c);
    }
    return '';
  };
  function copySel() {
    const ids = descend(withContents([...sel].filter((id) => WSD.card(id))));
    if (!ids.size) return null;
    const cards = [...ids].map((id) => WTD.snapshot(WSD.card(id))),
      edges2 = WSD.edges()
        .filter((e) => ids.has(e.fromNode) && ids.has(e.toNode))
        .map((e) => ({ ...e }));
    const sig = cards.map(textOf).filter(Boolean).join('\n\n') || ' ';
    clip = { cards, edges: edges2, sig, at: Date.now() };
    return sig;
  }
  function copyToClipboard() {
    const t = copySel();
    if (t == null) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(t).catch(() => {});
    } catch {}
    toast(clip.cards.length === 1 ? 'Copied' : 'Copied ' + clip.cards.length + ' cards');
  }
  function insertClones(cards, edges2, dx, dy) {
    const map = new Map(),
      out = [];
    let z = nextZ();
    WSD.batch(() => {
      const ids0 = new Set(cards.map((c) => c.id));
      for (const c of cards) {
        const f = WTD.forCopy({ ...c });
        delete f.id;
        if (ids0.has(bdOf(c))) {
          f.x = c.x || 0;
          f.y = c.y || 0;
        } else {
          f.x = snap((c.x || 0) + dx);
          f.y = snap((c.y || 0) + dy);
          if (cur) f.bd = cur;
          else delete f.bd;
        }
        f.z = f.type === 'group' ? c.z | 0 : z++;
        const nid = WSD.addCard(f);
        if (nid) {
          map.set(c.id, nid);
          if (!ids0.has(bdOf(c))) out.push(nid);
        }
      }
      for (const c of cards)
        if (ids0.has(bdOf(c)) && map.has(c.id) && map.has(c.bd))
          WSD.setCard(map.get(c.id), { bd: map.get(c.bd) });
      for (const e of edges2) {
        if (!map.has(e.fromNode) || !map.has(e.toNode)) continue;
        const f = { ...e };
        delete f.id;
        f.fromNode = map.get(e.fromNode);
        f.toNode = map.get(e.toNode);
        WSD.addEdge(f);
      }
    });
    return out;
  }
  function pasteClip(pos) {
    if (!clip || !WS.canEdit()) return false;
    let dx, dy;
    if (pos) {
      dx = pos.x - Math.min(...clip.cards.map((c) => c.x || 0));
      dy = pos.y - Math.min(...clip.cards.map((c) => c.y || 0));
    } else dx = dy = 24 * ++pasteN; // a bit further each time, so it does not cover the last one
    const out = insertClones(clip.cards, clip.edges, dx, dy);
    if (out.length) {
      sel = new Set(out);
      selE = null;
      sync();
      toast(out.length === 1 ? 'Pasted' : 'Pasted ' + out.length + ' cards');
    }
    return true;
  }
  const canvasLive = (e) =>
    host &&
    host.isConnected &&
    WS.on &&
    WS.tab === 'canvas' &&
    !document.querySelector('.modal') &&
    !(e && e.target && wsTyping(e.target));
  document.addEventListener('copy', (e) => {
    if (!canvasLive(e)) return;
    const t = copySel();
    if (t == null) return;
    e.clipboardData.setData('text/plain', t);
    e.preventDefault();
    pasteN = 0;
  });
  document.addEventListener('cut', (e) => {
    if (!canvasLive(e) || !WS.canEdit()) return;
    const t = copySel();
    if (t == null) return;
    e.clipboardData.setData('text/plain', t);
    e.preventDefault();
    pasteN = 0;
    delSel();
  });
  document.addEventListener('paste', async (e) => {
    if (!canvasLive(e) || !WS.canEdit()) return;
    const dt = e.clipboardData;
    if (!dt) return;
    const fl = [...(dt.files || [])],
      txt = dt.getData('text/plain') || '',
      here = pointerWorld();
    if (fl.length) {
      e.preventDefault();
      placeFiles(fl, here && { x: here.x - 140, y: here.y - 80 });
      return;
    }
    if (clip && txt === clip.sig) {
      e.preventDefault();
      pasteClip(here);
      return;
    }
    const t = txt.trim();
    if (!t) return;
    e.preventDefault();
    const u = /\s/.test(t) ? null : cvUrl(t);
    if (u) {
      const p = here || viewCenter();
      add({ type: 'link', url: u, x: snap(p.x - 140), y: snap(p.y - 30), width: 280, height: 64 });
      return;
    }
    const p = here ? { x: snap(here.x - 110), y: snap(here.y - 30) } : spot(220, 140),
      lines = t.length;
    add({
      type: 'text',
      style: 'sticky',
      text: t.slice(0, 20000),
      x: p.x,
      y: p.y,
      width: lines > 400 ? 340 : 220,
      height: 140,
    });
  });
  const pointerWorld = () => {
    if (!vp) return null;
    const r = vp.getBoundingClientRect();
    if (
      mouse.x < r.left ||
      mouse.x > r.right ||
      mouse.y < r.top ||
      mouse.y > r.bottom ||
      performance.now() - mouseAt > 15000
    )
      return null;
    const p = toWorld(mouse.x, mouse.y);
    return { x: p.x, y: p.y };
  };
  let mouseAt = 0;
  /* ---- the overview map ---- */
  function drawMini() {
    if (!mini || mini.hidden || !showMini) return;
    const s = vpSize(),
      scale = cvDrawMap(mini, {
        view: { x: -V.x / V.z, y: -V.y / V.z, w: s.w / V.z, h: s.h / V.z },
        cards: CARDS()
          .map((c) => ({ c, r: rectOf(c.id) }))
          .filter((o) => o.r),
        pointers: [...cursors.values()],
      });
    if (scale) mini._m = scale;
  }
  function miniMove(e) {
    const m = mini && mini._m;
    if (!m) return;
    const r = mini.querySelector('canvas').getBoundingClientRect(),
      s = vpSize();
    const wx = (e.clientX - r.left - m.ox) / m.sc,
      wy = (e.clientY - r.top - m.oy) / m.sc;
    V.x = s.w / 2 - wx * V.z;
    V.y = s.h / 2 - wy * V.z;
    applyV();
  }
  /* ---- live cursors of the other people on this canvas ---- */
  let curSent = 0,
    awHooked = null;
  function aw() {
    return (typeof provider !== 'undefined' && provider && provider.awareness) || null;
  }
  function sendCursor(e) {
    const a = aw();
    if (!a) return;
    const n = performance.now();
    if (n - curSent < 70) return;
    curSent = n;
    const p = toWorld(e.clientX, e.clientY);
    a.setLocalStateField('wsCursor', {
      x: Math.round(p.x),
      y: Math.round(p.y),
      v: 'canvas',
      b: cur,
      t: Date.now(),
    });
  }
  function hideMyCursor() {
    const a = aw();
    if (a)
      try {
        a.setLocalStateField('wsCursor', null);
      } catch {}
  }
  function drawCursors() {
    const a = aw();
    if (!a || !world) return;
    const layer = curL;
    if (!layer) return;
    const now = Date.now(),
      seen = new Set();
    cursors = new Map();
    for (const [cid, st] of a.getStates()) {
      if (
        cid === a.clientID ||
        !st ||
        !st.wsCursor ||
        st.wsCursor.v !== 'canvas' ||
        (st.wsCursor.b || '') !== cur ||
        !st.user
      )
        continue;
      if (now - (st.wsCursor.t || 0) > 25000) continue;
      const key = String(cid);
      seen.add(key);
      let el = layer.querySelector('[data-c="' + key + '"]');
      const col = st.user.color || '#2563eb';
      if (!el) {
        el = document.createElement('div');
        el.className = 'cv-cu';
        el.dataset.c = key;
        el.innerHTML =
          `<svg width="18" height="20" viewBox="0 0 18 20">` +
          `<path d="M2 1l13 8-6 1.4L6 17z" fill="${esc(col)}" stroke="#fff" stroke-width="1.4" ` +
          `stroke-linejoin="round"/>` +
          `</svg><span></span>`;
        layer.appendChild(el);
      }
      el.style.left = st.wsCursor.x + 'px';
      el.style.top = st.wsCursor.y + 'px';
      const sp = el.querySelector('span');
      sp.textContent = String(st.user.name || '')
        .split(' ')[0]
        .slice(0, 18);
      sp.style.background = col;
      cursors.set(cid, { p: { x: st.wsCursor.x, y: st.wsCursor.y }, color: col });
    }
    layer.querySelectorAll('.cv-cu').forEach((n) => {
      if (!seen.has(n.dataset.c)) n.remove();
    });
    drawMini();
  }
  function hookAwareness() {
    const a = aw();
    if (!a || awHooked === a) return;
    awHooked = a;
    a.on('change', () => {
      if (host && WS.tab === 'canvas') drawCursors();
    });
  }
  setInterval(() => {
    if (host && WS.on && WS.tab === 'canvas' && cursors.size) drawCursors();
  }, 6000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hideMyCursor();
  });
  /* ---- JSON Canvas: export and import (https://jsoncanvas.org) ---- */
  function exportCanvas() {
    const nodes = [];
    for (const c of CARDS()) {
      const r = rectOf(c.id),
        n = cvNodeOf(c, { charText: cvCharText, kids });
      if (!n) continue;
      nodes.push({
        id: c.id,
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.w),
        height: Math.round(r.h),
        ...(c.color ? { color: String(c.color) } : {}),
        ...n,
      });
    }
    const ids = new Set(nodes.map((n) => n.id)),
      edges = WSD.edges()
        .filter((e) => ids.has(e.fromNode) && ids.has(e.toNode))
        .map(cvEdgeOf);
    const name = String((proj && proj.title) || 'canvas')
      .replace(/[^\p{L}\p{N} ._-]+/gu, '')
      .trim()
      .slice(0, 60);
    const blob = new Blob([JSON.stringify({ nodes, edges }, null, 2)], {
        type: 'application/json',
      }),
      a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '.canvas';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Exported ' + nodes.length + ' cards');
  }
  async function importCanvas(file) {
    if (!file || !WS.canEdit()) return;
    if (file.size > 3e6) {
      toast('That file is too large for a canvas');
      return;
    }
    const got = await cvReadFile(file);
    if (!got) return;
    // to the right of what is here already
    const have = CARDS().length ? bboxOf(CARDS().map((c) => c.id)) : null,
      dx = have ? have.x + have.w + 80 - Math.min(...got.nodes.map((n) => cvPosIn(n.x))) : 0,
      dy = have ? have.y - Math.min(...got.nodes.map((n) => cvPosIn(n.y))) : 0,
      ids = new Map(),
      added = [];
    let z = nextZ();
    WSD.batch(() => {
      for (const n of got.nodes) {
        const layer = n.type === 'group' ? 0 : z++, // groups lie under the cards
          own = cvCardIn(n),
          color = cvColorIn(n.color);
        if (!own) continue;
        const id = WSD.addCard({
          x: snap(cvPosIn(n.x) + dx),
          y: snap(cvPosIn(n.y) + dy),
          width: cvNumIn(n.width, 240, 24, 6000),
          height: cvNumIn(n.height, 120, 24, 6000),
          z: layer,
          ...(color ? { color } : {}),
          ...own,
          ...(cur ? { bd: cur } : {}), // on the board that is open
        });
        if (!id) continue;
        ids.set(n.id, id);
        added.push(id);
      }
      for (const e of got.edges)
        if (e && ids.has(e.fromNode) && ids.has(e.toNode)) WSD.addEdge(cvEdgeIn(e, ids));
    });
    sel = new Set(added);
    sync();
    fit(added, true);
    toast('Imported ' + added.length + ' cards');
  }
  /* ---- keys ---- */
  // one letter, without Ctrl, Alt or Shift
  const LETTERS = {
    v: () => setTool('select'),
    h: () => setTool('hand'),
    f: () => fit(sel.size ? [...sel] : null, true),
  };
  // the same, for who can edit
  const NEW_LETTERS = {
    n: () => newNote(),
    t: () => newNote(null, 'text'),
    l: () => newLink(),
    o: () => newTodo(),
    g: () => newGroup(),
    c: () => newColumn(),
    b: () => newBoard(),
    i: () => host.querySelector('input.cv-file').click(),
    d: () => pickProj(),
    k: () => typeTask(),
  };
  // Escape stops one thing at a time: the line you draw, the tool, the selection, the board.
  function onEscape() {
    if (connect) {
      connect = null;
      vp.classList.remove('connecting');
      edges();
    } else if (tool !== 'select') setTool('select');
    else if (sel.size || selE) setSel([], null);
    else if (cur) upBoard();
    else return false;
    return true;
  }
  // Enter: writes in the selected card or line, or opens it
  function onEnter(can) {
    if (selE) {
      editEdgeLabel(selE);
      return true;
    }
    const c = sel.size === 1 && WSD.card([...sel][0]);
    if (!c) return false;
    if (can && ['text', 'group', 'todo', 'char'].includes(c.type)) startEdit(c.id);
    else openCard(c);
    return true;
  }
  // moves the selected cards, or else the view
  function onArrow(key, step, can) {
    const dx = { ArrowLeft: -step, ArrowRight: step }[key] || 0,
      dy = { ArrowUp: -step, ArrowDown: step }[key] || 0;
    if (sel.size && can) return nudge(dx, dy);
    V.x -= dx * V.z * 1.5;
    V.y -= dy * V.z * 1.5;
    applyV();
  }
  // → true when the key did something here
  function onKey(e) {
    if (!e.repeat) WSD.stopUndo();
    const k = e.key || '',
      letter = k.toLowerCase(),
      can = WS.canEdit();
    if (k === 'Escape') return onEscape();
    if ((WS_MAC ? e.metaKey : e.ctrlKey) && !e.altKey) {
      if (letter === 'g') {
        if (can && !e.shiftKey) groupSel();
        return true;
      }
      if (e.shiftKey || (letter !== 'a' && letter !== 'd')) return false;
      if (letter === 'a') selectAll();
      else if (can) dupSel();
      return true;
    }
    if (e.altKey) return false;
    if (k === '+' || k === '=') zoomBy(1.25);
    else if (k === '-' || k === '_') zoomBy(1 / 1.25);
    else if (k === 'Delete' || k === 'Backspace') {
      if (!can || !(sel.size || selE)) return false;
      delSel();
    } else if (k === 'Enter' || k === 'F2') return onEnter(can);
    else if (k.startsWith('Arrow')) onArrow(k, e.shiftKey ? 40 : SNAP, can);
    else {
      const fn = LETTERS[letter] || (can && NEW_LETTERS[letter]);
      if (!fn || e.shiftKey) return false;
      fn();
    }
    return true;
  }
  const zoomFull = () => zoomBy(1 / (to || V).z); // to 100%
  // zooms f times from the middle of the screen
  function zoomBy(f) {
    const r = vp.getBoundingClientRect();
    zoomAt(r.left + vp.clientWidth / 2, r.top + vp.clientHeight / 2, f, true);
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        e.code !== 'Space' ||
        !host ||
        !WS.on ||
        WS.tab !== 'canvas' ||
        document.querySelector('.modal') ||
        wsTyping(e.target)
      )
        return;
      const a = document.activeElement;
      if (a && a !== document.body && a !== vp && a !== host) return;
      e.preventDefault();
      if (!e.repeat) {
        space = true;
        vp.classList.add('hand');
      }
    },
    true,
  );
  const unspace = () => {
    if (space) {
      space = false;
      if (vp) vp.classList.toggle('hand', tool === 'hand');
    }
  };
  document.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') unspace();
    },
    true,
  );
  window.addEventListener('blur', unspace);
  // is Ctrl really down? (see wheelZoom)
  for (const type of ['keydown', 'keyup', 'blur'])
    window.addEventListener(type, (e) => (ctrlDown = !!e.ctrlKey), true);
  /* ---- put it together ---- */
  function canvasHtml(can) {
    // a button: what it does (data-a), its icon, its tooltip and its name for screen readers
    const btn = (cls, a, ic, size, title, label = title) =>
      `<button type="button" class="${cls}" data-a="${a}" title="${title}" aria-label="${label}">` +
      `${wsIc(ic, size)}</button>`;
    const bar = (...x) => btn('wsbtn gh sq', ...x),
      tool = (a, ic, title, label) => btn('cv-tb', a, ic, 18, title, label),
      zoom = (a, ic, title, label) => btn('cv-tb', a, ic, 16, title, label),
      big = (a, ic, text, cls = '') =>
        `<button type="button" class="wsbtn${cls}" data-a="${a}">${wsIc(ic, 15)}${text}</button>`,
      gap = `<i class="cv-sep"></i>`;
    const top =
      `<div class="ws-bar cv-bar">` +
      `<h2 class="cv-crumbs"><b class="cv-bc cur">Canvas</b></h2><span class="sp"></span>` +
      (can
        ? bar('undo', 'undo', 16, `Undo (${wsKbd('Ctrl')}+Z)`, 'Undo') +
          bar('redo', 'redo', 16, `Redo (${wsKbd('Ctrl')}+Shift+Z)`, 'Redo')
        : '') +
      `${bar('more', 'more', 16, 'More', 'More options')}</div>`;
    const empty =
      `<div class="cv-empty" hidden><div><b>A blank canvas</b>` +
      `<p>Gather notes, pictures, links, projects and tasks in one place, and draw ` +
      `lines between the ones that belong together.</p>` +
      (can
        ? `<div class="cv-eb">${big('t-note', 'note', 'Add a note', ' pri')}` +
          `${big('t-doc', 'docs', 'Add a project')}${big('t-task', 'task', 'Add a task')}</div>` +
          `<p class="cv-eh2">Double-click anywhere to write a note. Drop pictures or ` +
          `files here. Drag from the dots on a card's edge to connect it to another.</p>`
        : '') +
      `</div></div>`;
    const tools =
      `<div class="cv-tools" role="toolbar" aria-label="Canvas tools">` +
      btn('cv-tb on', 't-select', 'cursor', 18, 'Select (V)', 'Select tool') +
      tool('t-hand', 'hand', 'Move around (H, or hold Space)', 'Hand tool') +
      (can
        ? gap +
          tool('t-note', 'note', 'Note (N)', 'Add a note') +
          tool('t-text', 'text', 'Text (T)', 'Add text') +
          tool('t-todo', 'todo', 'To-do list (O)', 'Add a to-do list') +
          tool('t-link', 'link', 'Link (L)', 'Add a link') +
          tool(
            't-board',
            'board',
            'Board: a card that opens into its own canvas (B)',
            'Add a board',
          ) +
          tool('t-group', 'group', 'Group (G)', 'Add a group') +
          tool('t-col', 'cols', 'Column: cards dropped in it stack up (C)', 'Add a column') +
          gap +
          tool('t-img', 'image', 'Picture or file (I)', 'Upload a picture or file') +
          tool('t-doc', 'docs', 'Project (D)', 'Add a project') +
          tool('t-task', 'task', 'Task (K), milestone or event', 'Add a task')
        : '') +
      `</div>`;
    const zooms =
      `<div class="cv-zoom">${zoom('zout', 'minus', 'Zoom out (-)', 'Zoom out')}` +
      `<button type="button" class="cv-zl" data-a="zlbl" title="Back to 100%">100%</button>` +
      `${zoom('zin', 'plus', 'Zoom in (+)', 'Zoom in')}${gap}` +
      zoom('zfit', 'fit', 'Zoom to fit (F)', 'Zoom to fit') +
      `${btn(showMini ? 'cv-tb on' : 'cv-tb', 'mini', 'map', 16, 'Overview map')}</div>`;
    return (
      `<div class="cv-root">${top}` +
      `<div class="cv-stage" tabindex="0" data-autofocus ` +
      `aria-label="Canvas. Press ? for keyboard shortcuts">` +
      `<div class="cv-world"><div class="cv-gl-layer"></div>` +
      `<svg class="cv-edges" width="1" height="1" overflow="visible"></svg>` +
      `<div class="cv-cards"></div><div class="cv-labels"></div>` +
      `<div class="cv-cur"></div><div class="cv-ui" hidden></div></div>` +
      `<div class="cv-ctx" hidden></div>${empty}${tools}` +
      `<div class="cv-mini"${showMini ? '' : ' hidden'}>` +
      `<canvas aria-hidden="true"></canvas></div>` +
      `${zooms}</div>` +
      `<input type="file" class="cv-file" multiple hidden>` +
      `<input type="file" class="cv-imp" accept=".canvas,.json,application/json" hidden></div>`
    );
  }
  function build(h) {
    h.innerHTML = canvasHtml(WS.canEdit());
    host = h;
    vp = h.querySelector('.cv-stage');
    world = h.querySelector('.cv-world');
    gL = h.querySelector('.cv-gl-layer');
    cL = h.querySelector('.cv-cards');
    eSvg = h.querySelector('.cv-edges');
    lL = h.querySelector('.cv-labels');
    curL = h.querySelector('.cv-cur');
    zoomShown = 0;
    ui = h.querySelector('.cv-ui');
    ctxEl = h.querySelector('.cv-ctx');
    mini = h.querySelector('.cv-mini');
    els.clear();
    ctxSig = '';
    bindStage();
    bindDrop();
    bindMini();
    ctxEl.addEventListener('click', ctxClick);
    for (const part of ['.cv-tools', '.cv-zoom', '.cv-empty'])
      h.querySelector(part).addEventListener('click', toolClick);
    h.querySelector('.cv-bar').addEventListener('click', barClick);
    bindPickers(h);
    if (typeof ResizeObserver !== 'undefined') {
      h._ro = new ResizeObserver(() => {
        if (!host || host.hidden) return;
        placeCtx();
        drawMini();
      });
      h._ro.observe(vp);
    }
    host._cv = true;
    // the first time, everything is made to fit once the cards are there
    initFit = !loadV();
    if (initFit) {
      V.x = vpSize().w / 2;
      V.y = vpSize().h / 2;
      V.z = 1;
    }
    hookAwareness();
  }
  // the mouse, fingers and wheel on the canvas itself
  function bindStage() {
    vp.addEventListener('pointerdown', pdown);
    vp.addEventListener('pointermove', (e) => {
      mouse = { x: e.clientX, y: e.clientY };
      mouseAt = performance.now();
      // the button was let go where the canvas could not see it, over a menu for example
      if (e.pointerType === 'mouse' && !e.buttons) {
        pointers.delete(e.pointerId);
        if (drag || fresh) pup(e);
      }
      if (!drag && e.pointerType === 'mouse') sendCursor(e);
      if (drag || pinch) pmove(e);
    });
    vp.addEventListener('pointerup', pup);
    vp.addEventListener('pointercancel', pup);
    vp.addEventListener('pointerleave', () => {
      if (!drag) hideMyCursor();
    });
    vp.addEventListener('dblclick', dbl);
    vp.addEventListener('wheel', wheel, { passive: false });
    vp.addEventListener('click', cardClick);
    vp.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target.closest('.cv-ctx,.cv-tools,.cv-zoom,.cv-mini')) return;
      const card = e.target.closest('.cv-card'),
        line = e.target.closest('.cv-eh,.cv-el');
      if (card) cardMenu(e.clientX, e.clientY, card.dataset.id);
      else if (line) edgeMenu(e.clientX, e.clientY, (line.closest('.cv-e') || line).dataset.id);
      else spaceMenu(e.clientX, e.clientY);
    });
  }
  // the bar at the top: the path of boards, undo and redo, and the same buttons as the tools
  function barClick(e) {
    const board = e.target.closest('[data-bc]'),
      b = e.target.closest('[data-a]');
    if (board) setBoard(board.dataset.bc);
    else if (!b) return;
    else if (b.dataset.a === 'undo') WSD.undo();
    else if (b.dataset.a === 'redo') WSD.redo();
    else toolClick(e);
  }
  // choosing files to put on the canvas, or a canvas to import
  function bindPickers(h) {
    h.querySelector('input.cv-file').addEventListener('change', (e) => {
      const list = [...e.target.files],
        p = pendPos;
      e.target.value = '';
      pendPos = null;
      if (list.length) placeFiles(list, p && { x: p.x - 140, y: p.y - 80 });
    });
    h.querySelector('input.cv-imp').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      importCanvas(f);
    });
  }
  // dragging in the overview map moves the view
  function bindMini() {
    let held = null;
    mini.addEventListener('pointerdown', (e) => {
      held = e.pointerId;
      mini.setPointerCapture(e.pointerId);
      miniMove(e);
      e.stopPropagation();
    });
    mini.addEventListener('pointermove', (e) => {
      if (held === e.pointerId) miniMove(e);
    });
    mini.addEventListener('pointerup', () => (held = null));
  }
  // dropping files from the computer, rows of the side bar, and links on the canvas
  function bindDrop() {
    const DROPS = ['Files', 'text/uri-list'];
    vp.addEventListener('dragover', (e) => {
      const types = [...(e.dataTransfer.types || [])];
      if (!WS.canEdit() || !(WSB.held() || DROPS.some((t) => types.includes(t)))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      vp.classList.add('dropping');
    });
    vp.addEventListener('dragleave', (e) => {
      if (!vp.contains(e.relatedTarget)) vp.classList.remove('dropping');
    });
    vp.addEventListener('drop', (e) => {
      vp.classList.remove('dropping');
      if (!WS.canEdit()) return;
      e.preventDefault();
      e.stopPropagation();
      dropOnCanvas(e.dataTransfer, toWorld(e.clientX, e.clientY));
    });
  }
  function dropOnCanvas(dt, p) {
    if (WSB.held()) return put(WSB.held(), p);
    if (dt.files && dt.files.length)
      return placeFiles(dt.files, { x: p.x - 140, y: p.y - 80 });
    const url = cvUrl((dt.getData('text/uri-list') || '').split('\n')[0]);
    if (url)
      add({
        type: 'link',
        url,
        x: snap(p.x - 140),
        y: snap(p.y - 30),
        width: 280,
        height: 64,
      });
  }
  let initFit = false;
  function render(h) {
    if (host === h && h._cv && h.querySelector('.cv-stage')) {
      sync();
      applyV();
      return;
    }
    build(h);
    sync();
    if (initFit && CARDS().length) fit(null, false);
    else applyV();
    setTool('select');
  }
  function update(ch, h) {
    if (!host || host !== h) return render(h);
    if (
      (ch &&
        (ch.cards ||
          ch.edges ||
          ch.items ||
          ch.cfg ||
          ch.files ||
          ch.undo !== undefined ||
          ch.people)) ||
      !ch
    )
      sync();
    else later();
  }
  function onShow() {
    if (!host) return;
    hookAwareness();
    sync();
    applyV();
  }
  function onHide() {
    hideMyCursor();
    unspace();
  }
  function reset() {
    typing = null;
    WTD.reset();
    for (const { url } of imgUrls.values()) URL.revokeObjectURL(url);
    imgUrls.clear();
    els.clear();
    if (host && host._ro) host._ro.disconnect();
    cur = '';
    hideMyCursor();
    host = vp = world = gL = cL = eSvg = lL = curL = ui = ctxEl = mini = null;
    sel = new Set();
    selE = null;
    drag = null;
    connect = null;
    pend = null;
    pre = null;
    editId = null;
    cursors = new Map();
    pointers.clear();
    pinch = null;
    fresh = false;
    to = null;
    ctxSig = '';
  }
  /* things other parts of the workspace need */
  function addItem(id) {
    WS.show('canvas');
    setTimeout(() => {
      if (!host) return;
      const have = cardsOf('item', id)[0];
      if (have) {
        focusCard(have.id);
        return;
      }
      newItemCard(id);
    }, 40);
  }
  // from the side bar: a project ("project:CODE|Title") or a task ("item:ID"). Dropped at `pos`, or
  // clicked: then it goes in the middle, or you are taken to the card it has already.
  function put(ref, pos) {
    const isItem = ref.startsWith('item:'),
      key = isItem ? ref.slice(5) : ref,
      have = !pos && cardsOf(isItem ? 'item' : 'file', key)[0];
    if (have) return focusCard(have.id);
    WSD.stop();
    if (isItem) newItemCard(key, pos);
    else newDocCard(key, pos);
  }
  const cardsOf = (kind, key) =>
    WSD.cards().filter((c) =>
      kind === 'item'
        ? (c.type === 'item' && c.ref === key) ||
          (c.type === 'todo' && WTD.rows(c).some((r) => r.ref === key))
        : c.type === 'file' &&
          (wsIsProjRef(key) && wsIsProjRef(c.file)
            ? wsProjParts(c.file).code === wsProjParts(key).code
            : c.file === key),
    );
  return {
    render,
    update,
    onKey,
    onShow,
    onHide,
    reset,
    newNote: (p, k) => {
      if (!host) {
        WS.show('canvas');
      }
      setTimeout(() => newNote(p, k), host ? 0 : 60);
    },
    focusCard: (id) => {
      const go = () => focusCard(id);
      host ? go() : setTimeout(go, 80);
    },
    addItem,
    cardsOf,
    fit: () => fit(null, true),
    // for the side bar
    board: () => cur,
    setBoard,
    newBoard: () => newBoard(),
    put,
  };
})();
WS.register({
  id: 'canvas',
  render: WCV.render,
  update: WCV.update,
  onKey: WCV.onKey,
  onShow: WCV.onShow,
  onHide: WCV.onHide,
  reset: WCV.reset,
});
