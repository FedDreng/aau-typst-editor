/*
 * The preview follows the cursor.
 *
 * The preview has no link back to the source, so the words around the cursor are looked up in its
 * text (follow-match.js), among those of the whole document: the main file and the files it
 * includes, in order. While you type, the preview is behind, so it waits for the next compile, and
 * stays where it is when it can't be sure.
 */

let pvFollowOn = false,
  pvFollowT = null,
  pvFollowWait = false, // follow once the preview has caught up with an edit
  pvFollowKeyDoc = null; // the text when the key went down, to tell typing from moving
function pvFollowSet(on) {
  pvFollowOn = !!on;
  store.set('aau:pvfollow', on ? 'on' : 'off');
  const b = document.getElementById('pvfol');
  if (b) {
    b.classList.toggle('on', pvFollowOn);
    b.setAttribute('aria-pressed', pvFollowOn ? 'true' : 'false');
  }
  if (on) pvFollowSoon();
}
// (typed: after an edit, when a guess is worse than staying where the preview is)
function pvFollowSoon(typed) {
  if (!pvFollowOn) return;
  pvFollowWait = false;
  clearTimeout(pvFollowT);
  // (longer while typing: the preview is there at once, but it should not move with every key)
  pvFollowT = setTimeout(() => pvFollow(false, typed === true), typed === true ? 500 : 240);
}
// a key that changed the text waits for the preview; one that only moved the cursor follows now
function pvFollowKeyUp() {
  if (!pvFollowOn || !view) return;
  if (pvFollowKeyDoc && view.state.doc !== pvFollowKeyDoc) {
    clearTimeout(pvFollowT);
    pvFollowWait = true;
  } else pvFollowSoon();
}
// compile.js calls this when a new preview is shown
function pvFollowRendered() {
  if (pvJumpWant) {
    pvJumpWant = false;
    pvFollow(true);
  } else if (pvFollowWait) pvFollowSoon(true);
}
// Show the cursor's place in the preview once, also when following is off: when a project opens
// where you left it. Tried on the kept preview straight away, and again on the first new one.
let pvJumpWant = false;
function pvJumpSoon() {
  pvJumpWant = true;
  pvJumpTry();
  setTimeout(() => (pvJumpWant = false), 20000); // not much later, if no preview comes
}
function pvJumpTry() {
  if (pvJumpWant) pvFollow(true);
}

// the source files in the order the preview shows them (the main file, then what it includes)
function pvFollowFiles() {
  const seen = [],
    visit = (n) => {
      if (seen.includes(n) || !files.has(n)) return;
      seen.push(n);
      const t = files.get(n).toString(),
        dir = n.includes('/') ? n.slice(0, n.lastIndexOf('/') + 1) : '';
      for (const m of t.matchAll(/#include\s+"([^"]+)"/g))
        visit(m[1].startsWith('/') ? m[1].slice(1) : dir + m[1]);
    };
  visit(previewName());
  return seen;
}
function pvFollow(force, typed) {
  pvFollowWait = false;
  if ((!pvFollowOn && !force) || !view || !active || !/\.typ$/i.test(active) || !files) return;
  if (!files.has(active)) return;
  const v = document.getElementById('view'),
    all = [...v.querySelectorAll('.typst-text')];
  if (!all.length) return;
  // the words of the whole document, with the cursor's place in them
  const order = pvFollowFiles();
  const src = [];
  let g = -1;
  for (const n of order.includes(active) ? order : [active]) {
    const text = n === active ? view.state.doc.toString() : files.get(n).toString();
    const ws = pvSrcWords(text);
    if (n === active) {
      // the word the cursor is in, else the next word on the same line ("= |Two" is the heading),
      // else the last word before it: after the final full stop of a chapter, or on an empty
      // line or #pagebreak() after it, that is still this chapter, not the next one
      const pos = view.state.selection.main.head;
      let k = 0;
      while (k + 1 < ws.length && ws[k + 1].at <= pos) k++;
      const next = ws[k + 1];
      // (not past the end of a line, or of a [cell])
      if (ws[k] && ws[k].end < pos && next && !/[\n[\]]/.test(text.slice(pos, next.at))) k++;
      if (ws.length) g = src.length + k;
    }
    for (const w of ws) src.push(w);
  }
  // (soft hyphens are kept as "‐", so pvViewWords can join a split word again)
  const runs = all.map((r) => normRun(runText(r).replace(/\u00ad/g, '\u2010')));
  const hit = pvFollowPick(src, g, pvViewWords(runs), !typed);
  if (hit < 0) return;
  const r = all[hit].getBoundingClientRect(),
    vr = v.getBoundingClientRect();
  if (r.top < vr.top + 36 || r.bottom > vr.bottom - 36)
    v.scrollTo({ top: v.scrollTop + (r.top - vr.top) - vr.height * 0.38, behavior: 'smooth' });
}
(() => {
  const go = () => {
    try {
      pvFollowOn = store.get('aau:pvfollow') === 'on';
      applyEFont();
      const b = document.getElementById('pvfol');
      if (b) {
        b.classList.toggle('on', pvFollowOn);
        b.setAttribute('aria-pressed', pvFollowOn ? 'true' : 'false');
        b.onclick = () => pvFollowSet(!pvFollowOn);
      }
      const ed = document.getElementById('editor');
      if (ed) {
        ed.addEventListener('keydown', () => {
          pvFollowKeyDoc = view ? view.state.doc : null;
        });
        ed.addEventListener('keyup', pvFollowKeyUp);
        ed.addEventListener('mouseup', pvFollowSoon);
      }
    } catch (e) {
      console.error(e);
    }
  };
  setTimeout(go, 0);
})();
