/*
 * The writing view around the screenplay: the toolbar, the element menu, moving
 * scenes, and the binder of documents.
 */

const spStatuses = ['', 'Idea', 'Draft', 'Revising', 'Done'];
const spStatusOpts = spStatuses.map((x) => ({ v: x, t: x || 'None' }));
const spReEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function spViewHtml() {
  // a button of the bar; `label` is what a screen reader says
  const button = (act, icon, label, title, more = '') =>
      `<button class="spib" data-sp="${act}" title="${title}" aria-label="${label}"${more}>` +
      `${wsIc(icon, 18)}</button>`,
    // one with a word next to the icon
    named = (act, icon, name, title) =>
      `<button class="spib txt" data-sp="${act}" title="${title}">` +
      `${wsIc(icon, 18)}<span>${name}</span></button>`;
  const sep = '<span class="spsep"></span>',
    wideSep = '<span class="spsep sp-w"></span>', // (not on a narrow screen)
    space = '<span class="spgrow"></span>';
  const bar =
    `<span class="spvn" id="spvn"></span>${wideSep}` +
    `<button type="button" class="spelb" id="spel" data-sp="type" ` +
    `title="What the current paragraph is (Ctrl/Cmd+Shift+E)" aria-haspopup="menu">` +
    `<span id="spelt">Action</span>${wsIc('sel', 14)}</button>${wideSep}` +
    button('b', 'bold', 'Bold', 'Bold (Ctrl/Cmd+B)') +
    button('i', 'ital', 'Italic', 'Italic (Ctrl/Cmd+I)') +
    button('u', 'undl', 'Underline', 'Underline (Ctrl/Cmd+U)') +
    button(
      'hl',
      'mark',
      'Highlight',
      'Highlight (Ctrl/Cmd+Shift+H)',
      ' id="sphl" aria-haspopup="menu"',
    ) +
    wideSep +
    named('scene', 'sceneadd', 'Scene', 'Start a new scene after this one') +
    named(
      'dual',
      'dual',
      'Dual',
      'Dual dialogue: show this speech side by side with the one before it',
    ) +
    space +
    button('info', 'info', 'Scene info', 'Summary, status and number of this scene') +
    sep +
    button('undo', 'undo', 'Undo', 'Undo (Ctrl/Cmd+Z)') +
    button('redo', 'redo', 'Redo', 'Redo (Ctrl/Cmd+Shift+Z)') +
    sep +
    button('raw', 'code', 'Text view', 'See and edit the .final file as text');
  return `<div class="spbar">${bar}</div>
  <div class="spmain"><div class="spstage">
    <div class="spscroll" id="spscroll"><div class="spsheet">
      <div id="spdoc" contenteditable="true" spellcheck="true" role="textbox"
        aria-multiline="true" aria-label="Screenplay"></div>
    </div></div>
    <div class="sppanel" id="sppanel" hidden></div>
    <aside class="spinsp" id="spinsp" hidden></aside>
    <div class="spsugbox" id="spsug" hidden></div>
  </div></div>
  <div class="spstat">
    <span id="spstat"></span>${space}
    <span class="sphint">Enter: next element · Tab: change element · Shift+Enter: line break ·
      Ctrl/Cmd+Shift+E: element list</span>
  </div>`;
}
// Puts the writing view on the page, the first time a screenplay is opened.
function spBuild() {
  const v = spEl('spv');
  if (!v || v.firstChild) return;
  v.innerHTML = spViewHtml();
  spDom = spEl('spdoc');
  try {
    document.execCommand('styleWithCSS', false, false); // <b> and <i> instead of styles
  } catch {}
  const bar = v.querySelector('.spbar');
  bar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault(); // the cursor stays in the text
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sp]');
    if (b) spBarAct(b.dataset.sp);
  });
  spBindText();
  spBindSuggestions();
  for (const id of ['sppanel', 'spinsp']) spBindPanel(spEl(id));
  document.addEventListener('selectionchange', () => {
    if (spOn) spOnSel();
  });
  spRO = new ResizeObserver(() => spFit());
  spRO.observe(v);
  try {
    new ResizeObserver(() => spLayoutSoon()).observe(spDom);
  } catch {}
  spSideInit();
}
// typing, pasting and clicking in the script itself
function spBindText() {
  // saves the paragraphs from a to z as they are on the page
  const sync = (a, z) => {
    for (let i = a; i <= z; i++) if (spDom.children[i]) spSync(spDom.children[i]);
  };
  // the document whose heading was clicked
  const docAt = (e, sel) => {
    const head = e.target.closest && e.target.closest(sel);
    return head && spDoc && FL.docs(spDoc).find((d) => d.i === head._i);
  };
  spDom.addEventListener('keydown', spKey);
  spDom.addEventListener('beforeinput', spBefore);
  spDom.addEventListener('paste', spPaste);
  spDom.addEventListener('copy', (e) => spCopy(e, false));
  spDom.addEventListener('cut', (e) => spCopy(e, true));
  spDom.addEventListener('drop', (e) => e.preventDefault());
  // letters made with several keys (´ and then e)
  spDom.addEventListener('compositionstart', () => {
    spComp = true;
  });
  spDom.addEventListener('compositionend', () => {
    spComp = false;
    const r = spRange();
    if (r) sync(r.a, r.a);
  });
  spDom.addEventListener('input', () => {
    const r = spDoc && spRange();
    if (!r) return;
    sync(r.a, r.z);
    if (!spComp) spSugUpdate();
  });
  spDom.addEventListener('click', (e) => {
    const d = docAt(e, '.spdm.fold');
    if (d && d.kids) spToggleFold(spDocId(d));
  });
  spDom.addEventListener('dblclick', (e) => {
    const d = docAt(e, '.spdm');
    if (d && spCan()) spRenameDoc(spDocId(d));
  });
}
// the list of names and places that shows while you type
function spBindSuggestions() {
  const box = spEl('spsug');
  spDom.addEventListener('mousedown', () => spSugHide());
  spDom.addEventListener('blur', () =>
    setTimeout(() => {
      const now = document.activeElement;
      if (now !== spDom && !box.contains(now)) spSugHide();
    }, 120),
  );
  box.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const b = e.target.closest('button');
    if (b) spSugAccept(+b.dataset.i);
  });
}
// the views (characters, notes and so on) and the info about a scene
function spBindPanel(el) {
  el.addEventListener('input', (e) => spPanelInput(e.target, false));
  el.addEventListener('change', (e) => spPanelInput(e.target, true));
  el.addEventListener('click', (e) => {
    const list = e.target.closest('.spsel'),
      b = e.target.closest('[data-a]');
    if (list) spSelClick(list);
    else if (b) spPanelAct(b);
  });
}
function spBarAct(a) {
  if (!spDoc || spErr) return;
  if (a === 'toscript') return spSetView('write');
  if (a === 'type') return spTypeMenu(document.getElementById('spel'));
  if (a === 'undo') return spUndo();
  if (a === 'redo') return spRedo();
  if (a === 'raw') return spSetRaw(true);
  if (a === 'info') {
    spInsp = !spInsp;
    spEl('spinsp').hidden = !spInsp || spView !== 'write';
    if (spInsp) spInspPaint();
    return;
  }
  if (spView !== 'write' || !spCan()) return;
  if (a === 'hl') return spHighlightMenu(spEl('sphl'));
  if (a === 'b' || a === 'i' || a === 'u') {
    spDom.focus();
    document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[a]);
    return;
  }
  if (a === 'scene') {
    const cs = spCurScene(spCur),
      sc = FL.scenes(spDoc).find((s) => s.i === cs),
      at = sc ? sc.end : spDoc.blocks.length;
    if (spUM) spUM.stopCapturing();
    spSplice(at, 0, [{ t: 'scene', x: '' }]);
    spCaretTo(at, 0);
    return;
  }
  if (a === 'dual') {
    const ci = spDualOf(spCur);
    if (ci < 0) return;
    const prev = (() => {
      for (let k = ci - 1; k >= 0; k--) {
        if (spDoc.blocks[k].t === 'character') return true;
        if (spDoc.blocks[k].t !== 'paren' && spDoc.blocks[k].t !== 'dialogue') return false;
      }
      return false;
    })();
    const b = spDoc.blocks[ci];
    if (!b.dual && !prev) {
      toast('Dual dialogue needs another speech right before this one.');
      return;
    }
    const o = Object.assign({}, b);
    if (o.dual) delete o.dual;
    else o.dual = true;
    if (spUM) spUM.stopCapturing();
    spSplice(ci, 1, [o]);
    spUpdateBar();
  }
}
function spElementMenu() {
  const r = spRange();
  if (!r) return;
  spSug = {
    items: FL.TYPES.map((t, i) => i + 1 + '  ' + FL.LABEL[t]),
    sel: FL.TYPES.indexOf(spDoc.blocks[r.a].t),
    b: r.a,
    kind: 'type',
  };
  spSugPaint();
}
function spGoto(b, off) {
  spSetView('write');
  const el = spDom.children[b];
  if (!el) return;
  spDom.focus({ preventScroll: true });
  const sc = spEl('spscroll');
  sc.scrollTop +=
    el.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight / 3;
  spCaretTo(b, off == null ? FL.plain(spDoc.blocks[b].x).length : off);
}
function spMoveScene(i, dir) {
  if (!spCan()) return;
  const sc = FL.scenes(spDoc),
    k = sc.findIndex((s) => s.i === i);
  if (k < 0) return;
  const s = sc[k],
    o = dir === 'up' ? sc[k - 1] : sc[k + 1];
  if (!o) return;
  const len = s.end - s.i,
    recs = spDoc.blocks.slice(s.i, s.end),
    at = dir === 'up' ? o.i : o.end - len;
  if (spUM) spUM.stopCapturing();
  spTx(() => {
    spBDel(s.i, len);
    spBIns(at, recs);
  });
  const st = spEl('spscroll').scrollTop;
  spRenderAll();
  spEl('spscroll').scrollTop = st;
  spSoon();
  spPanelSoon();
}
/* ----- the binder of documents ----- */
const spDocId = (d) => (d.virtual ? '_0' : d.id);
function spFocusRange() {
  if (!spFocus || !spDoc) return null;
  const d = FL.docs(spDoc).find((x) => spDocId(x) === spFocus);
  return d ? [d.i, d.sub] : null;
}
function spFoldRanges() {
  const out = [];
  if (!spDoc) return out;
  for (const d of FL.docs(spDoc))
    if (d.folder && !d.virtual && d.kids && spCollapsed.has(spDocId(d))) out.push([d.i + 1, d.sub]);
  return out;
}
function spApplyFocus() {
  if (!spDom || !spDoc) return;
  const r = spFocusRange();
  if (spFocus && !r) spFocus = null;
  const fr = r ? [] : spFoldRanges();
  if (!r && !fr.length && !spDom._hid && !spDom.querySelector(':scope>.spdm.fold.shut')) return;
  spDom._hid = !!r || fr.length > 0;
  const kids = spDom.children;
  for (let k = 0; k < kids.length; k++) {
    const h = r ? k < r[0] || k >= r[1] : fr.some((x) => k >= x[0] && k < x[1]);
    if (kids[k].classList.contains('hid') !== h) kids[k].classList.toggle('hid', h);
    if (kids[k].classList.contains('fold')) {
      const s = fr.some((x) => x[0] === k + 1);
      if (kids[k].classList.contains('shut') !== s) kids[k].classList.toggle('shut', s);
    }
  }
  spLayoutSoon();
}
/* a folder is only a heading for the documents inside it, so it never holds text of its own. Text
   that ended up under one (old files, a removed divider) moves into a document of its own, or goes
   if it is empty */
function spFixFolders() {
  if (!spDoc || !spYT || !spCan()) return false;
  const bl = spDoc.blocks,
    fs = FL.docs(spDoc).filter((d) => d.folder && !d.virtual && d.end > d.i + 1);
  if (!fs.length) return false;
  spTx(() => {
    for (let k = fs.length - 1; k >= 0; k--) {
      const d = fs[k],
        own = bl.slice(d.i + 1, d.end);
      if (own.every((b) => b.t !== 'doc' && !String(FL.plain(b.x) || '').trim()))
        spBDel(d.i + 1, own.length);
      else spBIns(d.i + 1, [{ t: 'doc', x: '', ti: 'Text', lv: d.lv + 1, id: FL.newId() }]);
    }
  });
  return true;
}
function spToggleFold(id) {
  if (spCollapsed.has(id)) spCollapsed.delete(id);
  else spCollapsed.add(id);
  spSavePrefs();
  spApplyFocus();
  spLayoutSoon();
  if (typeof spSidePaint === 'function') spSidePaint(true);
}
function spCurDoc() {
  const l = FL.docs(spDoc);
  let c = l[0];
  for (const d of l) if (d.i <= spCur) c = d;
  return c;
}
function spRedrawDocs(keepScroll) {
  const st = spEl('spscroll').scrollTop;
  spRenderAll();
  if (keepScroll) spEl('spscroll').scrollTop = st;
  spSoon();
  spPanelSoon();
  spBinderPaint();
}
function spApplyPlan(p) {
  if (!p || !spCan()) return false;
  if (spUM) spUM.stopCapturing();
  spTx(() => {
    spBDel(p.from, p.len);
    spBIns(p.at, p.recs);
  });
  spRedrawDocs(true);
  return true;
}
async function spNewDoc(folder, targetId, inside) {
  if (!spCan() || !spDoc) return;
  const list = FL.docs(spDoc),
    cur = (targetId && list.find((x) => spDocId(x) === targetId)) || spCurDoc(),
    n = list.length;
  const v = await askText(folder ? 'New folder' : 'New document', {
    value: (folder ? 'Folder ' : 'Document ') + n,
    ok: 'Create',
    label: folder
      ? 'A folder holds other documents. It has no text of its own.'
      : 'It is added after the one you are in.',
  });
  if (!v || !v.trim()) return;
  const lv = inside ? cur.lv + 1 : cur.folder && !cur.virtual ? cur.lv + 1 : cur.lv;
  const m = { t: 'doc', x: '', ti: v.trim().slice(0, 80), lv, id: FL.newId() };
  if (folder) m.f = 1;
  const add = folder ? [m] : [m, { t: 'action', x: '' }];
  if (spUM) spUM.stopCapturing();
  spTx(() => {
    if (cur.virtual) {
      spBIns(0, [{ t: 'doc', x: '', ti: 'Beginning', lv: 0, id: FL.newId() }]);
      spBIns(cur.end + 1, add);
    } else spBIns(cur.sub, add);
  });
  spFocus = null;
  spRedrawDocs(true);
  if (!folder) spOpenDoc(m.id);
}
function spOpenDoc(id) {
  const d = FL.docs(spDoc).find((x) => spDocId(x) === id);
  if (!d) return;
  if (spFocusMode) {
    spFocus = id;
    spApplyFocus();
    spEl('spscroll').scrollTop = 0;
    spBinderPaint();
    const k = Math.min(d.i + (d.virtual ? 0 : 1), spDoc.blocks.length - 1);
    spCaretTo(k, 0);
    return;
  }
  const k = Math.min(d.i + (d.virtual ? 0 : 1), spDoc.blocks.length - 1);
  spGoto(k, 0);
}
function spSplitHere() {
  if (!spCan() || !spDoc) return;
  const r = spRange();
  const at = r ? r.a : spCur;
  if (spUM) spUM.stopCapturing();
  const cur = spCurDoc();
  const ins = [];
  if (cur.virtual && !spDoc.blocks.some((b) => b.t === 'doc'))
    ins.push([0, { t: 'doc', x: '', ti: 'Beginning', lv: 0, id: FL.newId() }]);
  const n = FL.docs(spDoc).length + ins.length;
  ins.push([
    at + (ins.length ? 0 : 0),
    { t: 'doc', x: '', ti: 'Document ' + n, lv: cur.lv, id: FL.newId() },
  ]);
  spTx(() => {
    let sh = 0;
    for (const [k, m] of ins) {
      spBIns(k + sh, [m]);
      sh++;
    }
  });
  spRedrawDocs(true);
  const m = spDoc.blocks.find((b, k) => b.t === 'doc' && k > 0 && b.ti === 'Document ' + n);
  if (m) spRenameDoc(m.id);
}
async function spSplitScenes() {
  if (!spCan() || !spDoc) return;
  const sc = FL.scenes(spDoc);
  if (!sc.length) return toast('There are no scenes to split');
  if (
    !(await askConfirm(
      'One document per scene?',
      'Every scene heading gets its own document, named after the heading. The script itself does not change.',
      { ok: 'Split' },
    ))
  )
    return;
  if (spUM) spUM.stopCapturing();
  const bl = spDoc.blocks,
    cur = FL.docs(spDoc);
  spTx(() => {
    let sh = 0;
    for (const s of sc) {
      const at = s.i + sh;
      if (at > 0 && bl[at - 1].t === 'doc') continue;
      const lv = (() => {
        let l = 0;
        for (const d of cur) if (d.i <= s.i) l = d.lv;
        return l;
      })();
      spBIns(at, [{ t: 'doc', x: '', ti: s.title.slice(0, 80), lv, id: FL.newId() }]);
      sh++;
    }
  });
  spFocus = null;
  spRedrawDocs(true);
}
async function spRenameDoc(id) {
  const l = FL.docs(spDoc),
    d = l.find((x) => spDocId(x) === id);
  if (!d || d.virtual || !spCan()) return;
  const v = await askText('Rename', { value: d.title, ok: 'Rename' });
  if (!v || !v.trim()) return;
  const b = spDoc.blocks[d.i];
  spTx(() => spBSet(d.i, Object.assign({}, b, { ti: v.trim().slice(0, 80) })));
  const el = spDom.children[d.i];
  if (el) spPaint(el, spDoc.blocks[d.i], d.i);
  spBinderPaint();
}
async function spDeleteDoc(id, merge) {
  const l = FL.docs(spDoc),
    d = l.find((x) => spDocId(x) === id);
  if (!d || d.virtual || !spCan()) return;
  if (merge) {
    if (spUM) spUM.stopCapturing();
    spTx(() => spBDel(d.i, 1));
    spFocus = null;
    spRedrawDocs(true);
    return;
  }
  let w = 0;
  for (const x of l) if (x.i >= d.i && x.i < d.sub) w += x.words;
  if (
    w > 0 &&
    !(await askConfirm(
      'Delete "' + d.title + '"?',
      (d.kids ? 'It and everything in it ' : 'It ') +
        '(about ' +
        w +
        ' words) is deleted. You can undo this with Ctrl/Cmd+Z.',
      { ok: 'Delete', danger: true },
    ))
  )
    return;
  if (spUM) spUM.stopCapturing();
  const len = d.sub - d.i,
    left = spDoc.blocks.length - len;
  spTx(() => {
    spBDel(d.i, len);
    if (left <= 0) spBIns(0, [{ t: 'action', x: '' }]);
  });
  spFocus = null;
  spRedrawDocs(true);
}
function spDocStep(id, act) {
  const l = FL.docs(spDoc),
    k = l.findIndex((x) => spDocId(x) === id),
    d = l[k];
  if (!d || d.virtual) return;
  let plan = null;
  if (act === 'up') {
    let j = k - 1;
    while (j >= 0 && l[j].lv > d.lv) j--;
    if (j >= 0 && l[j].lv === d.lv)
      plan = FL.planMove(spDoc, d.i, l[j].virtual ? l[j].end : l[j].i, d.lv);
  } else if (act === 'dn') {
    const s = l.find((x) => x.i === d.sub && x.lv === d.lv);
    if (s) plan = FL.planMove(spDoc, d.i, s.sub, d.lv);
  } else if (act === 'in') {
    const p = l[k - 1];
    if (p && p.lv >= d.lv) plan = FL.planRelevel(spDoc, d.i, 1);
  } else if (act === 'out') {
    if (d.lv > 0) {
      let j = k - 1;
      while (j >= 0 && l[j].lv >= d.lv) j--;
      if (j >= 0) plan = FL.planMove(spDoc, d.i, l[j].sub, d.lv - 1);
    }
  }
  if (!plan) return toast('It cannot move that way');
  spApplyPlan(plan);
}
function spDocDrop(fromId, toId, zone) {
  const l = FL.docs(spDoc),
    d = l.find((x) => spDocId(x) === fromId),
    t = l.find((x) => spDocId(x) === toId);
  if (!d || !t || d.virtual || d === t) return;
  if (t.i >= d.i && t.i < d.sub) return toast('A document cannot go inside itself');
  let plan;
  if (zone === 'in') plan = FL.planMove(spDoc, d.i, t.sub, t.lv + 1);
  else if (zone === 'after') plan = FL.planMove(spDoc, d.i, t.sub, t.lv);
  else plan = t.virtual ? FL.planMove(spDoc, d.i, t.end, t.lv) : FL.planMove(spDoc, d.i, t.i, t.lv);
  if (!plan) return;
  if (t.virtual && zone !== 'after' && zone !== 'in') plan = FL.planMove(spDoc, d.i, t.end, 0);
  spApplyPlan(plan);
}
