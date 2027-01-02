/*
 * The screenplay editor: the file as lines (every edit touches only the lines it
 * changes, so two people writing at once merge cleanly), blocks to the page and
 * back, the caret, typing, the keyboard, the highlighter, changes from other
 * people and undo, smart type (names, places, times and transitions while you
 * write), and the status line.
 */

function spReload() {
  const r = FL.read(spYT.toString());
  if (!r.ok) {
    spErr = r.error;
    spFix = r.doc || null;
    spDoc = null;
    spReg = null;
    spTop = null;
    return false;
  }
  spDoc = r.doc;
  spLines = r.lines;
  spReg = r.reg;
  spTop = r.top;
  spErr = null;
  spFix = null;
  return true;
}
const spOff = (i) => {
  let n = 0;
  for (let k = 0; k < i; k++) n += spLines[k].length + 1;
  return n;
};
function spLnSet(i, t) {
  const old = spLines[i];
  if (old === t) return;
  const m = Math.min(old.length, t.length);
  let a = 0;
  while (a < m && old.charCodeAt(a) === t.charCodeAt(a)) a++;
  let z = 0;
  while (z < m - a && old.charCodeAt(old.length - 1 - z) === t.charCodeAt(t.length - 1 - z)) z++;
  const base = spOff(i) + a,
    del = old.length - a - z,
    ins = t.slice(a, t.length - z);
  if (del > 0) spYT.delete(base, del);
  if (ins) spYT.insert(base, ins);
  spLines[i] = t;
}
function spLnIns(i, arr) {
  spYT.insert(spOff(i), arr.join('\n') + '\n');
  spLines.splice(i, 0, ...arr);
}
function spLnDel(i, n) {
  const a = spOff(i),
    z = spOff(i + n);
  spYT.delete(a, z - a);
  spLines.splice(i, n);
}
const spBL = (b) => spReg.blocks.head + 1 + b;
const spTx = (fn) => spYT.doc.transact(fn, SP_ORI);
function spBSet(b, rec) {
  spDoc.blocks[b] = rec;
  spLnSet(spBL(b), FL.blockLine(rec));
}
function spBIns(b, recs) {
  spDoc.blocks.splice(b, 0, ...recs);
  spLnIns(spBL(b), recs.map(FL.blockLine));
  spReg.blocks.count += recs.length;
}
function spBDel(b, n) {
  spDoc.blocks.splice(b, n);
  spLnDel(spBL(b), n);
  spReg.blocks.count -= n;
}
function spRescan() {
  const sc = FL.scan(spLines);
  if (sc) {
    spReg = sc.reg;
    spTop = sc.top;
  }
}
function spRSet(k, i, rec) {
  spDoc[k][i] = rec;
  spLnSet(spReg[k].head + 1 + i, FL.recLine(rec));
}
function spRIns(k, i, rec) {
  spDoc[k].splice(i, 0, rec);
  spLnIns(spReg[k].head + 1 + i, [FL.recLine(rec)]);
  spRescan();
}
function spRDel(k, i) {
  spDoc[k].splice(i, 1);
  spLnDel(spReg[k].head + 1 + i, 1);
  spRescan();
}
function spTopSet(k, v) {
  spDoc[k] = v;
  spLnSet(spTop[k], ' "' + k + '": ' + JSON.stringify(v) + ',');
}

/* ----- blocks <-> the page ----- */
const spRunsHtml = (runs) => {
  let h = '',
    last = '';
  for (const r of runs) {
    let x = esc(r.t).replace(/\n/g, '<br>');
    if (r.u) x = '<u>' + x + '</u>';
    if (r.i) x = '<i>' + x + '</i>';
    if (r.b) x = '<b>' + x + '</b>';
    if (r.h) x = '<mark data-h="' + r.h + '">' + x + '</mark>';
    h += x;
    last = r.t;
  }
  return /\n$/.test(last) ? h + '<br>' : h;
};
function spPaint(el, b, i) {
  if (b.t === 'doc') {
    el.dataset.t = 'doc';
    el._i = i;
    el.contentEditable = 'false';
    el.className = 'spb spdm' + (b.f ? ' fold' : '');
    el._k = '';
    el.innerHTML =
      '<span class="spdl">' +
      (b.f ? '<i class="spfc">' + wsIc('chevr', 13) + '</i>' : '') +
      wsIc(b.f ? 'folder' : 'docs', 15) +
      '<b>' +
      esc(b.ti || 'Untitled') +
      '</b></span>';
    el._s = FL.blockLine(b);
    return;
  }
  if (el.contentEditable === 'false') {
    el.removeAttribute('contenteditable');
    el.className = 'spb';
    el.style.removeProperty('--b');
    el.style.removeProperty('--t');
  }
  el.dataset.t = b.t;
  el._i = i;
  el.dataset.ph = FL.LABEL[b.t];
  if (b.n) el.dataset.n = b.n;
  else delete el.dataset.n;
  el.innerHTML = spRunsHtml(FL.parseRuns(b.x));
  el._s = FL.blockLine(b);
}
/* every document is a sheet of its own: the sheets are drawn behind the text from where the
   document dividers sit */
let spLayT = 0;
function spLayoutSoon() {
  if (spLayT) return;
  spLayT = requestAnimationFrame(() => {
    spLayT = 0;
    spLayout();
  });
}
function spLayout() {
  if (!spOn || !spDom || !spDom.isConnected) return;
  const sheet = spDom.parentNode;
  let layer = document.getElementById('spsheets');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'spsheets';
    layer.setAttribute('aria-hidden', 'true');
    sheet.insertBefore(layer, sheet.firstChild);
  }
  const em = parseFloat(getComputedStyle(spDom).fontSize) || 16,
    vis = (e) => e && !e.classList.contains('hid');
  const ms = [...spDom.querySelectorAll(':scope>.spdm:not(.hid)')];
  let firstVis = spDom.firstElementChild;
  while (firstVis && !vis(firstVis)) firstVis = firstVis.nextElementSibling;
  for (const m of ms) {
    const p = m.previousElementSibling,
      n = m.nextElementSibling;
    const first = m === firstVis,
      hasB = !!(vis(p) && p.dataset.t !== 'doc'),
      hasT = !!(vis(n) && n.dataset.t !== 'doc'),
      k = (first ? 'f' : '') + (hasB ? 'b' : '') + (hasT ? 't' : '');
    if (m._k !== k) {
      m._k = k;
      m.classList.toggle('first', first);
      m.style.setProperty('--b', hasB ? 1 : 0);
      m.style.setProperty('--t', hasT ? 1 : 0);
      m._hb = hasB;
      m._ht = hasT;
      m._f = first;
    }
  }
  const papers = [];
  let ps = firstVis && firstVis.dataset.t !== 'doc' ? 0 : null;
  for (const m of ms) {
    if (ps != null) {
      papers.push([ps, m.offsetTop + (m._hb ? 8 * em : 0)]);
      ps = null;
    }
    if (m._ht) ps = m._f ? 0 : m.offsetTop + m.offsetHeight - 6 * em;
  }
  if (ps != null) papers.push([ps, spDom.offsetHeight]);
  while (layer.children.length > papers.length) layer.lastChild.remove();
  while (layer.children.length < papers.length) {
    const d = document.createElement('div');
    d.className = 'sppaper';
    layer.appendChild(d);
  }
  papers.forEach(([a, b], k) => {
    const d = layer.children[k];
    d.style.top = Math.round(a) + 'px';
    d.style.height = Math.max(0, Math.round(b - a)) + 'px';
  });
}
function spMake(b, i) {
  const el = document.createElement('div');
  el.className = 'spb';
  spPaint(el, b, i);
  return el;
}
function spMarkDual() {
  const bl = spDoc.blocks,
    kids = spDom.children;
  let on = false;
  for (let i = 0; i < bl.length; i++) {
    const b = bl[i],
      el = kids[i];
    if (!el) continue;
    if (b.t === 'character') on = !!b.dual;
    else if (b.t !== 'paren' && b.t !== 'dialogue') on = false;
    el.classList.toggle('dual', on);
  }
}
function spRenderAll() {
  const frag = document.createDocumentFragment();
  spDoc.blocks.forEach((b, i) => frag.appendChild(spMake(b, i)));
  spDom.replaceChildren(frag);
  spMarkDual();
  spSheetClasses();
  spApplyFocus();
  spLayoutSoon();
}
function spSheetClasses() {
  const s = spDoc.settings,
    sh = spDom.parentNode;
  sh.classList.toggle('nums', !!s.sceneNumbers);
  sh.classList.toggle('boldscene', !!s.boldScenes);
  sh.classList.toggle('sp1', +s.sceneSpacing === 1);
}
/* replace blocks [start,start+delN) with the model's blocks [start,start+count) */
function spPatch(start, delN, count) {
  const kids = spDom.children,
    ref = kids[start + delN] || null;
  for (let k = 0; k < delN; k++) spDom.removeChild(kids[start]);
  const frag = document.createDocumentFragment();
  for (let k = 0; k < count; k++) frag.appendChild(spMake(spDoc.blocks[start + k], start + k));
  spDom.insertBefore(frag, ref);
  if (count !== delN) for (let k = start + count; k < kids.length; k++) kids[k]._i = k;
  spMarkDual();
  spApplyFocus();
  spLayoutSoon();
  spUpdateBar();
  spSoon();
}
function spSplice(start, delN, recs) {
  const old = spDoc.blocks.slice(start, start + delN),
    k = Math.min(delN, recs.length);
  spTx(() => {
    for (let i = 0; i < k; i++)
      if (JSON.stringify(old[i]) !== JSON.stringify(recs[i])) spBSet(start + i, recs[i]);
    if (delN > k) spBDel(start + k, delN - k);
    else if (recs.length > k) spBIns(start + k, recs.slice(k));
  });
  spPatch(start, delN, recs.length);
}
/* the formatting in a block, read back from the page (bold/italic/underline/highlight) */
function spRunsFromEl(el) {
  const runs = [];
  const walk = (n, st) => {
    if (n.nodeType === 3) {
      const t = n.data.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ');
      if (t) runs.push({ t, b: st.b, i: st.i, u: st.u, h: st.h });
      return;
    }
    if (n.nodeType !== 1) return;
    if (n.nodeName === 'BR') {
      runs.push({ t: '\n', b: st.b, i: st.i, u: st.u, h: st.h });
      return;
    }
    let s = st;
    const g = n.nodeName,
      css = n.style || {};
    if (g === 'B' || g === 'STRONG' || css.fontWeight === 'bold' || +css.fontWeight >= 600)
      s = Object.assign({}, s, { b: true });
    if (g === 'I' || g === 'EM' || css.fontStyle === 'italic')
      s = Object.assign({}, s, { i: true });
    if (g === 'U' || /underline/.test(css.textDecoration || css.textDecorationLine || ''))
      s = Object.assign({}, s, { u: true });
    // a highlight is a <mark>; after deleting highlighted text the browser may type on in a <span>
    // with its colour
    const h = g === 'MARK' ? n.dataset.h || 'y' : SP_HL_OF_BG[css.backgroundColor];
    if (h) s = Object.assign({}, s, { h });
    for (const c of n.childNodes) walk(c, s);
  };
  walk(el, { b: false, i: false, u: false, h: '' });
  // the browser keeps one extra <br> at the end of a block so the caret can sit on the last line:
  // it is not part of the text
  let d = el;
  while (d.lastChild) d = d.lastChild;
  if (d.nodeName === 'BR' && runs.length && runs[runs.length - 1].t === '\n') {
    runs[runs.length - 1].t = '';
  }
  return FL.normRuns(runs);
}

/* ----- the caret ----- */
function spBlockOf(node) {
  while (node && node !== spDom) {
    if (node.nodeType === 1 && node.classList && node.classList.contains('spb')) return node;
    node = node.parentNode;
  }
  return null;
}
function spLen(n) {
  if (n.nodeType === 3) return n.data.replace(/[\u200b\ufeff]/g, '').length;
  if (n.nodeName === 'BR') return 1;
  let t = 0;
  for (const c of n.childNodes) t += spLen(c);
  return t;
}
function spOffset(el, node, off) {
  let n = 0,
    done = false;
  const walk = (x) => {
    if (done) return;
    if (x === node) {
      if (x.nodeType === 3) n += off;
      else for (let k = 0; k < off && k < x.childNodes.length; k++) n += spLen(x.childNodes[k]);
      done = true;
      return;
    }
    if (x.nodeType === 3) {
      n += spLen(x);
      return;
    }
    if (x.nodeName === 'BR') {
      n += 1;
      return;
    }
    for (const c of x.childNodes) {
      walk(c);
      if (done) return;
    }
  };
  walk(el);
  return n;
}
function spPoint(el, off) {
  let n = 0;
  const walk = (x) => {
    if (x.nodeType === 3) {
      const l = spLen(x);
      if (off <= n + l) return { node: x, offset: Math.max(0, off - n) };
      n += l;
      return null;
    }
    if (x.nodeName === 'BR') {
      if (off <= n) {
        const p = x.parentNode;
        return { node: p, offset: Array.prototype.indexOf.call(p.childNodes, x) };
      }
      n += 1;
      return null;
    }
    for (const c of x.childNodes) {
      const r = walk(c);
      if (r) return r;
    }
    return null;
  };
  return walk(el) || { node: el, offset: el.childNodes.length };
}
function spCaretTo(b, off) {
  const el = spDom.children[Math.max(0, Math.min(b, spDom.children.length - 1))];
  if (!el) return;
  if (document.activeElement !== spDom) spDom.focus({ preventScroll: true });
  const p = spPoint(el, off || 0),
    r = document.createRange();
  r.setStart(p.node, p.offset);
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  const sc = spEl('spscroll'),
    bb = el.getBoundingClientRect(),
    sb = sc.getBoundingClientRect();
  if (bb.top < sb.top + 20 || bb.bottom > sb.bottom - 30)
    sc.scrollTop += bb.top - sb.top - sb.height / 3;
}
function spRange() {
  const s = getSelection();
  if (!s || !s.rangeCount || !spDom) return null;
  const r = s.getRangeAt(0);
  if (!spDom.contains(r.startContainer) || !spDom.contains(r.endContainer)) return null;
  const n = spDom.children.length;
  const at = (node, off, end) => {
    if (node === spDom) {
      const k = end ? Math.max(0, off - 1) : Math.min(off, n - 1),
        el = spDom.children[k];
      return { i: k, o: end ? (el ? spLen(el) : 0) : 0 };
    }
    const el = spBlockOf(node);
    return el ? { i: el._i, o: spOffset(el, node, off) } : null;
  };
  const a = at(r.startContainer, r.startOffset, false),
    z = at(r.endContainer, r.endOffset, true);
  if (!a || !z) return null;
  return { a: a.i, ao: a.o, z: z.i, zo: z.o, collapsed: r.collapsed };
}
const spRunsOf = (i) => FL.parseRuns(spDoc.blocks[i].x);

/* ----- typing, Enter, Tab, deleting ----- */
function spSync(el) {
  const i = el._i,
    b = spDoc && spDoc.blocks[i];
  if (!b || !spCan()) return;
  const x = FL.stringifyRuns(spRunsFromEl(el));
  if (x === b.x) return;
  const rec = Object.assign({}, b, { x });
  spTx(() => spBSet(i, rec));
  el._s = FL.blockLine(rec);
  if (
    rec.t === 'action' &&
    FL.plain(x).length <= 8 &&
    /^(INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]/.test(FL.plain(x))
  ) {
    spTx(() => spBSet(i, Object.assign({}, rec, { t: 'scene' })));
    el.dataset.t = 'scene';
    el.dataset.ph = FL.LABEL.scene;
    el._s = FL.blockLine(spDoc.blocks[i]);
    spUpdateBar();
  }
  spSoon();
}
function spEnter() {
  const r = spRange();
  if (!r || !spCan()) return;
  if (!r.collapsed && r.a !== r.z) {
    spDelSel(r);
    return spEnter();
  }
  if (spUM) spUM.stopCapturing();
  const i = r.a,
    b = spDoc.blocks[i],
    runs = FL.parseRuns(b.x),
    len = FL.runsLen(runs),
    off = Math.min(r.ao, len),
    txt = runs.map((x) => x.t).join(''),
    tail = txt.slice(off);
  if (len === 0 || (b.t === 'paren' && /^\(\)$/.test(txt))) {
    spSetType(FL.EMPTY[b.t], i, i);
    return;
  }
  if (off >= len || (b.t === 'paren' && /^\)?$/.test(tail))) {
    spSplice(i + 1, 0, [{ t: FL.NEXT[b.t], x: '' }]);
    spCaretTo(i + 1, 0);
    return;
  }
  if (off <= 0) {
    spSplice(i, 0, [{ t: /^(scene|transition|center)$/.test(b.t) ? 'action' : b.t, x: '' }]);
    spCaretTo(i + 1, 0);
    return;
  }
  const [head, rest] = FL.splitAt(b.x, off),
    t2 = b.t === 'action' || b.t === 'dialogue' ? b.t : FL.NEXT[b.t];
  spSplice(i, 1, [Object.assign({}, b, { x: head }), { t: t2, x: rest }]);
  spCaretTo(i + 1, 0);
}
const spTabNext = {
  scene: 'action',
  action: 'character',
  character: 'paren',
  paren: 'dialogue',
  dialogue: 'paren',
  transition: 'scene',
  center: 'action',
};
function spTab(back) {
  const r = spRange();
  if (!r || !spCan()) return;
  if (!r.collapsed && r.a !== r.z) return;
  const i = r.a,
    b = spDoc.blocks[i],
    len = FL.runsLen(spRunsOf(i));
  if (len === 0 || (b.t === 'paren' && /^\(\)$/.test(FL.plain(b.x)))) {
    const c = FL.CYCLE,
      k = Math.max(0, c.indexOf(b.t)),
      n = c.length;
    spSetType(c[(k + (back ? n - 1 : 1)) % n], i, i);
    return;
  }
  if (back || r.ao < len) return;
  if (spUM) spUM.stopCapturing();
  spSplice(i + 1, 0, [
    { t: spTabNext[b.t] || 'action', x: spTabNext[b.t] === 'paren' ? '()' : '' },
  ]);
  spCaretTo(i + 1, spTabNext[b.t] === 'paren' ? 1 : 0);
}
function spSetType(t, a, z) {
  if (!spCan() || !FL.isType(t)) return;
  const r = spRange();
  if (a == null) {
    if (!r) return;
    a = r.a;
    z = r.z;
  }
  const keep = r && r.a === a ? r.ao : 0;
  if (spUM) spUM.stopCapturing();
  const recs = [];
  for (let i = a; i <= z; i++) {
    const b = spDoc.blocks[i];
    if (b.t === 'doc') {
      recs.push(b);
      continue;
    }
    const o = Object.assign({}, b, { t });
    let x = b.x;
    const pl = FL.plain(x).trim();
    if (t === 'paren' && b.t !== 'paren') x = pl ? '(' + pl + ')' : '()';
    else if (b.t === 'paren' && t !== 'paren') x = pl.replace(/^\(\s*/, '').replace(/\s*\)$/, '');
    o.x = x;
    if (t !== 'character') delete o.dual;
    recs.push(o);
  }
  spSplice(a, z - a + 1, recs);
  const nl = FL.plain(recs[0].x).length;
  spCaretTo(a, t === 'paren' && !FL.plain(recs[0].x).replace(/[()]/g, '') ? 1 : Math.min(keep, nl));
  spUpdateBar();
}
function spDelSel(r) {
  if (!spCan()) return;
  if (spUM) spUM.stopCapturing();
  const A = spRunsOf(r.a),
    Z = spRunsOf(r.z),
    b = spDoc.blocks[r.a];
  const x = FL.stringifyRuns(FL.runsConcat(FL.runsSlice(A, 0, r.ao), FL.runsSlice(Z, r.zo)));
  const keepM = spDoc.blocks.slice(r.a + 1, r.z + 1).filter((q) => q.t === 'doc');
  spSplice(r.a, r.z - r.a + 1, [Object.assign({}, b, { x }), ...keepM]);
  spCaretTo(r.a, r.ao);
}
function spBackspace(i) {
  const bl = spDoc.blocks,
    b = bl[i],
    p = bl[i - 1],
    bn = FL.runsLen(spRunsOf(i)),
    pn = FL.runsLen(spRunsOf(i - 1));
  if (spUM) spUM.stopCapturing();
  if (p.t === 'doc') {
    if (bn === 0 && i + 1 < bl.length && bl[i + 1].t !== 'doc') {
      spSplice(i, 1, []);
      spCaretTo(i, 0);
    }
    return;
  }
  if (bn === 0) {
    spSplice(i, 1, []);
    spCaretTo(i - 1, pn);
    return;
  }
  if (pn === 0) {
    spSplice(i - 1, 1, []);
    spCaretTo(i - 1, 0);
    return;
  }
  const m = Object.assign({}, p, {
    x: FL.stringifyRuns(FL.runsConcat(spRunsOf(i - 1), spRunsOf(i))),
  });
  spSplice(i - 1, 2, [m]);
  spCaretTo(i - 1, pn);
}
function spDelFwd(i) {
  const bl = spDoc.blocks;
  if (i >= bl.length - 1) return;
  const bn = FL.runsLen(spRunsOf(i));
  if (spUM) spUM.stopCapturing();
  if (bl[i + 1].t === 'doc') {
    if (bn === 0 && i > 0 && bl[i - 1].t !== 'doc') {
      spSplice(i, 1, []);
      spCaretTo(i - 1, FL.runsLen(spRunsOf(i - 1)));
    }
    return;
  }
  if (bn === 0) {
    spSplice(i, 1, []);
    spCaretTo(i, 0);
    return;
  }
  const m = Object.assign({}, bl[i], {
    x: FL.stringifyRuns(FL.runsConcat(spRunsOf(i), spRunsOf(i + 1))),
  });
  spSplice(i, 2, [m]);
  spCaretTo(i, bn);
}
function spInsertText(t) {
  if (t) document.execCommand('insertText', false, t);
}
/* paste: the editor's own copies keep their element types; plain text with several paragraphs is
   read as Fountain */
function spPasteBlocks(blocks) {
  blocks = blocks.filter((q) => q.t !== 'doc');
  if (!blocks.length || !spCan()) return;
  const r = spRange();
  if (!r) return;
  if (!r.collapsed && r.a !== r.z) {
    spDelSel(r);
  }
  const r2 = spRange() || r,
    i = r2.a,
    b = spDoc.blocks[i],
    len = FL.runsLen(spRunsOf(i)),
    off = Math.min(r2.ao, len);
  if (spUM) spUM.stopCapturing();
  const add = blocks.map((x) => {
    const o = { t: FL.isType(x.t) ? x.t : 'action', x: String(x.x || '') };
    ['syn', 'st', 'n', 'dual'].forEach((k) => {
      if (x[k]) o[k] = x[k];
    });
    return o;
  });
  if (len === 0) {
    spSplice(i, 1, add);
    spCaretTo(i + add.length - 1, FL.plain(add[add.length - 1].x).length);
    return;
  }
  const [head, rest] = FL.splitAt(b.x, off);
  const recs = [Object.assign({}, b, { x: head }), ...add];
  if (FL.plain(rest).length) recs.push({ t: b.t, x: rest });
  spSplice(i, 1, recs);
  const li = i + add.length;
  spCaretTo(li, FL.plain(add[add.length - 1].x).length);
}
/* ----- the highlighter ----- */
// The colours are in FL.HIGHLIGHTS; the page shows them with screenplay.css and the PDF with
// screenplay.typ.
const SP_HL_HUE = { y: 52, g: 120, p: 330, b: 210 }, // for the dots in the colour menu
  SP_HL_OF_BG = {
    'rgb(255, 241, 118)': 'y',
    'rgb(185, 240, 176)': 'g',
    'rgb(255, 194, 223)': 'p',
    'rgb(181, 220, 255)': 'b',
  };
/* colour the selected text r ({ a, ao, z, zo } from spRange) with highlight h; '' takes the colour
   away */
function spHighlight(r, h) {
  if (!r || r.collapsed || !spCan()) return;
  if (spUM) spUM.stopCapturing();
  const recs = [];
  for (let i = r.a; i <= r.z; i++) {
    const b = spDoc.blocks[i];
    if (b.t === 'doc') {
      recs.push(b);
      continue;
    }
    const a = i === r.a ? r.ao : 0,
      z = i === r.z ? r.zo : Infinity;
    recs.push(
      Object.assign({}, b, { x: FL.stringifyRuns(FL.runsSet(FL.parseRuns(b.x), a, z, { h })) }),
    );
  }
  spSplice(r.a, recs.length, recs);
  spSelect(r);
  if (h) spHl = h;
}
/* Ctrl/Cmd+Shift+H: the last colour picked, or no colour when the selection already has it */
function spHighlightKey() {
  const r = spRange();
  if (!r || r.collapsed) return toast('Select some text to highlight');
  const has = spSelBlocks(r)
    .filter((b) => b.t !== 'doc')
    .every((b) => FL.parseRuns(b.x).every((x) => x.h === spHl));
  spHighlight(r, has ? '' : spHl);
}
/* the toolbar's highlighter button: pick a colour, or take it away */
async function spHighlightMenu(btn) {
  const r = spRange();
  if (!r || !spCan()) return;
  if (r.collapsed) return toast('Select some text to highlight');
  const v = await wsMenu(
    btn,
    [
      ...Object.entries(FL.HIGHLIGHTS).map(([h, t]) => ({
        v: h,
        t,
        dot: SP_HL_HUE[h],
        k: h === spHl ? 'Ctrl+Shift+H' : '',
      })),
      { sep: true },
      { v: 'none', t: 'No highlight' },
    ],
    { w: 210 },
  );
  spDom.focus();
  if (v) spHighlight(r, v === 'none' ? '' : v);
}
/* select the text from block r.a, offset r.ao to block r.z, offset r.zo */
function spSelect(r) {
  const p = spPoint(spDom.children[r.a], r.ao),
    q = spPoint(spDom.children[r.z], r.zo),
    rg = document.createRange();
  if (document.activeElement !== spDom) spDom.focus({ preventScroll: true });
  rg.setStart(p.node, p.offset);
  rg.setEnd(q.node, q.offset);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(rg);
}

function spSelBlocks(r) {
  const out = [];
  for (let i = r.a; i <= r.z; i++) {
    const b = spDoc.blocks[i],
      runs = FL.parseRuns(b.x),
      a = i === r.a ? r.ao : 0,
      z = i === r.z ? r.zo : Infinity;
    out.push(Object.assign({}, b, { x: FL.stringifyRuns(FL.runsSlice(runs, a, z)) }));
  }
  return out;
}

/* ----- keyboard ----- */
function spKey(e) {
  if (!spDoc) return;
  const mod = e.ctrlKey || e.metaKey,
    k = e.key;
  if (spSug && spSug.items.length) {
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      const n = spSug.items.length;
      spSug.sel =
        ((spSug.sel < 0 ? (k === 'ArrowDown' ? -1 : 0) : spSug.sel) +
          (k === 'ArrowDown' ? 1 : -1) +
          n) %
        n;
      spSugPaint();
      return;
    }
    if (k === 'Tab' || (k === 'Enter' && spSug.sel >= 0)) {
      e.preventDefault();
      spSugAccept(spSug.sel >= 0 ? spSug.sel : 0);
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      spSugHide();
      return;
    }
  }
  if (mod && !e.altKey && (k === 'z' || k === 'Z')) {
    e.preventDefault();
    e.shiftKey ? spRedo() : spUndo();
    return;
  }
  if (mod && !e.altKey && (k === 'y' || k === 'Y')) {
    e.preventDefault();
    spRedo();
    return;
  }
  if (mod && e.shiftKey && !e.altKey && (k === 'h' || k === 'H')) {
    e.preventDefault();
    spHighlightKey();
    return;
  }
  if (mod && e.shiftKey && (k === 'e' || k === 'E')) {
    e.preventDefault();
    spElementMenu();
    return;
  }
  if (mod && e.shiftKey && /^Digit[1-7]$/.test(e.code)) {
    e.preventDefault();
    spSetType(FL.TYPES[+e.code.slice(5) - 1]);
    return;
  }
  if (k === 'Tab' && !mod && !e.altKey) {
    e.preventDefault();
    spTab(e.shiftKey);
    return;
  }
}
function spBefore(e) {
  if (!spDoc || spComp) return;
  const ty = e.inputType || '',
    r = spRange();
  if (!spCan()) {
    if (!/^(format|history)/.test(ty)) e.preventDefault();
    return;
  }
  if (ty === 'historyUndo') {
    e.preventDefault();
    spUndo();
    return;
  }
  if (ty === 'historyRedo') {
    e.preventDefault();
    spRedo();
    return;
  }
  if (ty === 'insertParagraph') {
    e.preventDefault();
    spEnter();
    return;
  }
  if (ty === 'insertFromDrop' || ty === 'deleteByDrag' || ty === 'insertFromYank') {
    e.preventDefault();
    return;
  }
  if (!r) return;
  const multi = !r.collapsed && r.a !== r.z;
  if (/^delete/.test(ty) || multi) spSugHide();
  if (/^delete/.test(ty)) {
    if (multi) {
      e.preventDefault();
      spDelSel(r);
      return;
    }
    if (r.collapsed && /Backward$/.test(ty) && r.ao === 0 && r.a > 0) {
      e.preventDefault();
      spBackspace(r.a);
      return;
    }
    if (r.collapsed && /Forward$/.test(ty) && r.ao >= FL.runsLen(spRunsOf(r.a))) {
      e.preventDefault();
      spDelFwd(r.a);
      return;
    }
    return;
  }
  if (multi && /^insert(Text|Replacement|Line)/.test(ty)) {
    e.preventDefault();
    spDelSel(r);
    if (e.data) spInsertText(e.data);
    return;
  }
  if (ty === 'insertText' && e.data === '(' && r.collapsed) {
    const b = spDoc.blocks[r.a];
    if (b.t === 'dialogue' && FL.runsLen(spRunsOf(r.a)) === 0) {
      e.preventDefault();
      spSetType('paren', r.a, r.a);
      return;
    }
  }
}
function spPaste(e) {
  if (!spCan()) {
    e.preventDefault();
    return;
  }
  const cd = e.clipboardData;
  if (!cd) return;
  e.preventDefault();
  let own = cd.getData('application/x-final-blocks');
  if (own) {
    try {
      spPasteBlocks(JSON.parse(own));
      return;
    } catch {}
  }
  const t = cd.getData('text/plain').replace(/\r\n?/g, '\n');
  if (!t) return;
  if (t.indexOf('\n') < 0) {
    spInsertText(t);
    return;
  }
  const f = FL.fromFountain(t).blocks.filter((b) => b.x || b.t !== 'action');
  if (f.length <= 1 && f[0] && f[0].t === 'action') {
    spInsertText(f[0].x.replace(/\n/g, ' '));
    return;
  }
  spPasteBlocks(f);
}
function spCopy(e, cut) {
  const r = spRange();
  if (!r || r.collapsed || r.a === r.z)
    return; /* inside one block the browser's own copy and cut do the job */
  const bl = spSelBlocks(r);
  e.clipboardData.setData('application/x-final-blocks', JSON.stringify(bl));
  // Plain text for other apps, as Fountain. Only the lines you picked: a new doc fills in
  // "Untitled screenplay" and "Written by", and that title page must not come along.
  const d = FL.newDoc({ blocks: bl });
  d.title = '';
  d.meta = {};
  e.clipboardData.setData('text/plain', FL.toFountain(d).trim());
  e.preventDefault();
  if (cut && spCan()) spDelSel(r);
}
function spUndo() {
  if (!spUM) return;
  const s = spRange();
  spCaretMem = s;
  spUM.undo();
}
function spRedo() {
  if (!spUM) return;
  const s = spRange();
  spCaretMem = s;
  spUM.redo();
}
let spCaretMem = null;

/* ----- changes that arrive from other people, and undo ----- */
function spObs(ev, tr) {
  if (tr.origin === SP_ORI || !spOn) return;
  if (spComp) return setTimeout(() => spRemote(), 300);
  spRemote();
}
function spRemote() {
  if (!spOn || !spYT) return;
  const sel = spCaretMem || spRange();
  spCaretMem = null;
  const had = spDoc && spDom && spDom.children.length;
  const old = had ? Array.prototype.map.call(spDom.children, (e) => e._s) : [];
  if (!spReload()) {
    spShowError();
    return;
  }
  spHideError();
  const ns = spDoc.blocks.map(FL.blockLine);
  if (!had) {
    spRenderAll();
  } else {
    let p = 0;
    const m = Math.min(old.length, ns.length);
    while (p < m && old[p] === ns[p]) p++;
    let s = 0;
    while (s < m - p && old[old.length - 1 - s] === ns[ns.length - 1 - s]) s++;
    if (p !== old.length || p !== ns.length) spPatch(p, old.length - p - s, ns.length - p - s);
    if (sel && document.activeElement === spDom) {
      const lo = p,
        hi = old.length - s;
      if ((sel.a >= lo && sel.a < hi) || (sel.z >= lo && sel.z < hi)) {
        const k = Math.min(Math.max(sel.a, 0), spDoc.blocks.length - 1);
        spCaretTo(k, Math.min(sel.ao, FL.plain(spDoc.blocks[k].x).length));
      } else if (sel.a >= hi) {
        const k = sel.a + (ns.length - old.length);
        if (k >= 0 && k < ns.length) spCaretTo(k, sel.ao);
      }
    }
    spSheetClasses();
  }
  spSoon(true);
}
function spPresence() {
  if (!spOn || !provider || !spDom) return;
  spDom.querySelectorAll('[data-who]').forEach((e) => {
    e.removeAttribute('data-who');
    e.removeAttribute('title');
  });
  for (const [id, s] of provider.awareness.getStates()) {
    if (id === provider.awareness.clientID || !s.sp || s.sp.f !== spName || !s.user) continue;
    const el = spDom.children[s.sp.b];
    if (el) {
      el.dataset.who = s.user.name;
      el.title = s.user.name;
      el.style.setProperty('--who', s.user.color);
    }
  }
}

/* ----- smart type: names, places, times and transitions while you write ----- */
function spSugHide() {
  spSug = null;
  const p = spEl('spsug');
  if (p) p.hidden = true;
}
function spSugPaint() {
  const p = spEl('spsug');
  if (!spSug || !spSug.items.length) {
    spSugHide();
    return;
  }
  p.innerHTML = spSug.items
    .map(
      (t, i) =>
        `<button data-i="${i}" class="${i === spSug.sel ? 'on' : ''}" ` +
        `tabindex="-1">${esc(t)}</button>`,
    )
    .join('');
  const rg = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null;
  let rc = null;
  if (rg) {
    rg.collapse(true);
    rc = rg.getBoundingClientRect();
  }
  const el = spDom.children[spSug.b];
  if ((!rc || !rc.height) && el) rc = el.getBoundingClientRect();
  const st = p.parentNode.getBoundingClientRect();
  p.hidden = false;
  p.style.left = Math.max(6, Math.min(rc.left - st.left, st.width - p.offsetWidth - 8)) + 'px';
  p.style.top = rc.bottom - st.top + 4 + 'px';
}
function spSugUpdate() {
  if (!spDoc || !spCan() || spComp) {
    spSugHide();
    return;
  }
  const r = spRange();
  if (!r || !r.collapsed) {
    spSugHide();
    return;
  }
  const b = spDoc.blocks[r.a],
    txt = FL.plain(b.x);
  if (r.ao < txt.length) {
    spSugHide();
    return;
  }
  let items = [],
    mk = (t) => t;
  const up = txt.toUpperCase();
  if (b.t === 'character') {
    const m = /\(([^)]*)$/.exec(txt);
    if (m) {
      const pre = txt.slice(0, m.index);
      items = FL.EXTENSIONS.filter(
        (x) =>
          x.toUpperCase().startsWith('(' + m[1].toUpperCase()) &&
          x.toUpperCase() !== ('(' + m[1] + ')').toUpperCase(),
      ).map((x) => pre + x);
    } else if (up.trim()) {
      const names = FL.cast(spDoc).map((c) => c.name);
      items = names.filter((n) => n !== up.trim() && n.startsWith(up.trim())).slice(0, 8);
    }
  } else if (b.t === 'scene') {
    if (!txt.trim()) items = ['INT. ', 'EXT. ', 'INT./EXT. '];
    else {
      const m = /^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?)\s+(.*)$/i.exec(txt);
      if (!m) {
        items = ['INT. ', 'EXT. ', 'INT./EXT. '].filter(
          (x) => x.toUpperCase().startsWith(up) && x.toUpperCase() !== up,
        );
      } else if (/\s-\s/.test(m[2]) || /\s-$/.test(m[2])) {
        const i = txt.lastIndexOf(' - '),
          pre = txt.slice(0, i + 3),
          t = txt.slice(i + 3).toUpperCase();
        items = FL.TIMES.filter((x) => x.startsWith(t) && x !== t)
          .slice(0, 8)
          .map((x) => pre + x);
      } else {
        const pre = txt.slice(0, txt.length - m[2].length),
          t = m[2].toUpperCase();
        items = FL.places(spDoc)
          .map((p) => p.name)
          .filter((n) => n.startsWith(t) && n !== t)
          .slice(0, 8)
          .map((n) => pre + n);
      }
    }
  } else if (b.t === 'transition') {
    items = up.trim()
      ? FL.TRANSITIONS.filter((x) => x.startsWith(up.trim()) && x !== up.trim()).slice(0, 8)
      : [];
  }
  if (!items.length) {
    spSugHide();
    return;
  }
  spSug = { items, sel: -1, b: r.a };
  spSugPaint();
}
function spSugAccept(i) {
  if (!spSug) return;
  const t = spSug.items[i],
    bi = spSug.b,
    kind = spSug.kind;
  spSugHide();
  if (t == null) return;
  if (kind === 'type') {
    spSetType(FL.TYPES[i]);
    return;
  }
  const b = spDoc.blocks[bi];
  if (spUM) spUM.stopCapturing();
  spSplice(bi, 1, [Object.assign({}, b, { x: FL.escapePlain(t) })]);
  spCaretTo(bi, t.length);
}

/* ----- sizes, the bar, the status line ----- */
function spFit() {
  const v = spEl('spv');
  if (!v || v.hidden) return;
  const sc = spEl('spscroll');
  if (!sc) return;
  const w = sc.clientWidth - 28;
  if (w <= 0) return;
  v.style.setProperty('--spfs', Math.max(10, Math.min(17, w / 51)) + 'px');
  v.classList.toggle('narrow', v.clientWidth < 760);
}
function spCurScene(i) {
  const bl = spDoc.blocks;
  for (let k = Math.min(i, bl.length - 1); k >= 0; k--) if (bl[k].t === 'scene') return k;
  return -1;
}
function spUpdateBar() {
  if (!spDoc) return;
  const b = spDoc.blocks[spCur];
  if (!b) return;
  const s = spEl('spelt');
  if (s) s.textContent = FL.LABEL[b.t] || '';
  const d = document.querySelector('#spv [data-sp=dual]');
  if (d) {
    d.hidden = b.t !== 'character' && !(b.t === 'dialogue' || b.t === 'paren');
    d.classList.toggle('on', spDualOf(spCur) >= 0 && spDoc.blocks[spDualOf(spCur)].dual);
  }
  spDom.querySelectorAll('.spb.cur').forEach((e) => e.classList.remove('cur'));
  const el = spDom.children[spCur];
  if (el) el.classList.add('cur');
}
function spDualOf(i) {
  const bl = spDoc.blocks;
  for (let k = i; k >= 0; k--) {
    if (bl[k].t === 'character') return k;
    if (bl[k].t !== 'paren' && bl[k].t !== 'dialogue') return -1;
  }
  return -1;
}
function spOnSel() {
  if (!spOn || !spDoc || spView !== 'write') return;
  const r = spRange();
  if (!r) {
    return;
  }
  if (spCur !== r.z) {
    spCur = r.z;
    spUpdateBar();
    spSoon(false, true);
    if (provider) provider.awareness.setLocalStateField('sp', { f: spName, b: spCur });
  }
}
function spSoon(full, light) {
  clearTimeout(spTimer);
  spTimer = setTimeout(
    () => {
      if (!spOn || !spDoc) return;
      if (spFixFolders()) {
        spRedrawDocs(true);
        return;
      }
      spBinderPaint();
      spStatusPaint();
      if (spInsp) spInspPaint();
      if (spView !== 'write' && !light) spPanelSoon();
    },
    light ? 60 : 350,
  );
}
function spStatusPaint() {
  const st = FL.stats(spDoc),
    pg = lastPageCount;
  const el = spEl('spstat');
  if (!el) return;
  const b = spDoc.blocks[spCur],
    sc = FL.scenes(spDoc),
    n = sc.filter((s) => s.i <= spCur).length;
  const dl = FL.docs(spDoc),
    dc = dl.length > 1 || !dl[0].virtual ? spCurDoc() : null;
  el.textContent =
    (n && spView === 'write'
      ? 'Scene ' + n + ' of ' + st.scenes + ' · '
      : st.scenes + ' scene' + (st.scenes === 1 ? '' : 's') + ' · ') +
    (dc && spView === 'write' ? dc.words.toLocaleString() + ' of ' : '') +
    st.words.toLocaleString() +
    ' words · ' +
    (pg
      ? pg + ' page' + (pg === 1 ? '' : 's') + ' in the PDF'
      : 'about ' + st.pages + ' page' + (st.pages === 1 ? '' : 's'));
}
