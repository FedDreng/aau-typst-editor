/*
 * The screenplay panel in the side bar: the binder of documents, the scenes and
 * the other views, and which of them you keep open.
 */

let spFocusMode = false,
  spLastDoc = null,
  spCollapsed = new Set(),
  spSecShut = new Set(),
  spSideSig = '',
  spSideScroll = 0;
const SP_VIEWS = [
  ['scenes', 'Scene cards', 'scenes'],
  ['title', 'Title page', 'titlep'],
  ['characters', 'Characters', 'cast'],
  ['locations', 'Locations', 'pin'],
  ['notes', 'Notes', 'pencil'],
  ['outline', 'Outline', 'outl'],
  ['export', 'Export', 'exportp'],
];
const spHasFinal = () => !!(files && [...files.keys()].some((n) => /\.final$/i.test(n)));
function spLoadPrefs() {
  try {
    spCollapsed = new Set(JSON.parse(store.get('aau:spc:' + proj.id) || '[]'));
    spSecShut = new Set(JSON.parse(store.get('aau:sps:' + proj.id) || '[]'));
  } catch {
    spCollapsed = new Set();
    spSecShut = new Set();
  }
}
const spSavePrefs = () => {
  try {
    store.set('aau:spc:' + proj.id, JSON.stringify([...spCollapsed]));
    store.set('aau:sps:' + proj.id, JSON.stringify([...spSecShut]));
  } catch {}
};
function spSideSec(id, title, body, extra) {
  const shut = spSecShut.has(id);
  return (
    `<section class="sps-sec${shut ? ' shut' : ''}">` +
    `<button type="button" class="sps-h" data-d="sec" data-sec="${id}" aria-expanded="${!shut}">` +
    `${wsIc('chevr', 13)}<span>${title}</span>${extra || ''}</button>` +
    `${shut ? '' : body}</section>`
  );
}
function spSideInner() {
  const finals = [...files.keys()].filter((n) => /\.final$/i.test(n)).sort(),
    can = spCan();
  if (!spOn || !spDoc) {
    let h = `<div class="fh"><h3>Screenplay</h3></div>`;
    if (spOn && spErr) return h + `<p class="spdim sps-p">${esc(spErr)}</p>`;
    h +=
      `<p class="spdim sps-p">Open a screenplay to see its binder.</p><div class="sps-files">` +
      finals
        .map(
          (n) =>
            `<button type="button" class="sps-f" data-file="${esc(n)}">` +
            `${wsIc('sp', 16)}<span>${esc(n)}</span></button>`,
        )
        .join('') +
      `</div>`;
    return h;
  }
  const list = FL.docs(spDoc),
    cur = spCurDoc(),
    est = FL.estimate(spDoc),
    sc = FL.scenes(spDoc),
    curSc = spCurScene(spCur),
    all = list.reduce((a, d) => a + d.words, 0);
  let h =
    `<div class="fh"><h3>Screenplay</h3>` +
    (can
      ? `<span class="fbtns">` +
        `<button class="ib" data-d="new" title="New document" aria-label="New document">` +
        `${wsIc('docadd', 19)}</button>` +
        `<button class="ib" data-d="fold" title="New folder" aria-label="New folder">` +
        `${wsIc('foldadd', 19)}</button><button class="ib${spFocusMode ? ' on' : ''}` +
        `" data-d="mode" title="Edit one document at a time" aria-label="Edit one document at a time" ` +
        `aria-pressed="${spFocusMode}">${wsIc('eye', 19)}</button>` +
        `<button class="ib" data-d="menu" title="More" aria-label="More">` +
        `${wsIc('more', 19)}</button></span>`
      : `<span class="fbtns"><button class="ib${spFocusMode ? ' on' : ''}` +
        `" data-d="mode" title="Edit one document at a time" aria-label="Edit one document at a time">` +
        `${wsIc('eye', 19)}</button></span>`) +
    `</div>`;
  h +=
    finals.length > 1
      ? `<button type="button" class="sps-file" data-d="file" title="Switch screenplay">` +
        `${wsIc('sp', 15)}<span>${esc(spName)}</span>${wsIc('sel', 13)}</button>`
      : `<div class="sps-file one">${wsIc('sp', 15)}<span>${esc(spName)}</span></div>`;
  // the binder
  let rows = '';
  let hideBelow = null;
  for (const d of list.length === 1 && list[0].virtual ? [] : list) {
    if (hideBelow !== null && d.lv > hideBelow) continue;
    hideBelow = null;
    const id = spDocId(d),
      shut = d.kids && spCollapsed.has(id),
      on = spView === 'write' && (spFocus ? spFocus === id : d === cur);
    if (shut) hideBelow = d.lv;
    rows +=
      `<div class="spdoc${on ? ' on' : ''}${d.folder ? ' fold' : ''}" role="treeitem" tabindex="0" style="--lv:` +
      `${d.lv + 0}" data-id="${esc(id)}" draggable="${can && !d.virtual}"` +
      (d.kids ? ` aria-expanded="${!shut}"` : '') +
      `>` +
      (d.kids
        ? `<button type="button" class="sptw${shut ? ' shut' : ''}" data-d="tw" tabindex="-1" aria-label="` +
          `${shut ? 'Expand' : 'Collapse'}">${wsIc('chevr', 12)}</button>`
        : '<span class="sptw"></span>') +
      `<span class="spic">` +
      wsIc(d.folder ? 'folder' : d.virtual ? 'sp' : 'docs', 15) +
      `</span><span class="spdt">${esc(d.title)}</span><span class="spw">` +
      `${d.words || ''}</span>` +
      (can || true
        ? `<button type="button" class="spmo" data-d="more" tabindex="-1" aria-label="More">` +
          `${wsIc('more', 15)}</button>`
        : '') +
      `</div>`;
  }
  h += spSideSec(
    'docs',
    'Binder',
    (rows
      ? `<div class="spdocs" role="tree">${rows}</div>`
      : `<p class="spdim sps-p">One document: the whole script. Add documents or ` +
        `folders with the buttons above, or press Split in a document's menu to cut ` +
        `the script into pieces.</p>`) +
      (spFocus && spFocusMode
        ? `<button type="button" class="spmini wide" data-d="all">Show the whole script</button>`
        : ''),
  );
  // scenes
  const srows = sc.length
    ? sc
        .map(
          (s) =>
            `<div class="spsc` +
            (s.i === curSc && spView === 'write' ? ' on' : '') +
            `" tabindex="0" data-b="${s.i}" title="${esc(s.title)}">` +
            `<span class="spn">${esc(s.n || s.num)}</span><span class="spt">` +
            `${esc(s.title)}</span><span class="spp" title="Page, about">` +
            `${est.pageOf(s.i)}</span>` +
            (can
              ? `<button type="button" class="spmo" data-d="smore" tabindex="-1" aria-label="More">` +
                `${wsIc('more', 15)}</button>`
              : '') +
            `</div>`,
        )
        .join('')
    : '<p class="spdim sps-p">Scene headings appear here as you write them.</p>';
  h += spSideSec(
    'scenes',
    'Scenes',
    `<div class="splist">${srows}</div>`,
    `<span class="sps-c">${sc.length || ''}</span>`,
  );
  // the other views
  h += spSideSec(
    'views',
    'Project',
    `<div class="sps-views">` +
      SP_VIEWS.map(
        ([k, l, ic]) =>
          `<button type="button" class="spv${spView === k ? ' on' : ''}" data-v="${k}">` +
          `${wsIc(ic, 16)}<span>${l}</span></button>`,
      ).join('') +
      `</div>`,
  );
  return h;
}
function spSidePaint(force) {
  const root = document.getElementById('spside');
  if (!root) return;
  const html = spSideInner();
  if (!force && html === spSideSig && root.firstChild) return;
  spSideSig = html;
  const sb = document.getElementById('side-body'),
    keep = sb ? sb.scrollTop : 0,
    ae = document.activeElement;
  const fid =
    ae && ae.closest && root.contains(ae) && ae.classList.contains('spdoc') ? ae.dataset.id : null;
  root.innerHTML = html;
  if (sb) sb.scrollTop = keep;
  if (fid) {
    const r = [...root.querySelectorAll('.spdoc')].find((x) => x.dataset.id === fid);
    if (r) r.focus({ preventScroll: true });
  }
}
function spViewLabel() {
  const el = spEl('spvn');
  if (!el || !spDoc) return;
  let h;
  if (spView !== 'write') {
    const nm = (SP_VIEWS.find((v) => v[0] === spView) || [0, 'Scene cards'])[1];
    h =
      `<button class="spib" data-sp="toscript" title="Back to the script" aria-label="Back to the script">` +
      `${wsIc('back', 18)}</button><b>${nm}</b>`;
  } else {
    const l = FL.docs(spDoc),
      c = spCurDoc(),
      multi = l.length > 1 || !l[0].virtual;
    h = multi
      ? `<span class="spvi">${wsIc(c.folder ? 'folder' : 'docs', 16)}</span><b>${esc(c.title)}</b>`
      : `<span class="spvi">${wsIc('sp', 16)}</span><b>Script</b>`;
  }
  if (el._h !== h) {
    el._h = h;
    el.innerHTML = h;
  }
}
function spBinderPaint() {
  spViewLabel();
  spSidePaint();
}
function spSideRoot() {
  return document.getElementById('spside');
}
let spSideReady = false;
function spSideInit() {
  if (spSideReady) return;
  spSideReady = true;
  const body = $('side-body');
  body.addEventListener(
    'scroll',
    () => {
      spSideScroll = body.scrollTop;
    },
    { passive: true },
  );
  body.addEventListener('click', spSideClick);
  body.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('#spside')) return;
    const row = e.target.closest('.spdoc:not(.root),.spsc');
    if (!row) return;
    e.preventDefault();
    const pt = {
      left: e.clientX,
      right: e.clientX,
      top: e.clientY,
      bottom: e.clientY,
      width: 0,
      height: 0,
    };
    if (row.classList.contains('spdoc')) spDocMenu(row.dataset.id, pt);
    else spSceneMenu(+row.dataset.b, pt);
  });
  body.addEventListener('dragstart', (e) => {
    const de = e.target.closest && e.target.closest('#spside .spdoc');
    if (!de || de.draggable !== true) return;
    spDrag = de.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', spDrag);
    } catch {}
  });
  const clear = () => {
    for (const x of body.querySelectorAll('.dz-before,.dz-in,.dz-after'))
      x.classList.remove('dz-before', 'dz-in', 'dz-after');
  };
  body.addEventListener('dragover', (e) => {
    if (!spDrag) return;
    const de = e.target.closest && e.target.closest('#spside .spdoc:not(.root)');
    if (!de) return;
    e.preventDefault();
    clear();
    const r = de.getBoundingClientRect(),
      y = (e.clientY - r.top) / r.height;
    de.classList.add(y < 0.3 ? 'dz-before' : y > 0.7 ? 'dz-after' : 'dz-in');
  });
  body.addEventListener('dragleave', (e) => {
    if (!body.contains(e.relatedTarget)) clear();
  });
  body.addEventListener('drop', (e) => {
    const de = e.target.closest && e.target.closest('#spside .spdoc:not(.root)');
    if (!spDrag || !de) return;
    e.preventDefault();
    const z = de.classList.contains('dz-before')
        ? 'before'
        : de.classList.contains('dz-after')
          ? 'after'
          : 'in',
      f = spDrag;
    spDrag = null;
    clear();
    spDocDrop(f, de.dataset.id, z);
  });
  body.addEventListener('dragend', () => {
    spDrag = null;
    clear();
  });
  body.addEventListener('keydown', spSideKey);
}
async function spSideClick(e) {
  if (!e.target.closest('#spside')) return;
  const b = e.target.closest('button[data-d]');
  if (b) {
    const a = b.dataset.d;
    e.stopPropagation();
    if (a === 'new') return spNewDoc(false);
    if (a === 'fold') return spNewDoc(true);
    if (a === 'mode') return spToggleFocusMode();
    if (a === 'all') {
      spFocus = null;
      spApplyFocus();
      spLayoutSoon();
      return spBinderPaint();
    }
    if (a === 'menu') return spSideMenu(b);
    if (a === 'file') {
      const n = await wsMenu(
        b,
        [...files.keys()]
          .filter((x) => /\.final$/i.test(x))
          .sort()
          .map((x) => ({ v: x, t: x, ic: 'sp', on: x === spName })),
      );
      if (n && n !== spName) openFile(n);
      return;
    }
    if (a === 'sec') {
      const id = b.dataset.sec;
      if (spSecShut.has(id)) spSecShut.delete(id);
      else spSecShut.add(id);
      spSavePrefs();
      return spSidePaint(true);
    }
    if (a === 'tw') {
      return spToggleFold(b.closest('.spdoc').dataset.id);
    }
    if (a === 'more') {
      const row = b.closest('.spdoc');
      return spDocMenu(row.dataset.id, b);
    }
    if (a === 'smore') {
      return spSceneMenu(+b.closest('.spsc').dataset.b, b);
    }
    return;
  }
  const fl = e.target.closest('[data-file]');
  if (fl) {
    openFile(fl.dataset.file);
    return;
  }
  if (!spOn || !spDoc) return;
  const vv = e.target.closest('.spv');
  if (vv) {
    spSetView(vv.dataset.v);
    return;
  }
  const row = e.target.closest('.spdoc');
  if (row) {
    const id = row.dataset.id;
    if (id === '__all') {
      spFocus = null;
      spApplyFocus();
      spLayoutSoon();
      spSetView('write');
      spEl('spscroll').scrollTop = 0;
      spBinderPaint();
      return;
    }
    const now = Date.now();
    const fk = row.classList.contains('fold') && row.hasAttribute('aria-expanded');
    if (spLastDoc && spLastDoc.id === id && now - spLastDoc.t < 450) {
      spLastDoc = null;
      if (fk) spToggleFold(id);
      if (spCan() && id !== '_0') spRenameDoc(id);
      return;
    }
    spLastDoc = { id, t: now };
    if (fk) {
      spToggleFold(id);
      return;
    }
    spSetView('write');
    spOpenDoc(id);
    return;
  }
  const sc = e.target.closest('.spsc');
  if (sc) {
    spSetView('write');
    spGoto(+sc.dataset.b);
    return;
  }
}
function spToggleFocusMode() {
  spFocusMode = !spFocusMode;
  if (spFocusMode) {
    const c = spCurDoc();
    spFocus = spDocId(c);
  } else spFocus = null;
  spApplyFocus();
  spLayoutSoon();
  spSetView('write');
  spBinderPaint();
  if (spFocusMode) spEl('spscroll').scrollTop = 0;
}
async function spSideMenu(anchor) {
  const can = spCan();
  const v = await wsMenu(
    anchor,
    [
      { v: 'split', t: 'Split the document here', ic: 'split', disabled: !can },
      { v: 'scenes', t: 'One document per scene', ic: 'scenes', disabled: !can },
      { sep: 1 },
      { v: 'expand', t: 'Expand all', ic: 'chev' },
      { v: 'collapse', t: 'Collapse all folders', ic: 'chevr' },
    ],
    { right: true, w: 230 },
  );
  if (v === 'split') spSplitHere();
  else if (v === 'scenes') spSplitScenes();
  else if (v === 'expand') {
    spCollapsed.clear();
    spSavePrefs();
    spApplyFocus();
    spSidePaint(true);
  } else if (v === 'collapse') {
    for (const d of FL.docs(spDoc)) if (d.kids) spCollapsed.add(spDocId(d));
    spSavePrefs();
    spApplyFocus();
    spSidePaint(true);
  }
}
async function spDocMenu(id, anchor) {
  const l = FL.docs(spDoc),
    k = l.findIndex((x) => spDocId(x) === id),
    d = l[k];
  if (!d) return;
  const can = spCan(),
    real = !d.virtual && can;
  let sib = -1;
  for (let j = k - 1; j >= 0 && l[j].lv >= d.lv; j--)
    if (l[j].lv === d.lv) {
      sib = j;
      break;
    }
  const nextSib = l.find((x) => x.i === d.sub && x.lv === d.lv);
  const v = await wsMenu(
    anchor,
    [
      { v: 'open', t: 'Open', ic: 'docs' },
      { v: 'only', t: 'Edit only this', ic: 'eye' },
      { sep: 1 },
      { v: 'new', t: 'New document inside', ic: 'docadd', disabled: !can },
      { v: 'fold', t: 'New folder inside', ic: 'foldadd', disabled: !can },
      { sep: 1 },
      { v: 'rename', t: 'Rename', ic: 'pencil', k: 'F2', disabled: !real },
      { v: 'up', t: 'Move up', ic: 'moveup', disabled: !real || sib < 0 },
      { v: 'dn', t: 'Move down', ic: 'movedn', disabled: !real || !nextSib },
      {
        v: 'in',
        t: 'Move inside the one above',
        ic: 'indent',
        disabled: !real || k < 1 || l[k - 1].lv < d.lv,
      },
      { v: 'out', t: 'Move out', ic: 'outdent', disabled: !real || d.lv < 1 },
      {
        v: 'merge',
        t: 'Remove the divider (text joins the one above)',
        ic: 'merge',
        disabled: !real || k < 1,
      },
      { sep: 1 },
      { v: 'del', t: 'Delete', ic: 'trash', danger: true, disabled: !real },
    ],
    { w: 250 },
  );
  if (!v) return;
  if (v === 'open') {
    spSetView('write');
    spOpenDoc(id);
  } else if (v === 'only') {
    spFocusMode = true;
    spFocus = id;
    spApplyFocus();
    spLayoutSoon();
    spSetView('write');
    spEl('spscroll').scrollTop = 0;
    spBinderPaint();
  } else if (v === 'new') spNewDoc(false, id, true);
  else if (v === 'fold') spNewDoc(true, id, true);
  else if (v === 'rename') spRenameDoc(id);
  else if (v === 'del') spDeleteDoc(id, false);
  else if (v === 'merge') spDeleteDoc(id, true);
  else spDocStep(id, v);
}
async function spSceneMenu(i, anchor) {
  const can = spCan();
  const v = await wsMenu(
    anchor,
    [
      { v: 'go', t: 'Go to the scene', ic: 'right' },
      { sep: 1 },
      { v: 'up', t: 'Move scene up', ic: 'moveup', disabled: !can },
      { v: 'dn', t: 'Move scene down', ic: 'movedn', disabled: !can },
    ],
    { w: 210 },
  );
  if (v === 'go') {
    spSetView('write');
    spGoto(i);
  } else if (v === 'up' || v === 'dn') spMoveScene(i, v);
}
function spSideKey(e) {
  const row = e.target.closest && e.target.closest('#spside .spdoc');
  if (!row) return;
  const rows = [...document.querySelectorAll('#spside .spdoc')],
    k = rows.indexOf(row),
    id = row.dataset.id;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (e.altKey) {
      if (id !== '__all') spDocStep(id, 'dn');
    } else if (rows[k + 1]) rows[k + 1].focus();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (e.altKey) {
      if (id !== '__all') spDocStep(id, 'up');
    } else if (rows[k - 1]) rows[k - 1].focus();
  } else if (e.key === 'ArrowRight') {
    const t = row.querySelector('.sptw.shut');
    if (t) {
      e.preventDefault();
      spToggleFold(id);
    }
  } else if (e.key === 'ArrowLeft') {
    const t = row.querySelector('.sptw:not(.shut) svg');
    if (t) {
      e.preventDefault();
      spToggleFold(id);
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (id === '__all') {
      spFocus = null;
      spApplyFocus();
      spLayoutSoon();
      spSetView('write');
      spBinderPaint();
    } else {
      spSetView('write');
      spOpenDoc(id);
    }
  } else if (e.key === 'F2' && id !== '__all' && id !== '_0') {
    e.preventDefault();
    spRenameDoc(id);
  } else if (e.key === 'Delete' && id !== '__all' && id !== '_0') {
    e.preventDefault();
    spDeleteDoc(id, false);
  }
}
/* choices that open a menu inside the page instead of the browser's own drop-down */
const spSelHtml = (attrs, opts, val, dis) => {
  const cur = opts.find((o) => String(o.v) === String(val)) || opts[0];
  return (
    `<button type="button" class="spsel" ${attrs} data-opts="${esc(JSON.stringify(opts))}" data-val="${esc(cur.v)}"` +
    `${dis ? ' disabled' : ''}><span>${esc(cur.t)}</span>${wsIc('sel', 14)}` +
    `</button>`
  );
};
async function spSelClick(b) {
  if (b.disabled) return;
  const opts = JSON.parse(b.dataset.opts);
  const v = await wsMenu(
    b,
    opts.map((o) => ({ v: o.v, t: o.t, on: String(o.v) === b.dataset.val })),
    { w: b.offsetWidth },
  );
  if (v === undefined) return;
  b.dataset.val = v;
  const sp = b.querySelector('span');
  if (sp) sp.textContent = (opts.find((o) => String(o.v) === String(v)) || {}).t || '';
  spPanelInput({ dataset: b.dataset, value: v, type: 'select', checked: false }, true);
}
async function spTypeMenu(btn) {
  const r = spRange();
  if (!r || !spCan()) return;
  const cur = spDoc.blocks[r.a].t;
  const v = await wsMenu(
    btn,
    FL.TYPES.map((t, i) => ({ v: t, t: FL.LABEL[t], k: 'Ctrl+Shift+' + (i + 1), on: t === cur })),
    { w: 230 },
  );
  spDom.focus();
  if (v) spSetType(v);
}

function spSetView(v) {
  if (!spDoc && v !== 'write') return;
  spView = v;
  const w = v === 'write';
  spEl('spv').classList.toggle('vother', !w);
  spEl('spscroll').hidden = !w || !!spErr;
  spEl('sppanel').hidden = w && !spErr ? true : false;
  spEl('spinsp').hidden = !(w && spInsp && !spErr);
  if (spErr) {
    spShowError();
    return;
  }
  if (!w) spPanelPaint();
  else {
    spFit();
    spUpdateBar();
  }
  spBinderPaint();
  spStatusPaint();
}
function spShowError() {
  spEl('spscroll').hidden = true;
  const p = spEl('sppanel');
  p.hidden = false;
  spEl('spinsp').hidden = true;
  p.innerHTML =
    `<div class="spcard wide">` +
    `<h2>This file can't be shown as a screenplay</h2><p>${esc(spErr || '')}` +
    `</p>` +
    `<p class="spdim">Nothing has been changed. You can fix it in the text view` +
    (spFix
      ? ', or let the editor rewrite the file in its standard layout (the content ' + 'is kept)'
      : '') +
    `.</p><p><button class="primary" data-a="raw">Open the text view</button>` +
    (spFix && spCan() ? ' <button data-a="repair">Rewrite the file</button>' : '') +
    `</p></div>`;
}
function spHideError() {
  if (spView === 'write') {
    spEl('spscroll').hidden = false;
    spEl('sppanel').hidden = true;
  } else if (!spErr) {
    spPanelPaint();
  }
}
function spSetRaw(on) {
  spRaw = on;
  const pane = $('epane');
  pane.classList.toggle('spraw', on);
  let b = spEl('spback');
  if (on) {
    if (!b) {
      b = document.createElement('button');
      b.id = 'spback';
      b.className = 'primary';
      b.textContent = 'Screenplay view';
      pane.appendChild(b);
      b.onclick = () => {
        spSetRaw(false);
        if (spYT) {
          spRemote();
        }
      };
    }
    b.hidden = false;
    if (view) view.focus();
  } else if (b) b.hidden = true;
}
