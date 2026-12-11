/*
 * Canvas (WCV): an infinite board of notes, text, pictures, links, documents and
 * tasks, in the spirit of JSON Canvas. Boards inside boards, connections, groups
 * and columns, panning and zooming, the overview map, other people's pointers,
 * copy and paste, and JSON Canvas import and export.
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
  back:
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
    HUES = { 1: 4, 2: 28, 3: 46, 4: 145, 5: 188, 6: 275 },
    KEYC = () => 'aau:ws:cv:' + ((proj && proj.id) || '') + (cur ? ':' + cur : '');
  let host = null,
    vp = null,
    world = null,
    gL = null,
    cL = null,
    eSvg = null,
    lL = null,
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
  const isImg = (n) => !wsIsProjRef(n) && IMG_RE.test(n || '') && !(files && files.has(n));
  const kindOf = (c) =>
    c.type === 'text'
      ? c.style === 'plain'
        ? 'plain'
        : c.style === 'card'
          ? 'card'
          : 'note'
      : c.type === 'file'
        ? isImg(c.file)
          ? 'img'
          : 'doc'
        : c.type === 'link'
          ? 'link'
          : c.type === 'item'
            ? 'item'
            : c.type === 'board'
              ? 'board'
              : c.type === 'todo'
                ? 'todo'
                : c.type === 'char'
                  ? 'char'
                  : 'group';
  const hexHue = (h) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    if (!m) return null;
    const n = parseInt(m[1], 16),
      r = (n >> 16) / 255,
      g = ((n >> 8) & 255) / 255,
      b = (n & 255) / 255,
      mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      d = mx - mn;
    if (!d) return -1;
    let x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    x *= 60;
    return Math.round(x < 0 ? x + 360 : x);
  };
  const hueOf = (col) =>
    col == null || col === '' ? null : HUES[col] != null ? HUES[col] : hexHue(col);
  const toneOf = (col) => {
    const h = hueOf(col);
    return h == null ? '' : wsTone(h);
  };
  const snap = (v) => Math.round(v / SNAP) * SNAP;
  const nextZ = () => {
    let m = 0;
    for (const c of WSD.cards()) if (c.type !== 'group' && (c.z | 0) > m) m = c.z | 0;
    return m + 1;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const urlOk = (u) => {
    u = String(u || '').trim();
    if (!u) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try {
      const x = new URL(u);
      return /^https?:$/.test(x.protocol) ? x.href : null;
    } catch {
      return null;
    }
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
  const BW = 84,
    BH = 124; // a board is a small app icon: a rounded square with its name underneath
  function rectOf(id) {
    const c = WSD.card(id);
    if (!c) return null;
    const pv = pre && pre.get(id);
    if (pv) return pv;
    if (c.type === 'board') return { x: c.x || 0, y: c.y || 0, w: BW, h: BH };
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
  function applyV() {
    if (!world) return;
    world.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.z})`;
    world.style.setProperty('--iz', String(1 / V.z));
    world.style.setProperty('--ak', String(Math.max(1, 0.85 / V.z)));
    const g = 24 * V.z;
    vp.style.backgroundSize = `${g}px ${g}px`;
    vp.style.backgroundPosition = `${V.x}px ${V.y}px`;
    vp.classList.toggle('nogrid', g < 9);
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
        V.z = clamp(o.z, 0.1, 3);
        return true;
      }
    } catch {}
    return false;
  }
  function zoomAt(cx, cy, f) {
    const r = vp.getBoundingClientRect(),
      z2 = clamp(V.z * f, 0.1, 3);
    if (z2 === V.z) return;
    const px = cx - r.left,
      py = cy - r.top;
    V.x = px - (px - V.x) * (z2 / V.z);
    V.y = py - (py - V.y) * (z2 / V.z);
    V.z = z2;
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
      z = clamp(
        Math.min((s.w - pad * 2) / Math.max(bb.w, 1), (s.h - pad * 2) / Math.max(bb.h, 1)),
        0.15,
        1.2,
      );
    V.z = z;
    V.x = (s.w - bb.w * z) / 2 - bb.x * z;
    V.y = (s.h - bb.h * z) / 2 - bb.y * z;
    if (anim && world) {
      world.style.transition = 'transform .28s ease';
      setTimeout(() => {
        if (world) world.style.transition = '';
      }, 320);
    }
    applyV();
  }
  function focusCard(id) {
    const cc = WSD.card(id);
    if (cc && bdOf(cc) !== cur) setBoard(bdOf(cc));
    const r = rectOf(id);
    if (!r || !vp) return;
    const s = vpSize();
    V.z = clamp(Math.max(V.z, 0.8), 0.1, 1.4);
    V.x = s.w / 2 - (r.x + r.w / 2) * V.z;
    V.y = s.h / 2 - (r.y + r.h / 2) * V.z;
    world.style.transition = 'transform .3s ease';
    setTimeout(() => {
      if (world) world.style.transition = '';
    }, 340);
    applyV();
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
    if (k === 'todo') base.push(JSON.stringify(todoList(c)));
    if (k === 'char') base.push(charSig(c));
    if (k === 'doc') {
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
    return (
      `<div class="cv-it ws-tone" style="${wsTone(wsHue(it))}">` +
      `<div class="cv-ih"><span class="cv-ik">` +
      (it.k === 'task'
        ? `<button type="button" class="cv-ck${it.done ? ' on' : ''}" data-a="ck" aria-label="` +
          (it.done ? 'Mark as not done' : 'Mark as done') +
          `">${wsIc('check', 11)}</button>`
        : it.k === 'ms'
          ? '<i class="cm-dia"></i>'
          : wsIc('event', 14)) +
      `${wsKindName(it.k)}</span>` +
      (col ? `<span class="cv-st"><i class="ws-dot"></i>${esc(col.n)}</span>` : '') +
      `</div>` +
      `<div class="cv-it-t${it.done ? ' done' : ''}">${esc(it.title || '(untitled)')}</div>` +
      `<div class="cv-im">` +
      (due
        ? `<span class="kb-m kb-due ${due.cls}">${wsIc('clock', 13)}` + `${esc(due.label)}</span>`
        : when
          ? `<span class="kb-m">${wsIc('clock', 13)}${esc(when)}</span>`
          : '') +
      (pri ? `<span class="kb-m kb-pri p${pri}">${wsIc('flag', 13)}</span>` : '') +
      ((it.cl || []).length
        ? `<span class="kb-m">${wsIc('check', 13)}` +
          `${(it.cl || []).filter((x) => x.d).length}/${it.cl.length}</span>`
        : '') +
      (it.tags || [])
        .map((t) => tags.find((y) => y.id === t))
        .filter(Boolean)
        .map((t) => `<span class="ws-chip ws-tone" style="${wsTone(t.h)}">${esc(t.n)}</span>`)
        .join('') +
      `<span class="ws-avs">` +
      (it.who || [])
        .slice(0, 3)
        .map((w) => wsAvatar(w, 18))
        .join('') +
      `</span></div></div>`
    );
  }
  /* ---- to-do lists, like Milanote's: a title and items you tick off. Each item is { t: its text,
     d: 1 when done }, kept in the card's `todos`; the title is its `label`. ---- */
  const todoList = (c) =>
    (Array.isArray(c.todos) ? c.todos : []).filter((x) => x && typeof x.t === 'string');
  function todoHtml(c) {
    const L = todoList(c),
      done = L.filter((x) => x.d).length;
    return (
      `<div class="cv-tdh"><b class="${c.label ? '' : 'cv-ph'}">${esc(c.label || 'To-do')}</b>` +
      (L.length ? `<span class="cv-tdn">${done}/${L.length}</span>` : '') +
      `</div>` +
      (L.length
        ? `<ul class="cv-tdl">` +
          L.map(
            (x, i) =>
              `<li class="${x.d ? 'done' : ''}">` +
              `<button type="button" class="cv-tdc" data-a="tdck" data-i="${i}" role="checkbox" ` +
              `aria-checked="${x.d ? 'true' : 'false'}" aria-label="Done">` +
              `${x.d ? wsIc('check', 12) : ''}</button>` +
              `<span class="cv-tdx">${esc(x.t)}</span></li>`,
          ).join('') +
          `</ul>`
        : `<div class="cv-ph">No items yet</div>`)
    );
  }
  /* ---- characters from a screenplay: a live view of a character in a .final file of another
     project (`proj`: its code, `file`, `rid`: the character's record id, `name`: the name when it
     was put here, shown while the script loads). Details and the picture are kept in the script,
     and edits here are written there (see linked.js). ---- */
  const charResync = () => {
    if (world && host && host.isConnected) sync();
  };
  // → { L, rec, nm: the name, cast: speeches and words } or { L, wait } or { L, gone }
  function charInfo(c) {
    const L = lkOpen(c.proj);
    if (!L.subs.has(charResync)) L.subs.add(charResync);
    if (!L.synced) return { L, wait: true };
    const r = lkFinal(L, c.file);
    if (!r) return { L, gone: 'file' };
    const rec = r.doc.characters.find((x) => x.id === c.rid);
    if (!rec) return { L, gone: 'char' };
    const nm = String(rec.name || '')
      .trim()
      .toUpperCase();
    if (!r.cast) r.cast = FL.cast(r.doc);
    return { L, rec, nm, cast: r.cast.find((x) => x.name === nm) };
  }
  function charSig(c) {
    const i = charInfo(c);
    return JSON.stringify([
      i.wait,
      i.gone,
      i.rec,
      i.cast && [i.cast.speeches, i.cast.words],
      i.rec && i.rec.img ? i.L.assets.get(i.rec.img) : null,
    ]);
  }
  function charHtml(c) {
    const i = charInfo(c),
      nm = i.nm || c.name || 'Character';
    const av =
      `<span class="cv-chav" style="--h:${spHue(nm)}">` +
      esc((nm.match(/[A-Z0-9]/i) || ['?'])[0].toUpperCase()) +
      `<img alt="" hidden></span>`;
    const head = (meta) =>
      `<div class="cv-chh">${av}<span class="cv-cht"><b>${esc(nm)}</b>` +
      `<small>${meta}</small></span></div>`;
    if (i.wait) return head('Loading the script…');
    if (i.gone)
      return (
        head('Character') +
        `<div class="cv-dm miss">` +
        (i.gone === 'file' ? 'The script is no longer there' : 'No longer in the script') +
        `</div>`
      );
    const r = i.rec,
      meta = i.cast
        ? `${i.cast.speeches} ${i.cast.speeches === 1 ? 'speech' : 'speeches'} · ` +
          `${i.cast.words.toLocaleString()} words`
        : 'Not in the script yet';
    return (
      head(meta) +
      (r.desc ? `<div class="cv-chd">${esc(r.desc)}</div>` : '') +
      (r.notes ? `<div class="cv-chn">${esc(r.notes)}</div>` : '') +
      (r.desc || r.notes ? '' : `<div class="cv-ph">No details yet</div>`) +
      `<div class="cv-df"><button type="button" class="cv-open" data-a="open">Open the script ` +
      `${wsIc('arrow', 13)}</button></div>`
    );
  }
  function loadCharPic(el, c) {
    const i = charInfo(c);
    if (!i.rec || !i.rec.img) return;
    lkPicUrl(i.L, i.rec.img)
      .then((u) => {
        const im = el.querySelector('.cv-chav img');
        if (!u || !im) return;
        im.src = u;
        im.hidden = false;
      })
      .catch(() => {});
  }
  // the details of a character card, edited in a dialog and saved in the script
  async function editChar(id) {
    const c = WSD.card(id),
      i = c && charInfo(c);
    if (!i || !i.rec) {
      if (i && i.wait) toast('The script is still loading');
      return;
    }
    const v = await modal((box, done) => {
      box.innerHTML =
        `<b>${esc(i.nm)}</b>` +
        `<p class="mm">Saved in ${esc(c.file)}, so the script shows it too.</p>` +
        `<label class="cv-chf"><span>Who they are</span><textarea rows="4" data-f="desc" ` +
        `placeholder="Age, look, what they want, how they speak…"></textarea></label>` +
        `<label class="cv-chf"><span>Notes</span><textarea rows="3" data-f="notes" ` +
        `placeholder="Anything to remember"></textarea></label>` +
        `<div class="row"><button data-r="pic">` +
        `${i.rec.img ? 'Change the picture' : 'Add a picture'}</button>` +
        (i.rec.img ? `<button data-r="nopic">Remove the picture</button>` : '') +
        `<span style="flex:1"></span><button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok">Save</button></div>`;
      const d = box.querySelector('[data-f=desc]'),
        n = box.querySelector('[data-f=notes]');
      d.value = i.rec.desc || '';
      n.value = i.rec.notes || '';
      d.focus();
      box.querySelector('[data-r=ok]').onclick = () => done({ desc: d.value, notes: n.value });
      box.querySelector('[data-r=x]').onclick = () => done(null);
      box.querySelector('[data-r=pic]').onclick = () =>
        done({ pic: 1, desc: d.value, notes: n.value });
      const np = box.querySelector('[data-r=nopic]');
      if (np) np.onclick = () => done({ img: null, desc: d.value, notes: n.value });
    });
    if (!v) return;
    const patch = { desc: v.desc, notes: v.notes };
    if (v.pic) {
      const n = await lkPickPic(i.L);
      if (n) patch.img = n;
    } else if ('img' in v) patch.img = null;
    if (!lkRecSet(i.L, c.file, 'characters', c.rid, patch))
      toast('The script could not be changed');
  }
  // One line of a pasted list (or of a note made into a list) → { t, d }. Bullets, numbers and
  // [ ] / [x] boxes in front are dropped; [x] means done.
  const todoLine = (line) => {
    const m = /^\s*(?:[-*•+]|\d+[.)])?\s*(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
    const t = m[2].replace(/\s+/g, ' ').trim();
    return /x/i.test(m[1] || '') ? { t, d: 1 } : { t };
  };
  function inner(c, k) {
    if (k === 'note' || k === 'card' || k === 'plain')
      return (
        `<div class="cv-tx" style="${c.fs ? 'font-size:' + +c.fs + 'px' : ''}">` +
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
      const u = urlOk(c.url) || '';
      return (
        `<div class="cv-lk"><i>${wsIc('link', 18)}</i><span class="cv-lh"><b>` +
        `${esc(c.text || hostOf(u) || 'Link')}</b><small>${esc(hostOf(u))}` +
        `${esc(pathOf(u))}</small></span><a class="cv-lo" href="${esc(u)}` +
        `" target="_blank" rel="noopener noreferrer" draggable="false" aria-label="Open the link" title="Open the link">` +
        `${wsIc('open', 15)}</a></div>`
      );
    }
    if (k === 'doc' && wsIsProjRef(c.file)) {
      const pp = wsProjParts(c.file),
        pl = wsProjects(),
        gone = !!pl && !pl.some((x) => x.code === pp.code);
      return (
        `<div class="cv-dh">${wsIc('docs', 16)}<b>${esc(pp.title)}</b></div>` +
        (gone
          ? `<div class="cv-dm miss">This project no longer exists</div>`
          : `<div class="cv-dm">Project</div><div class="cv-df">` +
            `<button type="button" class="cv-open" data-a="open">Open project ` +
            `${wsIc('arrow', 13)}</button></div>`)
      );
    }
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
    if (k === 'todo') return todoHtml(c);
    if (k === 'char') return charHtml(c);
    if (k === 'board') {
      const ks = kids(c.id),
        n = ks.length;
      return (
        `<div class="cv-bt" title="${n ? n + (n === 1 ? ' card' : ' cards') : 'Empty board'}">` +
        (n
          ? ks
              .slice(0, 9)
              .map((x) => {
                const kk = kindOf(x);
                return (
                  `<i class="cv-bc k-${kk}"` +
                  (x.color && hueOf(x.color) != null ? ` style="--bh:${hueOf(x.color)}"` : '') +
                  `></i>`
                );
              })
              .join('')
          : wsIc('board', 30)) +
        `</div><div class="cv-bl">${esc(c.label || 'Board')}</div>`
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
  function cardCss(c, k) {
    const w =
        c.width ||
        (k === 'group'
          ? c.col
            ? 288
            : 480
          : k === 'img'
            ? 280
            : k === 'link'
              ? 280
              : k === 'doc'
                ? 280
                : k === 'item'
                  ? 280
                  : k === 'todo' || k === 'char'
                    ? 260
                    : k === 'board'
                      ? BW
                      : 220),
      h = c.height || (k === 'group' ? 320 : k === 'img' ? 200 : 60);
    if (k === 'board')
      return (
        `left:${c.x || 0}px;top:${c.y || 0}px;width:${BW}px;height:${BH}` +
        `px;z-index:${(c.z | 0) % 2000000000};${toneOf(c.color)}`
      );
    return (
      `left:${c.x || 0}px;top:${c.y || 0}px;width:${w}px;` +
      (k === 'img' || k === 'group' ? 'height' : 'min-height') +
      `:${h}px;z-index:${(c.z | 0) % 2000000000};${toneOf(c.color)}`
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
      ' ws-tone' +
      (sel.has(c.id) ? ' sel' : '') +
      (editId === c.id ? ' editing' : '');
    el.style.cssText = cardCss(c, k);
    el.innerHTML = inner(c, k);
    if (k === 'img') loadImg(el, c);
    if (k === 'char') loadCharPic(el, c);
  }
  /* ---- what is on the board ---- */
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
      const k = kindOf(c);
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
        const cs = cardCss(c, k);
        el.style.left = (c.x || 0) + 'px';
        el.style.top = (c.y || 0) + 'px';
        el._k = k;
        continue;
      }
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
  function anchorOf(r, side) {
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
  const NRM = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
  function sidesFor(a, b, fs, ts) {
    const [af, at] = autoSides(a, b),
      dx = b.x + b.w / 2 - (a.x + a.w / 2),
      dy = b.y + b.h / 2 - (a.y + a.h / 2);
    const f = fs && NRM[fs] && NRM[fs][0] * dx + NRM[fs][1] * dy > 0 ? fs : af,
      t = ts && NRM[ts] && -NRM[ts][0] * dx - NRM[ts][1] * dy > 0 ? ts : at;
    return [f, t];
  }
  function autoSides(a, b) {
    const dx = b.x + b.w / 2 - (a.x + a.w / 2),
      dy = b.y + b.h / 2 - (a.y + a.h / 2);
    if (Math.abs(dx) / ((a.w + b.w) / 2) > Math.abs(dy) / ((a.h + b.h) / 2))
      return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
    return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
  }
  function curve(A, B) {
    const d = Math.hypot(B.x - A.x, B.y - A.y),
      o = clamp(d * 0.4, 36, 170);
    const c1 = { x: A.x + A.nx * o, y: A.y + A.ny * o },
      c2 = { x: B.x + B.nx * o, y: B.y + B.ny * o };
    return {
      c1,
      c2,
      d: `M${A.x} ${A.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${B.x} ${B.y}`,
      mid: { x: (A.x + 3 * c1.x + 3 * c2.x + B.x) / 8, y: (A.y + 3 * c1.y + 3 * c2.y + B.y) / 8 },
    };
  }
  const headEl = (P) =>
    `<path class="cv-ar" d="M0 0L-12 -5.5L-12 5.5z" style="transform:translate(${P.x}px,${P.y}px) rotate(` +
    Math.round((Math.atan2(-P.ny, -P.nx) * 1800) / Math.PI) / 10 +
    `deg) scale(var(--ak))"/>`;
  function edges() {
    if (!eSvg) return;
    let h = '',
      lab = '';
    for (const e of WSD.edges()) {
      if (!inCur(e.fromNode) || !inCur(e.toNode)) continue;
      const a = rectOf(e.fromNode),
        b = rectOf(e.toNode);
      if (!a || !b) continue;
      const [fs, ts] = sidesFor(a, b, e.fromSide, e.toSide),
        A = anchorOf(a, fs),
        B = anchorOf(b, ts),
        cv = curve(A, B);
      const col = hueOf(e.color),
        stroke = col == null ? '' : `style="--ec:hsl(${col < 0 ? 210 : col} 55% 46%)"`,
        on = selE === e.id;
      h +=
        `<g class="cv-e${on ? ' sel' : ''}${col != null ? ' col' : ''}" data-id="${esc(e.id)}" ` +
        `${stroke}><path class="cv-eh" d="${cv.d}"/><path class="cv-ep" d="${cv.d}"/>` +
        `${e.toEnd !== 'none' ? headEl(B) : ''}` +
        `${e.fromEnd === 'arrow' ? headEl(A) : ''}</g>`;
      if (e.label || on)
        lab +=
          `<div class="cv-el${on ? ' sel' : ''}${e.label ? '' : ' empty'}" data-id="${esc(e.id)}" style="left:${cv.mid.x}` +
          `px;top:${cv.mid.y}px">${e.label ? esc(e.label) : 'Add a label'}</div>`;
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
            const [f, t] = sidesFor(a, tr, connect.side, connect.ts);
            A = anchorOf(a, f);
            const an = anchorOf(tr, t);
            P = { x: an.x, y: an.y };
            tn = an;
          }
        }
        if (!A) A = anchorOf(a, connect.side || 'right');
        tn = tn || { nx: -A.nx, ny: -A.ny };
        eSvg.insertAdjacentHTML(
          'beforeend',
          `<path class="cv-tmp" d="${curve(A, { x: P.x, y: P.y, nx: tn.nx, ny: tn.ny }).d}"/>`,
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
    ui.style.cssText = `left:${bb.x}px;top:${bb.y}px;width:${bb.w}px;height:${bb.h}px`;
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
  const SW = ['1', '2', '3', '4', '5', '6'];
  const swatch = (cur, a) =>
    `<span class="cv-sw">` +
    SW.map(
      (k) =>
        `<button type="button" class="ws-swb ws-tone${cur === k ? ' on' : ''}" style="${wsTone(HUES[k])}" data-a="${a}` +
        `" data-v="${k}" aria-label="Colour ${k}"></button>`,
    ).join('') +
    `<button type="button" class="ws-swb none${!cur ? ' on' : ''}" data-a="${a}` +
    `" data-v="" aria-label="No colour" title="No colour"></button></span>`;
  function ctxHtml() {
    if (!WS.canEdit()) return '';
    if (selE) {
      const e = WSD.edge(selE);
      if (!e) return '';
      return (
        swatch(e.color, 'ecolor') +
        `<i class="cv-sep"></i><button type="button" class="cv-b` +
        (e.toEnd === 'none' && e.fromEnd !== 'arrow' ? ' on' : '') +
        `" data-a="earrow" data-v="none" title="Line">${wsIc('minus', 16)}` +
        `</button><button type="button" class="cv-b` +
        (e.toEnd !== 'none' && e.fromEnd !== 'arrow' ? ' on' : '') +
        `" data-a="earrow" data-v="to" title="Arrow">${wsIc('arrow', 16)}` +
        `</button><button type="button" class="cv-b` +
        (e.fromEnd === 'arrow' && e.toEnd !== 'none' ? ' on' : '') +
        `" data-a="earrow" data-v="both" title="Arrow at both ends">` +
        `${wsIc('dep', 16)}</button><i class="cv-sep"></i>` +
        `<button type="button" class="cv-b" data-a="elabel" title="Label">` +
        `${wsIc('text', 16)}</button>` +
        `<button type="button" class="cv-b dg" data-a="edel" title="Delete">` +
        `${wsIc('trash', 16)}</button>`
      );
    }
    const ids = [...sel].filter((id) => WSD.card(id));
    if (!ids.length || editId) return '';
    const cs = ids.map((id) => WSD.card(id)),
      one = cs.length === 1 ? cs[0] : null,
      k = one ? kindOf(one) : '',
      allCol = cs.every((c) => c.type !== 'item' && c.type !== 'link' && c.type !== 'file');
    let h = '';
    if (one && (k === 'note' || k === 'card' || k === 'plain'))
      h +=
        `<span class="ws-seg sm">` +
        `<button type="button" data-a="style" data-v="sticky" class="${k === 'note' ? 'on' : ''}">Note</button>` +
        `<button type="button" data-a="style" data-v="card" class="${k === 'card' ? 'on' : ''}">Card</button>` +
        `<button type="button" data-a="style" data-v="plain" class="${k === 'plain' ? 'on' : ''}">Text</button>` +
        `</span>` +
        `<button type="button" class="cv-b" data-a="fs" title="Text size">Aa</button>` +
        `<i class="cv-sep"></i>`;
    if (allCol) h += swatch(one ? one.color : '', 'color') + '<i class="cv-sep"></i>';
    if (one && k === 'link')
      h +=
        `<button type="button" class="cv-b" data-a="editlink" title="Edit link">` +
        `${wsIc('edit', 16)}</button>` +
        `<button type="button" class="cv-b" data-a="openlink" title="Open the link">` +
        `${wsIc('open', 16)}</button><i class="cv-sep"></i>`;
    if (one && (k === 'doc' || k === 'img'))
      h +=
        `<button type="button" class="cv-b" data-a="open" title="Open">` +
        `${wsIc('open', 16)}</button><i class="cv-sep"></i>`;
    if (one && k === 'item')
      h +=
        `<button type="button" class="cv-b" data-a="openitem" title="Open the task">` +
        `${wsIc('open', 16)}</button><i class="cv-sep"></i>`;
    if (one && k === 'board')
      h +=
        `<button type="button" class="cv-b" data-a="open" title="Open the board">` +
        `${wsIc('open', 16)}</button>` +
        `<button type="button" class="cv-b" data-a="editlabel" title="Rename">` +
        `${wsIc('edit', 16)}</button><i class="cv-sep"></i>`;
    if (one && k === 'group')
      h +=
        `<button type="button" class="cv-b" data-a="editlabel" title="Rename">` +
        `${wsIc('edit', 16)}</button>` +
        (one.col
          ? `<button type="button" class="cv-b" data-a="coltasks" title="Add tasks to the column">` +
            `${wsIc('task', 16)}</button>`
          : '') +
        `<i class="cv-sep"></i>`;
    if (one && (k === 'note' || k === 'card' || k === 'plain'))
      h +=
        `<button type="button" class="cv-b" data-a="edit" title="Edit text (Enter)">` +
        `${wsIc('edit', 16)}</button>` +
        `<button type="button" class="cv-b" data-a="totodo" ` +
        `title="Make it a to-do list: one item per line">${wsIc('todo', 16)}</button>`;
    if (one && k === 'char')
      h +=
        `<button type="button" class="cv-b" data-a="edit" title="Edit the details (Enter)">` +
        `${wsIc('edit', 16)}</button>` +
        `<button type="button" class="cv-b" data-a="open" title="Open the script">` +
        `${wsIc('open', 16)}</button>`;
    if (one && k === 'todo')
      h +=
        `<button type="button" class="cv-b" data-a="edit" title="Edit the list (Enter)">` +
        `${wsIc('edit', 16)}</button>`;
    if (one)
      h +=
        `<button type="button" class="cv-b" data-a="connect" title="Connect to another card">` +
        `${wsIc('dep', 16)}</button>`;
    if (ids.length > 1)
      h +=
        `<button type="button" class="cv-b" data-a="group" title="Put these in a group (${wsKbd('Ctrl')}+G)">` +
        `${wsIc('group', 16)}</button>`;
    h +=
      `<button type="button" class="cv-b" data-a="dup" title="Duplicate (${wsKbd('Ctrl')}+D)">` +
      `${wsIc('copy', 16)}</button>` +
      `<button type="button" class="cv-b" data-a="front" title="Bring to front">` +
      `${wsIc('front', 16)}</button>` +
      `<button type="button" class="cv-b" data-a="back" title="Send to back">` +
      `${wsIc('back', 16)}</button>` +
      `<button type="button" class="cv-b dg" data-a="del" title="Delete">` +
      `${wsIc('trash', 16)}</button>`;
    return h;
  }
  let ctxSig = '';
  function placeCtx() {
    if (!ctxEl) return;
    const html = ctxHtml();
    if (!html || (drag && drag.go && drag.kind !== 'pan')) {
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
    ctxEl.style.left = clamp(s.x - w / 2, 8, Math.max(8, sz.w - w - 8)) + 'px';
    ctxEl.style.top = Math.max(8, top) + 'px';
  }
  /* ---- editing ---- */
  function openCard(c) {
    const k = kindOf(c);
    if (k === 'board') {
      setBoard(c.id);
      return;
    }
    if (k === 'char') {
      openWant = c.file;
      openProject(c.proj).catch((x) => toast(x.message || 'The script could not be opened'));
      return;
    }
    if (k === 'doc' || k === 'img') {
      if (c.file) WS.openFile(c.file);
    } else if (k === 'item') WS.openItem(c.ref);
    else if (k === 'link') {
      const u = urlOk(c.url);
      if (u) window.open(u, '_blank', 'noopener,noreferrer');
    }
  }
  async function editLink(id) {
    const c = WSD.card(id);
    if (!c) return;
    const u = await askText('Link', { value: c.url || '', placeholder: 'https://…', ok: 'Next' });
    if (!u) return;
    const url = urlOk(u);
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
    const k = kindOf(c);
    if (k === 'todo') return editTodo(id, isNew, at);
    if (k === 'char') return editChar(id);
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
    ta.className = 'cv-ta';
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
  // Edits a to-do list in place: Enter starts the next item (Enter on an empty last item finishes),
  // Backspace at the start of an item joins it to the one above, Delete at the end joins the next
  // one, the arrow keys move between items, and a pasted list becomes one item per line. Escape,
  // Ctrl+Enter or clicking elsewhere finishes. `at`: the number of the item to put the cursor in.
  function editTodo(id, isNew, at) {
    const c = WSD.card(id),
      el = els.get(id);
    commitEdit();
    editId = id;
    editNew = !!isNew;
    el.classList.add('editing');
    const ed = document.createElement('div');
    ed.className = 'cv-tde';
    ed.innerHTML =
      `<input class="cv-tdti" type="text" placeholder="To-do" maxlength="80" ` +
      `aria-label="Title of the list"><div class="cv-tdl"></div>` +
      `<div class="cv-tdhelp">Enter: next item · Esc: done</div>`;
    const ti = ed.querySelector('.cv-tdti'),
      list = ed.querySelector('.cv-tdl');
    ti.value = c.label || '';
    el.innerHTML = '';
    el.appendChild(ed);
    const rows = () => [...list.children],
      taOf = (r) => r.querySelector('textarea');
    const grow = (ta) => {
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
      later();
    };
    const setDone = (r, d) => {
      r.classList.toggle('done', !!d);
      const b = r.firstChild;
      b.setAttribute('aria-checked', d ? 'true' : 'false');
      b.innerHTML = d ? wsIc('check', 12) : '';
    };
    const addRow = (after, t = '', d = false) => {
      const r = document.createElement('div');
      r.className = 'cv-tdr';
      r.innerHTML =
        `<button type="button" class="cv-tdc" data-a="tdeck" role="checkbox" aria-label="Done">` +
        `</button><textarea class="cv-tdta" rows="1" aria-label="Item"></textarea>`;
      taOf(r).value = t;
      setDone(r, d);
      if (after) after.after(r);
      else list.appendChild(r);
      grow(taOf(r));
      return r;
    };
    const focusAt = (r, pos) => {
      const ta = taOf(r),
        p = pos == null ? ta.value.length : pos;
      ta.focus();
      ta.setSelectionRange(p, p);
    };
    for (const x of todoList(c)) addRow(null, x.t, x.d);
    if (!list.children.length) addRow(null);
    ed._read = () => ({
      label: ti.value.replace(/\s+/g, ' ').trim().slice(0, 80),
      todos: rows()
        .map((r) => ({
          t: taOf(r).value.replace(/\s+/g, ' ').trim(),
          d: r.classList.contains('done'),
        }))
        .filter((x) => x.t)
        .map((x) => (x.d ? { t: x.t, d: 1 } : { t: x.t })),
    });
    // saved while typing too, so others see it, like a note
    let st = 0;
    const soon = () => {
      clearTimeout(st);
      st = setTimeout(() => {
        if (editId !== id || !ed.isConnected) return;
        const v = ed._read();
        if (v.todos.length || v.label) WSD.setCard(id, { label: v.label || null, todos: v.todos });
      }, 900);
    };
    ed._stop = () => clearTimeout(st);
    const finish = (e) => {
      e.preventDefault();
      e.stopPropagation();
      commitEdit();
    };
    ed.addEventListener('input', (e) => {
      if (e.target.matches('textarea')) grow(e.target);
      soon();
    });
    ed.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a="tdeck"]');
      if (!b) return;
      const r = b.closest('.cv-tdr');
      setDone(r, !r.classList.contains('done'));
      soon();
      focusAt(r);
    });
    // clicks inside the list are for the list, not for moving the card
    ed.addEventListener('pointerdown', (e) => e.stopPropagation());
    ti.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) finish(e);
      else if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        focusAt(rows()[0], 0);
      }
    });
    list.addEventListener('keydown', (e) => {
      const ta = e.target.closest('textarea');
      if (!ta) return;
      const r = ta.parentNode,
        v = ta.value,
        a = ta.selectionStart,
        b = ta.selectionEnd,
        prev = r.previousElementSibling,
        next = r.nextElementSibling;
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) finish(e);
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (!v.trim() && !next && prev) {
          r.remove();
          finish(e);
          return;
        }
        const nr = addRow(r, v.slice(b).trimStart());
        ta.value = v.slice(0, a).trimEnd();
        grow(ta);
        focusAt(nr, 0);
        soon();
      } else if (e.key === 'Backspace' && a === 0 && b === 0 && prev) {
        e.preventDefault();
        const pt = taOf(prev),
          pos = pt.value.length;
        pt.value += v;
        r.remove();
        grow(pt);
        focusAt(prev, pos);
        soon();
      } else if (e.key === 'Delete' && a === v.length && b === a && next) {
        e.preventDefault();
        ta.value += taOf(next).value;
        next.remove();
        grow(ta);
        focusAt(r, a);
        soon();
      } else if (e.key === 'ArrowUp' && a === 0 && b === 0) {
        e.preventDefault();
        if (prev) focusAt(prev);
        else ti.focus();
      } else if (e.key === 'ArrowDown' && a === v.length && b === a && next) {
        e.preventDefault();
        focusAt(next, 0);
      }
    });
    list.addEventListener('paste', (e) => {
      const ta = e.target.closest('textarea'),
        txt = e.clipboardData && e.clipboardData.getData('text/plain');
      if (!ta || !txt || !/\n/.test(txt.trim())) return;
      e.preventDefault();
      const items = txt
        .split(/\r?\n/)
        .map(todoLine)
        .filter((x) => x.t);
      if (!items.length) return;
      const v = ta.value,
        before = v.slice(0, ta.selectionStart),
        rest = v.slice(ta.selectionEnd);
      let r = ta.parentNode;
      // at the end of an item that has text, the list goes in after it; else its first line goes
      // where the cursor is
      if (before.trim() && !rest.trim()) {
        ta.value = before;
        for (const x of items) r = addRow(r, x.t, x.d);
      } else {
        ta.value = before + items[0].t;
        if (items[0].d) setDone(r, true);
        grow(ta);
        for (const x of items.slice(1)) r = addRow(r, x.t, x.d);
      }
      taOf(r).value += rest;
      focusAt(r, taOf(r).value.length - rest.length);
      soon();
    });
    ed.addEventListener('focusout', () =>
      setTimeout(() => {
        if (editId === id && ed.isConnected && !ed.contains(document.activeElement)) commitEdit();
      }, 80),
    );
    if (!isNew) WSD.stopUndo();
    WSD.hold(120000);
    paintSel();
    const rs = rows();
    focusAt(rs[at != null && rs[at] ? at : rs.length - 1]);
  }
  // Makes the selected note a to-do list: one item per line.
  function noteToTodo(id) {
    const c = WSD.card(id);
    if (!c || c.type !== 'text') return;
    const todos = String(c.text || '')
      .split(/\r?\n/)
      .map(todoLine)
      .filter((x) => x.t);
    WSD.setCard(id, {
      type: 'todo',
      todos,
      style: null,
      text: null,
      fs: null,
      width: Math.max(c.width || 0, 240),
    });
    const el = els.get(id);
    if (el) el._sig = '';
    sync();
  }
  function commitEdit() {
    if (!editId) return;
    const id = editId,
      isNew = editNew;
    editId = null;
    editNew = false;
    const c = WSD.card(id),
      el = els.get(id),
      ta = el && el.querySelector('.cv-ta'),
      ed = el && el.querySelector('.cv-tde');
    if (ed) {
      ed._stop();
      const v = ed._read();
      if (c && isNew && !v.todos.length && !v.label) WSD.delCards([id]);
      else if (c) {
        const p = {};
        if (v.label !== (c.label || '')) p.label = v.label || null;
        if (JSON.stringify(v.todos) !== JSON.stringify(todoList(c))) p.todos = v.todos;
        if (Object.keys(p).length) WSD.setCard(id, p);
      }
      WSD.hold(500);
      el._sig = '';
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
        if (h > (c.height || 0) + 1 && kindOf(c) !== 'img') p.height = h;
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
      p = pos ? { x: snap(pos.x - w / 2), y: snap(pos.y - 24) } : spot(w, plain ? 48 : 140);
    return add(
      Object.assign(
        {
          type: 'text',
          style: plain ? 'plain' : 'sticky',
          text: '',
          x: p.x,
          y: p.y,
          width: w,
          height: plain ? 40 : 140,
        },
        plain ? {} : { color: '3' },
      ),
      { edit: true },
    );
  }
  function newTodo(pos) {
    const p = pos ? { x: snap(pos.x - 130), y: snap(pos.y - 24) } : spot(260, 120);
    return add({ type: 'todo', todos: [], x: p.x, y: p.y, width: 260, height: 60 }, { edit: true });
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
      const k = kindOf(m.c),
        isB = k === 'board',
        cw = isB ? BW : w - 2 * COLP,
        cx = x + COLP, // boards sit at the left edge like the other cards
        p = {};
      if (!near(m.c.x, cx, 2)) p.x = cx;
      if (!near(m.c.y, yy, 2)) p.y = yy;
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
          ? BH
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
    const url = urlOk(u);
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
  function pickDoc(anchor, pos) {
    if (WS.isWs()) return pickProj(anchor, pos);
    const names = [...(files ? files.keys() : [])].sort(),
      imgs = [...(assets ? assets.keys() : [])].sort();
    wsMenu(
      anchor || host.querySelector('[data-a="t-doc"]') || vp,
      [
        { hdr: 1, t: 'Documents' },
        ...names.map((n) => ({ v: n, t: n, ic: 'docs' })),
        ...(imgs.length
          ? [{ hdr: 1, t: 'Pictures and files' }, ...imgs.map((n) => ({ v: n, t: n, ic: 'image' }))]
          : []),
        { sep: 1 },
        { v: '__new', t: 'New document…', ic: 'plus' },
      ],
      { w: 260, search: names.length + imgs.length > 8 },
    ).then(async (v) => {
      if (!v) return;
      if (v === '__new') {
        const n = await wsNewDoc();
        if (n) newDocCard(n, pos);
        return;
      }
      newDocCard(v, pos);
    });
  }
  function pickItem(anchor, pos) {
    const its = WSD.items().sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    wsMenu(
      anchor || host.querySelector('[data-a="t-task"]') || vp,
      [
        { v: '__task', t: 'New task…', ic: 'plus' },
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
      if (v === '__task' || v === '__ms' || v === '__ev') {
        const id = await wsItemDialog(null, {
          k: v === '__task' ? 'task' : v === '__ms' ? 'ms' : 'ev',
        });
        if (id && typeof id === 'string') newItemCard(id, pos);
        return;
      }
      newItemCard(v, pos);
    });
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
      H = 90,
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
    WSD.delCards(all);
    sel = new Set();
    sync();
  }
  function cloneSet(ids0, dx, dy) {
    const ids = [...descend(ids0)],
      set = new Set(ids);
    return insertClones(
      ids.map((id) => ({ ...WSD.card(id) })),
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
    const h = t.length
      ? `<button type="button" class="cv-bc" data-bc="">Canvas</button>` +
        t
          .map((c, i) =>
            i === t.length - 1
              ? `<span class="cv-bs">/</span><b class="cv-bc cur" title="Board">${esc(c.label || 'Board')}</b>`
              : `<span class="cv-bs">/</span>` +
                `<button type="button" class="cv-bc" data-bc="${esc(c.id)}">` +
                `${esc(c.label || 'Board')}</button>`,
          )
          .join('')
      : 'Canvas';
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
        if (c) WSD.setCard(id, { bd: target || null, x: (c.x || 0) + dx, y: (c.y || 0) + dy });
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
      const r = rectOf(c.id);
      if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) b = c.id;
    }
    if (b) return { b };
    const under = document.elementFromPoint(e.clientX, e.clientY),
      bc = under && under.closest && under.closest('[data-bc]');
    if (bc && bc.dataset.bc !== cur) return { c: bc.dataset.bc };
    return null;
  }
  /* ---- pointer: pan, zoom, select, move, resize, connect ---- */
  let pinch = null,
    suppress = 0;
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
    const k = kindOf(c);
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
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (e.pointerType === 'mouse' && e.button > 2) return;
    const t = e.target;
    if (editId && !t.closest('.cv-ta')) commitEdit();
    if (t.closest('.cv-ctx,.cv-tools,.cv-zoom,.cv-mini,.cv-empty button')) return;
    if (e.button === 1 || (e.button === 0 && (space || tool === 'hand'))) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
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
      else if (!sel.has(id) || selE) selectCard(id, false);
      if (t.closest('a,button') && !t.closest('.cv-open')) return;
      startMove(e, card);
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
  function autoPan(e) {
    const d = drag;
    if (
      !d ||
      !d.go ||
      !(d.kind === 'move' || d.kind === 'marquee' || d.kind === 'connect' || d.kind === 'resize')
    )
      return;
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
          synthetic: true,
        });
        d.raf = requestAnimationFrame(step);
      }
    };
    d.raf = requestAnimationFrame(step);
  }
  function pmove(e) {
    if (e.pointerId >= 0 && pointers.has(e.pointerId))
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mouse = { x: e.clientX, y: e.clientY };
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()],
        d2 = Math.hypot(a.x - b.x, a.y - b.y),
        cx = (a.x + b.x) / 2,
        cy = (a.y + b.y) / 2;
      zoomAt(cx, cy, d2 / Math.max(pinch.d, 1));
      V.x += cx - pinch.cx;
      V.y += cy - pinch.cy;
      pinch = { d: d2, cx, cy };
      applyV();
      return;
    }
    const d = drag;
    if (!d) return;
    const dx = e.clientX - d.sx,
      dy = e.clientY - d.sy;
    d.alt = e.altKey;
    if (!d.go) {
      if (Math.hypot(dx, dy) < 4) return;
      d.go = true;
      if (e.pointerId >= 0)
        try {
          vp.setPointerCapture(e.pointerId);
        } catch {}
      if (d.kind !== 'pan' && d.kind !== 'marquee') {
        vp.classList.add('dragging');
        placeCtx();
      }
    }
    if (e.preventDefault) e.preventDefault();
    if (d.kind === 'pan') {
      V.x = d.vx + dx;
      V.y = d.vy + dy;
      applyV();
      return;
    }
    if (d.kind === 'move') {
      let ax = dx / V.z,
        ay = dy / V.z;
      if (!e.altKey) {
        const o = d.orig.get(d.primary);
        if (o) {
          ax = snap(o.x + ax) - o.x;
          ay = snap(o.y + ay) - o.y;
        }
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
      const dt = dropTarget(e, d.ids),
        key = dt ? (dt.b ? 'b:' + dt.b : 'c:' + dt.c) : '';
      if (d.dk !== key) {
        vp.querySelectorAll('.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
        if (host)
          host.querySelectorAll('.cv-bc.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
        if (dt && dt.b && els.get(dt.b)) els.get(dt.b).classList.add('cv-drop');
        if (dt && dt.c != null) {
          const bc = host.querySelector('.cv-bc[data-bc="' + dt.c + '"]');
          if (bc) bc.classList.add('cv-drop');
        }
        d.dk = key;
      }
      {
        const pw = toWorld(e.clientX, e.clientY);
        // the innermost column under the pointer lights up
        let cid = '',
          cw = Infinity;
        for (const g of CARDS())
          if (g.type === 'group' && g.col && !d.ids.includes(g.id)) {
            const r = rectOf(g.id);
            if (
              r &&
              r.w < cw &&
              pw.x >= r.x &&
              pw.x <= r.x + r.w &&
              pw.y >= r.y &&
              pw.y <= r.y + r.h + 40
            ) {
              cid = g.id;
              cw = r.w;
            }
          }
        if (d.ck !== cid) {
          if (d.ck && els.get(d.ck)) els.get(d.ck).classList.remove('cv-coldrop');
          if (cid && els.get(cid)) els.get(cid).classList.add('cv-coldrop');
          d.ck = cid;
        }
      }
      d.dt = dt;
      later();
      autoPan(e);
      return;
    }
    if (d.kind === 'resize') {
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
        el.style[d.k === 'img' || d.k === 'group' ? 'height' : 'minHeight'] = B - T + 'px';
      }
      d.res = { x: L, y: T, width: R - L, height: B - T };
      later();
      autoPan(e);
      return;
    }
    if (d.kind === 'marquee') {
      const r = d.r,
        x0 = Math.min(d.sx, e.clientX) - r.left,
        y0 = Math.min(d.sy, e.clientY) - r.top,
        x1 = Math.max(d.sx, e.clientX) - r.left,
        y1 = Math.max(d.sy, e.clientY) - r.top;
      d.box.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
      const a = toWorld(Math.min(d.sx, e.clientX), Math.min(d.sy, e.clientY)),
        b = toWorld(Math.max(d.sx, e.clientX), Math.max(d.sy, e.clientY)),
        hit = new Set(d.base);
      for (const c of CARDS()) {
        const q = rectOf(c.id);
        if (!q) continue;
        const inter = q.x < b.x && q.x + q.w > a.x && q.y < b.y && q.y + q.h > a.y,
          full = q.x >= a.x && q.y >= a.y && q.x + q.w <= b.x && q.y + q.h <= b.y;
        if (c.type === 'group' ? full : inter) hit.add(c.id);
      }
      sel = hit;
      paintSel();
      autoPan(e);
      return;
    }
    if (d.kind === 'connect') {
      const p = toWorld(e.clientX, e.clientY),
        hit = document.elementFromPoint(e.clientX, e.clientY),
        tc = hit && hit.closest && hit.closest('.cv-card');
      vp.querySelectorAll('.cv-card.ctarget').forEach((x) => x.classList.remove('ctarget'));
      connect.cur = p;
      connect.target = null;
      connect.tn = null;
      if (tc && tc.dataset.id !== d.from) {
        connect.target = tc.dataset.id;
        tc.classList.add('ctarget');
        const r = rectOf(connect.target),
          nx = (p.x - (r.x + r.w / 2)) / r.w,
          ny = (p.y - (r.y + r.h / 2)) / r.h;
        connect.ts =
          Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : ny > 0 ? 'bottom' : 'top';
        const an = anchorOf(r, connect.ts);
        connect.cur = { x: an.x, y: an.y };
        connect.tn = an;
      }
      later();
      autoPan(e);
      return;
    }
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
        sd = sides && a && b ? sidesFor(a, b, sides.fromSide, sides.toSide) : null;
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
  function pup(e) {
    pointers.delete(e.pointerId);
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      return;
    }
    const d = drag;
    drag = null;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    vp.classList.remove('dragging', 'panning');
    if (d.go) suppress = performance.now() + 260;
    vp.querySelectorAll('.cv-card.ctarget').forEach((x) => x.classList.remove('ctarget'));
    vp.querySelectorAll('.cv-coldrop').forEach((x) => x.classList.remove('cv-coldrop'));
    if (d.kind === 'marquee') {
      d.box.remove();
      if (!d.go && !d.base.size) {
      }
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
      return;
    }
    if (d.kind === 'move' && d.dt) {
      host.querySelectorAll('.cv-drop').forEach((x) => x.classList.remove('cv-drop'));
      const tg = d.dt.b || d.dt.c || '',
        idsM = d.ids.filter((id) => WSD.card(id));
      for (const [id, o] of d.orig)
        if (els.get(id)) {
          els.get(id).style.left = o.x + 'px';
          els.get(id).style.top = o.y + 'px';
        }
      pre = null;
      moveTo(idsM, tg);
      placeCtx();
      return;
    }
    if (d.kind === 'move') {
      if (d.dx || d.dy)
        WSD.batch(() => {
          for (const [id, o] of d.orig) WSD.setCard(id, { x: o.x + d.dx, y: o.y + d.dy });
        });
      pre = null;
      if (d.ck && (d.dx || d.dy)) colAdopt(d.ck, d.ids, toWorld(e.clientX, e.clientY));
      sync();
    } else if (d.kind === 'resize') {
      if (d.res) WSD.setCard(d.id, d.res);
      pre = null;
      const el = els.get(d.id);
      if (el) el._sig = '';
      sync();
    } else if (d.kind === 'connect') {
      const c = connect;
      if (c && c.target) finishConnect(c.target, { fromSide: c.side, toSide: c.ts });
      else if (c && c.cur && d.go) {
        const from = c.from,
          side = c.side,
          p = c.cur;
        connect = null;
        const nid = add(
          {
            type: 'text',
            style: 'sticky',
            color: '3',
            text: '',
            x: snap(p.x - 110),
            y: snap(p.y - 30),
            width: 220,
            height: 140,
          },
          { edit: true },
        );
        if (nid)
          WSD.addEdge({
            fromNode: from,
            toNode: nid,
            fromSide: side,
            toSide: { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }[side],
          });
      } else connect = null;
      sync();
    }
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
      if (t.closest('a,button,.cv-ta,.cv-tde')) return;
      const id = card.dataset.id,
        c = WSD.card(id);
      sel = new Set([id]);
      selE = null;
      paintSel();
      if (c && (kindOf(c) === 'link' || kindOf(c) === 'board')) {
        openCard(c);
        return;
      }
      const li = t.closest('.cv-tdl li');
      startEdit(id, false, li ? [...li.parentNode.children].indexOf(li) : null);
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
  function wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.01)));
      return;
    }
    const k = e.deltaMode === 1 ? 16 : 1;
    V.x -= e.deltaX * k;
    V.y -= e.deltaY * k;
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
    if (a === 'color') recolor(v);
    else if (a === 'ecolor') {
      WSD.setEdge(selE, { color: v || null });
      sync();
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
    else if (a === 'dup') dupSel();
    else if (a === 'front') order(true);
    else if (a === 'back') order(false);
    else if (a === 'group') groupSel();
    else if (a === 'edit') startEdit(one);
    else if (a === 'totodo') noteToTodo(one);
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
    } else if (a === 'fs' && one) {
      const c = WSD.card(one),
        cur = +c.fs || 0,
        n = cur < 16 ? 18 : cur < 20 ? 24 : cur < 28 ? 32 : 0;
      WSD.setCard(one, { fs: n || null });
      sync();
    } else if (a === 'connect' && one) {
      connect = { from: one, side: null, armed: true };
      toast('Click the card you want to connect to');
      vp.classList.add('connecting');
    }
  }
  function cardClick(e) {
    const card = e.target.closest('.cv-card');
    if (!card || performance.now() < suppress) return;
    WSD.stopUndo();
    const tk = e.target.closest('[data-a="tdck"]');
    if (tk && WS.canEdit()) {
      const c = WSD.card(card.dataset.id),
        L = c ? todoList(c).map((x) => ({ ...x })) : [],
        x = L[+tk.dataset.i];
      if (!x) return;
      if (x.d) delete x.d;
      else x.d = 1;
      WSD.setCard(c.id, { todos: L });
      return;
    }
    const ck = e.target.closest('[data-a="ck"]');
    if (ck && WS.canEdit()) {
      const c = WSD.card(card.dataset.id),
        it = c && WSD.item(c.ref);
      if (!it) return;
      const cols = WSD.cfg().cols,
        dc = cols.find((x) => x.dn);
      if (it.done) WSD.moveTask(it.id, (cols.find((x) => !x.dn) || cols[0]).id, 1e9);
      else if (dc) WSD.moveTask(it.id, dc.id, 1e9);
      else WSD.setItem(it.id, { done: Date.now(), prog: 100 });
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
    else if (a === 't-doc') pickDoc(b);
    else if (a === 't-task') pickItem(b);
    else if (a === 'zin')
      zoomAt(
        vp.getBoundingClientRect().left + vp.clientWidth / 2,
        vp.getBoundingClientRect().top + vp.clientHeight / 2,
        1.25,
      );
    else if (a === 'zout')
      zoomAt(
        vp.getBoundingClientRect().left + vp.clientWidth / 2,
        vp.getBoundingClientRect().top + vp.clientHeight / 2,
        1 / 1.25,
      );
    else if (a === 'zfit') fit(sel.size ? [...sel] : null, true);
    else if (a === 'zlbl') {
      V.z = 1;
      applyV();
    } else if (a === 'mini') {
      showMini = !showMini;
      try {
        localStorage.setItem('aau:ws:cvmini', showMini ? '1' : '0');
      } catch {}
      host.querySelector('.cv-mini').hidden = !showMini;
      b.classList.toggle('on', showMini);
      drawMini();
    } else if (a === 'more') moreMenu(b);
    else if (a === 'side') $('wsroot').classList.toggle('side-open');
  }
  /* ---- menus ---- */
  const atPt = (x, y) => ({ left: x, right: x, top: y, bottom: y, width: 0 });
  async function cardMenu(x, y, id) {
    const c = WSD.card(id);
    if (!c) return;
    if (!sel.has(id)) {
      sel = new Set([id]);
      selE = null;
      paintSel();
      edges();
    }
    const k = kindOf(c),
      can = WS.canEdit(),
      multi = sel.size > 1,
      L = [];
    if (!multi) {
      if (can && (k === 'note' || k === 'card' || k === 'plain'))
        L.push(
          { v: 'edit', t: 'Edit text', ic: 'edit', k: 'Enter' },
          { v: 'totodo', t: 'Make it a to-do list', ic: 'todo' },
        );
      if (can && k === 'todo') L.push({ v: 'edit', t: 'Edit the list', ic: 'edit', k: 'Enter' });
      if (k === 'char') {
        if (can) L.push({ v: 'edit', t: 'Edit the details', ic: 'edit', k: 'Enter' });
        L.push({ v: 'open', t: 'Open the script', ic: 'open' });
      }
      if (k === 'link') {
        L.push({ v: 'open', t: 'Open the link', ic: 'open' });
        if (can) L.push({ v: 'editlink', t: 'Edit link…', ic: 'edit' });
      }
      if (k === 'doc' || k === 'img')
        L.push({
          v: 'open',
          t: k === 'doc' ? 'Open the project' : 'Open the picture',
          ic: 'open',
          k: 'Enter',
        });
      if (k === 'item') L.push({ v: 'openitem', t: 'Open details', ic: 'open', k: 'Enter' });
      if (k === 'board') L.push({ v: 'open', t: 'Open the board', ic: 'open', k: 'Enter' });
      if (can && (k === 'group' || k === 'board'))
        L.push({
          v: 'editlabel',
          t:
            k === 'board'
              ? 'Rename the board'
              : WSD.card([...sel][0]).col
                ? 'Rename the column'
                : 'Rename the group',
          ic: 'edit',
        });
      if (can && k === 'group' && c.col) L.push({ v: 'coltasks', t: 'Add tasks…', ic: 'task' });
      if (can && k === 'group')
        L.push({
          v: 'tocol',
          t: WSD.card([...sel][0]).col ? 'Make it a plain group' : 'Make it a column',
          ic: 'cols',
        });
      if (L.length) L.push({ sep: 1 });
    }
    L.push({ v: 'copy', t: 'Copy', ic: 'copy2', k: wsKbd('Ctrl') + '+C' });
    if (can) {
      L.push({ v: 'dup', t: 'Duplicate', ic: 'copy', k: wsKbd('Ctrl') + '+D' });
      if (!multi) L.push({ v: 'connect', t: 'Connect to another card…', ic: 'dep' });
      if (multi)
        L.push({ v: 'group', t: 'Group these cards', ic: 'group', k: wsKbd('Ctrl') + '+G' });
      if (cur) L.push({ sep: 1 }, { v: 'moveup', t: 'Move to the parent board', ic: 'up2' });
      L.push(
        { sep: 1 },
        { v: 'front', t: 'Bring to front', ic: 'front' },
        { v: 'back', t: 'Send to back', ic: 'back' },
        { sep: 1 },
        {
          v: 'del',
          t: k === 'group' && !multi ? 'Delete the group (keeps its cards)' : 'Delete',
          ic: 'trash',
          danger: true,
          k: 'Del',
        },
      );
    }
    const v = await wsMenu(atPt(x, y), L, { w: 240 });
    if (!v) return;
    WSD.stopUndo();
    const one = [...sel][0];
    if (v === 'edit') startEdit(one);
    else if (v === 'totodo') noteToTodo(one);
    else if (v === 'open' || v === 'openitem') {
      const q = WSD.card(one);
      if (q) openCard(q);
    } else if (v === 'editlink') editLink(one);
    else if (v === 'editlabel') editLabel(one);
    else if (v === 'coltasks') newTasks(null, one);
    else if (v === 'tocol') {
      const q = WSD.card(one);
      if (q) {
        WSD.setCard(one, {
          col: q.col ? 0 : 1,
          ...(q.col ? {} : { width: Math.max(q.width || 0, 288) }),
        });
        const el = els.get(one);
        if (el) el._sig = '';
        sync();
      }
    } else if (v === 'copy') copyToClipboard();
    else if (v === 'dup') dupSel();
    else if (v === 'group') groupSel();
    else if (v === 'front') order(true);
    else if (v === 'back') order(false);
    else if (v === 'del') delSel();
    else if (v === 'moveup') {
      const q = WSD.card(cur);
      moveTo(
        [...sel].filter((id) => WSD.card(id)),
        q ? bdOf(q) : '',
      );
    } else if (v === 'connect') {
      connect = { from: one, side: null, armed: true };
      vp.classList.add('connecting');
      toast('Click the card you want to connect to');
    }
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
        { v: 'link', t: 'Add a link…', ic: 'link' },
        { v: 'group', t: 'New group', ic: 'group' },
        { v: 'column', t: 'New column', ic: 'cols' },
        { v: 'board', t: 'New board', ic: 'board' },
        { sep: 1 },
        { v: 'doc', t: 'Add a project…', ic: 'docs' },
        { v: 'img', t: 'Upload pictures or files…', ic: 'image' },
        { v: 'item', t: 'Add a task, milestone or event…', ic: 'task' },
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
    else if (v === 'link') newLink(p);
    else if (v === 'group') newGroup(p);
    else if (v === 'column') newColumn(p);
    else if (v === 'board') newBoard(p);
    else if (v === 'doc') pickDoc(atPt(x, y), p);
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
    else if (v === 'z100') {
      V.z = 1;
      applyV();
    } else if (v === 'mini') toolClick({ target: host.querySelector('[data-a="mini"]') });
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
  /* ---- clipboard: cards copied here paste back as cards; plain text and pictures from elsewhere
     become notes and pictures ---- */
  // a to-do list as Markdown: its title, then "- [ ] item" / "- [x] item"
  const todoMd = (c) =>
    (c.label ? c.label + '\n' : '') +
    todoList(c)
      .map((x) => (x.d ? '- [x] ' : '- [ ] ') + x.t)
      .join('\n');
  const charText = (c) => {
    const i = charInfo(c);
    return [i.nm || c.name, i.rec && i.rec.desc, i.rec && i.rec.notes].filter(Boolean).join('\n\n');
  };
  const textOf = (c) =>
    c.type === 'board'
      ? c.label || ''
      : c.type === 'text'
        ? c.text || ''
        : c.type === 'link'
          ? c.url || ''
          : c.type === 'file'
            ? c.file || ''
            : c.type === 'group'
              ? c.label || ''
              : c.type === 'item'
                ? (WSD.item(c.ref) || {}).title || ''
                : c.type === 'todo'
                  ? todoMd(c)
                  : c.type === 'char'
                    ? charText(c)
                    : '';
  function copySel() {
    const ids = descend(withContents([...sel].filter((id) => WSD.card(id))));
    if (!ids.size) return null;
    const cards = [...ids].map((id) => ({ ...WSD.card(id) })),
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
        const f = { ...c };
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
    const bb = (() => {
      let a = 1e12,
        b = 1e12;
      for (const c of clip.cards) {
        a = Math.min(a, c.x || 0);
        b = Math.min(b, c.y || 0);
      }
      return { x: a, y: b };
    })();
    let dx, dy;
    if (pos) {
      dx = pos.x - bb.x;
      dy = pos.y - bb.y;
    } else {
      pasteN++;
      dx = 24 * pasteN;
      dy = 24 * pasteN;
    }
    const out = insertClones(clip.cards, clip.edges, dx, dy);
    if (out.length) {
      sel = new Set(out);
      selE = null;
      sync();
      toast(out.length === 1 ? 'Pasted' : 'Pasted ' + out.length + ' cards');
    }
    return true;
  }
  let pasteN = 0;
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
    const u = /\s/.test(t) ? null : urlOk(t);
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
      color: '3',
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
    const cv = mini.querySelector('canvas'),
      W = cv.clientWidth,
      H = cv.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const s = vpSize(),
      vw = { x: -V.x / V.z, y: -V.y / V.z, w: s.w / V.z, h: s.h / V.z },
      all = CARDS()
        .map((c) => ({ c, r: rectOf(c.id) }))
        .filter((o) => o.r);
    let x0 = vw.x,
      y0 = vw.y,
      x1 = vw.x + vw.w,
      y1 = vw.y + vw.h;
    for (const { r } of all) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y);
      x1 = Math.max(x1, r.x + r.w);
      y1 = Math.max(y1, r.y + r.h);
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.04 + 10;
    x0 -= pad;
    y0 -= pad;
    x1 += pad;
    y1 += pad;
    const sc = Math.min(W / (x1 - x0), H / (y1 - y0)),
      ox = (W - (x1 - x0) * sc) / 2 - x0 * sc,
      oy = (H - (y1 - y0) * sc) / 2 - y0 * sc;
    mini._m = { sc, ox, oy };
    const cs = getComputedStyle(mini),
      fg = cs.color,
      ac = cs.getPropertyValue('--accent').trim() || '#2563eb';
    for (const { c, r } of all) {
      const h = hueOf(c.color),
        k = kindOf(c);
      g.fillStyle = h == null ? fg : `hsl(${h < 0 ? 215 : h} 60% 55%)`;
      g.globalAlpha = k === 'group' ? 0.12 : 0.55;
      g.fillRect(r.x * sc + ox, r.y * sc + oy, Math.max(1.5, r.w * sc), Math.max(1.5, r.h * sc));
      if (k === 'group') {
        g.globalAlpha = 0.4;
        g.strokeStyle = g.fillStyle;
        g.lineWidth = 1;
        g.strokeRect(
          r.x * sc + ox + 0.5,
          r.y * sc + oy + 0.5,
          Math.max(1, r.w * sc - 1),
          Math.max(1, r.h * sc - 1),
        );
      }
    }
    g.globalAlpha = 1;
    g.strokeStyle = ac;
    g.lineWidth = 1.5;
    g.fillStyle = ac;
    g.globalAlpha = 0.1;
    g.fillRect(vw.x * sc + ox, vw.y * sc + oy, vw.w * sc, vw.h * sc);
    g.globalAlpha = 1;
    g.strokeRect(vw.x * sc + ox, vw.y * sc + oy, vw.w * sc, vw.h * sc);
    for (const [cid, cu] of cursors) {
      if (!cu.p) continue;
      g.fillStyle = cu.color;
      g.beginPath();
      g.arc(cu.p.x * sc + ox, cu.p.y * sc + oy, 2.6, 0, 6.3);
      g.fill();
    }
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
    const layer = world.querySelector('.cv-cur');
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
          `<path d="M2 1l13 8-6 1.4L6 17z" fill="${esc(col)}" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>` +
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
    const cards = CARDS(),
      nodes = [];
    for (const c of cards) {
      const r = rectOf(c.id),
        n = {
          id: c.id,
          x: Math.round(r.x),
          y: Math.round(r.y),
          width: Math.round(r.w),
          height: Math.round(r.h),
        };
      if (c.color) n.color = String(c.color);
      if (c.type === 'text') {
        n.type = 'text';
        n.text = c.text || '';
        if (c.style) n.style = c.style;
      } else if (c.type === 'link') {
        n.type = 'link';
        n.url = c.url || '';
        if (c.text) n.label = c.text;
      } else if (c.type === 'file' && wsIsProjRef(c.file)) {
        n.type = 'text';
        n.text = '**' + wsProjParts(c.file).title + '** (project)';
      } else if (c.type === 'file') {
        n.type = 'file';
        n.file = c.file || '';
      } else if (c.type === 'group') {
        n.type = 'group';
        n.label = c.label || '';
      } else if (c.type === 'todo') {
        n.type = 'text';
        n.text = todoMd(c);
      } else if (c.type === 'char') {
        n.type = 'text';
        const t = charText(c).split('\n');
        n.text = ['**' + t[0] + '** (character)', ...t.slice(1)].join('\n');
      } else if (c.type === 'board') {
        n.type = 'text';
        n.text = '**' + (c.label || 'Board') + '** (board, ' + kids(c.id).length + ' cards)';
      } else if (c.type === 'item') {
        const it = WSD.item(c.ref);
        n.type = 'text';
        n.text = it
          ? '**' +
            (it.title || 'Untitled') +
            '**' +
            (it.due ? '\n\nDue ' + it.due : '') +
            (it.k === 'ev' && it.start ? '\n\n' + String(it.start).replace('T', ' ') : '')
          : '(deleted item)';
      } else continue;
      nodes.push(n);
    }
    const ids = new Set(nodes.map((n) => n.id)),
      out = {
        nodes,
        edges: WSD.edges()
          .filter((e) => ids.has(e.fromNode) && ids.has(e.toNode))
          .map((e) => {
            const o = { id: e.id, fromNode: e.fromNode, toNode: e.toNode };
            for (const k of ['fromSide', 'toSide', 'fromEnd', 'toEnd', 'color', 'label'])
              if (e[k]) o[k] = e[k];
            return o;
          }),
      };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }),
      a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download =
      String((proj && proj.title) || 'canvas')
        .replace(/[^\p{L}\p{N} ._-]+/gu, '')
        .trim()
        .slice(0, 60) + '.canvas';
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
    let o;
    try {
      o = JSON.parse(await file.text());
    } catch {
      toast('That is not a valid JSON Canvas file');
      return;
    }
    if (!o || !Array.isArray(o.nodes)) {
      toast('That is not a valid JSON Canvas file');
      return;
    }
    const num = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d),
      col = (v) =>
        typeof v === 'string' && (/^[1-6]$/.test(v) || /^#[0-9a-f]{6}$/i.test(v)) ? v : null;
    const raw = o.nodes
      .filter(
        (n) =>
          n &&
          typeof n === 'object' &&
          typeof n.id === 'string' &&
          ['text', 'file', 'link', 'group'].includes(n.type),
      )
      .slice(0, 1500);
    if (!raw.length) {
      toast('Nothing to import in that file');
      return;
    }
    let mx = 1e12,
      my = 1e12;
    for (const n of raw) {
      mx = Math.min(mx, num(n.x, 0, -1e6, 1e6));
      my = Math.min(my, num(n.y, 0, -1e6, 1e6));
    }
    const have = CARDS().length ? bboxOf(CARDS().map((c) => c.id)) : null,
      dx = have ? have.x + have.w + 80 - mx : 0,
      dy = have ? have.y - my : 0;
    const map = new Map(),
      out = [];
    let z = nextZ();
    WSD.batch(() => {
      for (const n of raw) {
        const f = {
          x: snap(num(n.x, 0, -1e6, 1e6) + dx),
          y: snap(num(n.y, 0, -1e6, 1e6) + dy),
          width: num(n.width, 240, 24, 6000),
          height: num(n.height, 120, 24, 6000),
          z: n.type === 'group' ? 0 : z++,
        };
        const c = col(n.color);
        if (c) f.color = c;
        if (n.type === 'text') {
          f.type = 'text';
          f.text = String(n.text || '').slice(0, 20000);
          f.style = ['sticky', 'card', 'plain'].includes(n.style) ? n.style : 'card';
        } else if (n.type === 'link') {
          const u = urlOk(n.url);
          if (!u) continue;
          f.type = 'link';
          f.url = u;
          if (n.label) f.text = String(n.label).slice(0, 120);
        } else if (n.type === 'file') {
          const fn = String(n.file || '');
          if ((files && files.has(fn)) || (assets && assets.has(fn))) {
            f.type = 'file';
            f.file = fn;
          } else {
            f.type = 'text';
            f.style = 'card';
            f.text = fn ? '`' + fn.slice(0, 200) + '`' : '(file)';
          }
        } else {
          f.type = 'group';
          f.label = String(n.label || '').slice(0, 80);
        }
        if (cur) f.bd = cur;
        const id = WSD.addCard(f);
        if (id) {
          map.set(n.id, id);
          out.push(id);
        }
      }
      for (const e of (Array.isArray(o.edges) ? o.edges : []).slice(0, 3000)) {
        if (!e || !map.has(e.fromNode) || !map.has(e.toNode)) continue;
        const f = { fromNode: map.get(e.fromNode), toNode: map.get(e.toNode) };
        for (const k of ['fromSide', 'toSide'])
          if (['top', 'right', 'bottom', 'left'].includes(e[k])) f[k] = e[k];
        for (const k of ['fromEnd', 'toEnd']) if (['none', 'arrow'].includes(e[k])) f[k] = e[k];
        const c = col(e.color);
        if (c) f.color = c;
        if (typeof e.label === 'string' && e.label) f.label = e.label.slice(0, 60);
        WSD.addEdge(f);
      }
    });
    sel = new Set(out);
    sync();
    fit(out, true);
    toast('Imported ' + out.length + ' cards');
  }
  /* ---- keys ---- */
  function onKey(e) {
    if (!e.repeat) WSD.stopUndo();
    const k = e.key || '',
      lk = k.toLowerCase(),
      mod = WS_MAC ? e.metaKey : e.ctrlKey,
      can = WS.canEdit(),
      plain = !mod && !e.altKey && !e.shiftKey;
    if (k === 'Escape') {
      if (connect) {
        connect = null;
        vp.classList.remove('connecting');
        edges();
        return true;
      }
      if (tool !== 'select') {
        setTool('select');
        return true;
      }
      if (sel.size || selE) {
        setSel([], null);
        return true;
      }
      if (cur) {
        upBoard();
        return true;
      }
      return false;
    }
    if (mod && !e.altKey && !e.shiftKey && lk === 'a') {
      selectAll();
      return true;
    }
    if (mod && !e.altKey && !e.shiftKey && lk === 'd') {
      if (can) dupSel();
      return true;
    }
    if (mod && !e.altKey && lk === 'g') {
      if (can && !e.shiftKey) groupSel();
      return true;
    }
    if (mod || e.altKey) return false;
    if (k === '+' || k === '=') {
      zoomBy(1.25);
      return true;
    }
    if (k === '-' || k === '_') {
      zoomBy(1 / 1.25);
      return true;
    }
    if (k === 'Delete' || k === 'Backspace') {
      if (can && (sel.size || selE)) {
        delSel();
        return true;
      }
      return false;
    }
    if (k === 'Enter' || k === 'F2') {
      if (selE) {
        editEdgeLabel(selE);
        return true;
      }
      if (sel.size === 1) {
        const c = WSD.card([...sel][0]);
        if (c) {
          if (can && ['text', 'group', 'todo', 'char'].includes(c.type)) startEdit(c.id);
          else openCard(c);
          return true;
        }
      }
      return false;
    }
    if (k.startsWith('Arrow')) {
      const d = e.shiftKey ? 40 : SNAP,
        dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0,
        dy = k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0;
      if (sel.size && can) {
        nudge(dx, dy);
        return true;
      }
      V.x -= dx * V.z * 1.5;
      V.y -= dy * V.z * 1.5;
      applyV();
      return true;
    }
    if (e.shiftKey) return false;
    if (plain) {
      if (lk === 'v') {
        setTool('select');
        return true;
      }
      if (lk === 'h') {
        setTool('hand');
        return true;
      }
      if (lk === 'f') {
        fit(sel.size ? [...sel] : null, true);
        return true;
      }
      if (can) {
        if (lk === 'n') {
          newNote();
          return true;
        }
        if (lk === 't') {
          newNote(null, 'text');
          return true;
        }
        if (lk === 'l') {
          newLink();
          return true;
        }
        if (lk === 'o') {
          newTodo();
          return true;
        }
        if (lk === 'g') {
          newGroup();
          return true;
        }
        if (lk === 'c') {
          newColumn();
          return true;
        }
        if (lk === 'b') {
          newBoard();
          return true;
        }
        if (lk === 'i') {
          host.querySelector('input.cv-file').click();
          return true;
        }
        if (lk === 'd') {
          pickDoc();
          return true;
        }
        if (lk === 'k') {
          pickItem();
          return true;
        }
      }
    }
    return false;
  }
  function zoomBy(f) {
    const r = vp.getBoundingClientRect();
    zoomAt(r.left + vp.clientWidth / 2, r.top + vp.clientHeight / 2, f);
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
  /* ---- put it together ---- */
  function build(h) {
    const can = WS.canEdit();
    h.innerHTML =
      `<div class="cv-root"><div class="ws-bar cv-bar">` +
      `<button type="button" class="wsbtn gh sq ws-sidebtn" data-a="side" aria-label="Show sidebar">` +
      `${wsIc('menu')}</button><h2 class="cv-crumbs">Canvas</h2>` +
      `<span class="sp"></span>` +
      (can
        ? `<button type="button" class="wsbtn gh sq" data-a="undo" title="Undo (${wsKbd('Ctrl')}+Z)" aria-label="Undo">` +
          `${wsIc('undo', 16)}</button>` +
          `<button type="button" class="wsbtn gh sq" data-a="redo" title="Redo (${wsKbd('Ctrl')}` +
          `+Shift+Z)" aria-label="Redo">${wsIc('redo', 16)}</button>`
        : '') +
      `<button type="button" class="wsbtn gh sq" data-a="more" title="More" aria-label="More options">` +
      `${wsIc('more', 16)}</button></div>` +
      `<div class="cv-stage" tabindex="0" data-autofocus aria-label="Canvas. Press ? for keyboard shortcuts">` +
      `<div class="cv-world"><div class="cv-gl-layer"></div>` +
      `<svg class="cv-edges" width="1" height="1" overflow="visible"></svg>` +
      `<div class="cv-cards"></div><div class="cv-labels"></div>` +
      `<div class="cv-cur"></div><div class="cv-ui" hidden></div></div>` +
      `<div class="cv-ctx" hidden></div>` +
      `<div class="cv-empty" hidden><div><b>A blank canvas</b>` +
      `<p>Gather notes, pictures, links, projects and tasks in one place, and draw ` +
      `lines between the ones that belong together.</p>` +
      (can
        ? `<div class="cv-eb">` +
          `<button type="button" class="wsbtn pri" data-a="t-note">` +
          `${wsIc('note', 15)}Add a note</button>` +
          `<button type="button" class="wsbtn" data-a="t-doc">${wsIc('docs', 15)}` +
          `Add a project</button>` +
          `<button type="button" class="wsbtn" data-a="t-task">${wsIc('task', 15)}` +
          `Add a task</button></div>` +
          `<p class="cv-eh2">Double-click anywhere to write a note. Drop pictures or ` +
          `files here. Drag from the dots on a card's edge to connect it to another.</p>`
        : '') +
      `</div></div>` +
      `<div class="cv-tools" role="toolbar" aria-label="Canvas tools">` +
      `<button type="button" class="cv-tb on" data-a="t-select" title="Select (V)" aria-label="Select tool">` +
      `${wsIc('cursor', 18)}</button>` +
      `<button type="button" class="cv-tb" data-a="t-hand" title="Move around (H, or hold Space)" aria-label="Hand ` +
      `tool">${wsIc('hand', 18)}</button>` +
      (can
        ? `<i class="cv-sep"></i>` +
          `<button type="button" class="cv-tb" data-a="t-note" title="Note (N)" aria-label="Add a note">` +
          `${wsIc('note', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-text" title="Text (T)" aria-label="Add text">` +
          `${wsIc('text', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-todo" title="To-do list (O)" ` +
          `aria-label="Add a to-do list">${wsIc('todo', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-link" title="Link (L)" aria-label="Add a link">` +
          `${wsIc('link', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-board" title="Board: a card that opens into its ` +
          `own canvas (B)" aria-label="Add a board">${wsIc('board', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-group" title="Group (G)" aria-label="Add a group">` +
          `${wsIc('group', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-col" title="Column: cards dropped in it stack ` +
          `up (C)" aria-label="Add a column">${wsIc('cols', 18)}</button>` +
          `<i class="cv-sep"></i>` +
          `<button type="button" class="cv-tb" data-a="t-img" title="Picture or file (I)" aria-label="Upload ` +
          `a picture or file">${wsIc('image', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-doc" title="Project (D)" aria-label="Add a project">` +
          `${wsIc('docs', 18)}</button>` +
          `<button type="button" class="cv-tb" data-a="t-task" title="Task, milestone or event (K)" aria-label="Add ` +
          `a task">${wsIc('task', 18)}</button>`
        : '') +
      `</div>` +
      `<div class="cv-mini"${showMini ? '' : ' hidden'}><canvas aria-hidden="true"></canvas></div>` +
      `<div class="cv-zoom">` +
      `<button type="button" class="cv-tb" data-a="zout" title="Zoom out (-)" aria-label="Zoom out">` +
      `${wsIc('minus', 16)}</button>` +
      `<button type="button" class="cv-zl" data-a="zlbl" title="Back to 100%">100%</button>` +
      `<button type="button" class="cv-tb" data-a="zin" title="Zoom in (+)" aria-label="Zoom in">` +
      `${wsIc('plus', 16)}</button><i class="cv-sep"></i>` +
      `<button type="button" class="cv-tb" data-a="zfit" title="Zoom to fit (F)" aria-label="Zoom to fit">` +
      `${wsIc('fit', 16)}</button><button type="button" class="cv-tb${showMini ? ' on' : ''}` +
      `" data-a="mini" title="Overview map" aria-label="Overview map">` +
      `${wsIc('map', 16)}</button></div></div>` +
      `<input type="file" class="cv-file" multiple hidden>` +
      `<input type="file" class="cv-imp" accept=".canvas,.json,application/json" hidden>` +
      `</div>`;
    host = h;
    vp = h.querySelector('.cv-stage');
    world = h.querySelector('.cv-world');
    gL = h.querySelector('.cv-gl-layer');
    cL = h.querySelector('.cv-cards');
    eSvg = h.querySelector('.cv-edges');
    lL = h.querySelector('.cv-labels');
    ui = h.querySelector('.cv-ui');
    ctxEl = h.querySelector('.cv-ctx');
    mini = h.querySelector('.cv-mini');
    els.clear();
    ctxSig = '';
    /* events */
    vp.addEventListener('pointerdown', pdown);
    vp.addEventListener('pointermove', (e) => {
      mouse = { x: e.clientX, y: e.clientY };
      mouseAt = performance.now();
      if (!drag && e.pointerType === 'mouse') sendCursor(e);
      if (drag || pinch) pmove(e);
    });
    vp.addEventListener('pointerup', pup);
    vp.addEventListener('pointercancel', pup);
    vp.addEventListener('pointerleave', (e) => {
      if (!drag) hideMyCursor();
    });
    vp.addEventListener('dblclick', dbl);
    vp.addEventListener('wheel', wheel, { passive: false });
    vp.addEventListener('click', cardClick);
    vp.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target.closest('.cv-ctx,.cv-tools,.cv-zoom,.cv-mini')) return;
      const card = e.target.closest('.cv-card'),
        eg = e.target.closest('.cv-eh,.cv-el');
      if (card) cardMenu(e.clientX, e.clientY, card.dataset.id);
      else if (eg) edgeMenu(e.clientX, e.clientY, (eg.closest('.cv-e') || eg).dataset.id);
      else spaceMenu(e.clientX, e.clientY);
    });
    ctxEl.addEventListener('click', ctxClick);
    h.querySelector('.cv-tools').addEventListener('click', toolClick);
    h.querySelector('.cv-zoom').addEventListener('click', toolClick);
    h.querySelector('.cv-bar').addEventListener('click', (e) => {
      const bc = e.target.closest('[data-bc]');
      if (bc) {
        setBoard(bc.dataset.bc);
        return;
      }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'undo') WSD.undo();
      else if (b.dataset.a === 'redo') WSD.redo();
      else toolClick(e);
    });
    h.querySelector('.cv-empty').addEventListener('click', toolClick);
    h.querySelector('input.cv-file').addEventListener('change', async (e) => {
      const fl = [...e.target.files];
      e.target.value = '';
      const p = pendPos;
      pendPos = null;
      if (fl.length) placeFiles(fl, p && { x: p.x - 140, y: p.y - 80 });
    });
    h.querySelector('input.cv-imp').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      importCanvas(f);
    });
    let md = null;
    mini.addEventListener('pointerdown', (e) => {
      md = e.pointerId;
      mini.setPointerCapture(e.pointerId);
      miniMove(e);
      e.stopPropagation();
    });
    mini.addEventListener('pointermove', (e) => {
      if (md === e.pointerId) miniMove(e);
    });
    mini.addEventListener('pointerup', (e) => {
      md = null;
    });
    /* dropping things on the canvas */
    vp.addEventListener('dragover', (e) => {
      if (!WS.canEdit()) return;
      const t = [...(e.dataTransfer.types || [])];
      if (
        t.includes('Files') ||
        t.includes('application/x-aau-file') ||
        t.includes('text/uri-list')
      ) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        vp.classList.add('dropping');
      }
    });
    vp.addEventListener('dragleave', (e) => {
      if (!vp.contains(e.relatedTarget)) vp.classList.remove('dropping');
    });
    vp.addEventListener('drop', async (e) => {
      vp.classList.remove('dropping');
      if (!WS.canEdit()) return;
      const dt = e.dataTransfer,
        p = toWorld(e.clientX, e.clientY);
      e.preventDefault();
      e.stopPropagation();
      if (dt.files && dt.files.length) {
        placeFiles(dt.files, { x: p.x - 140, y: p.y - 80 });
        return;
      }
      const n = dt.getData('application/x-aau-file');
      if (n && wsIsProjRef(n)) {
        return newDocCard(n, p);
      }
      if (n && (files.has(n) || assets.has(n))) {
        const q = IMG_RE.test(n) && assets.has(n) ? newImgCard(n, p) : newDocCard(n, p);
        return q;
      }
      const u = urlOk((dt.getData('text/uri-list') || '').split('\n')[0]);
      if (u)
        add({
          type: 'link',
          url: u,
          x: snap(p.x - 140),
          y: snap(p.y - 30),
          width: 280,
          height: 64,
        });
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (host && !host.hidden) {
          placeCtx();
          drawMini();
        }
      });
      ro.observe(vp);
      h._ro = ro;
    }
    host._cv = true;
    if (!loadV()) {
      V.x = vpSize().w / 2;
      V.y = vpSize().h / 2;
      V.z = 1;
      initFit = true;
    } else initFit = false;
    hookAwareness();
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
    for (const { url } of imgUrls.values()) URL.revokeObjectURL(url);
    imgUrls.clear();
    els.clear();
    if (host && host._ro) host._ro.disconnect();
    cur = '';
    hideMyCursor();
    host = vp = world = gL = cL = eSvg = lL = ui = ctxEl = mini = null;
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
    ctxSig = '';
  }
  /* right-click a document or an item in the sidebar: put it on the canvas, or find it there */
  $('wside').addEventListener('contextmenu', async (e) => {
    const r = e.target.closest('[data-wsa="open-proj"],[data-wsa="open-item"]');
    if (!r || !proj || !WS.on) return;
    e.preventDefault();
    const isFile = r.dataset.wsa === 'open-proj',
      key = isFile ? wsProjRef(r.dataset.c, r.dataset.t) : r.dataset.id,
      has = cardsOf(isFile ? 'file' : 'item', key).length,
      can = WS.canEdit(),
      L = [
        { v: 'open', t: isFile ? 'Open project' : 'Open details', ic: isFile ? 'docs' : 'task' },
      ];
    if (WS.visible().includes('canvas') && (can || has))
      L.push({ v: 'canvas', t: has ? 'Show on canvas' : 'Add to canvas', ic: 'canvas' });
    const v = await wsMenu(
      { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0 },
      L,
      { w: 210 },
    );
    if (v === 'open') isFile ? WS.openFile(key) : WS.openItem(key);
    else if (v === 'canvas') isFile ? addDoc(key) : addItem(key);
  });
  /* things other parts of the workspace need */
  function newImgCard(n, pos) {
    const p = pos ? { x: snap(pos.x - 140), y: snap(pos.y - 90) } : spot(280, 200);
    return add({ type: 'file', file: n, x: p.x, y: p.y, width: 280, height: 200 });
  }
  function addDoc(name) {
    WS.show('canvas');
    setTimeout(() => {
      if (!host) return;
      const c = viewCenter();
      const have = cardsOf('file', name)[0];
      if (have) {
        focusCard(have.id);
        return;
      }
      IMG_RE.test(name) && assets.has(name) ? newImgCard(name) : newDocCard(name);
    }, 40);
  }
  function addItem(id) {
    WS.show('canvas');
    setTimeout(() => {
      if (!host) return;
      const have = WSD.cards().find((x) => x.type === 'item' && x.ref === id);
      if (have) {
        focusCard(have.id);
        return;
      }
      newItemCard(id);
    }, 40);
  }
  const cardsOf = (kind, key) =>
    WSD.cards().filter((c) =>
      kind === 'item'
        ? c.type === 'item' && c.ref === key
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
    addDoc,
    addItem,
    cardsOf,
    fit: () => fit(null, true),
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
