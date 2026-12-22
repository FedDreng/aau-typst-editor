/*
 * Compiling the preview: when an edit is compiled (schedule), and compile() itself, which asks
 * Typst for the preview and shows it, or the errors.
 */

// How long after an edit it is compiled: about as long as a compile takes (compileDelay), so a
// quick one shows at once and a slow one waits for a pause in the typing.
let cdelay = 450,
  lastSvg = '',
  editAt = 0; // when the last edit was
const compileDelay = (ms) => Math.max(60, Math.min(1500, Math.round(Math.min(ms, ms * 0.6 + 200))));
// Errors wait until nothing was typed for this long: half-typed code is nearly always an error,
// and they would come and go with every key.
const ERR_WAIT = 450;
let errT = 0;
function setErrSoon(...a) {
  clearTimeout(errT);
  const ms = editAt + ERR_WAIT - performance.now();
  if (ms <= 0) setErr(...a);
  else errT = setTimeout(() => setErr(...a), ms);
}
// What others type (`theirs`) waits for a pause, as you are not watching it letter by letter: with
// a few people writing, every open page compiled without a break. It never holds up your own.
let ownWaits = false; // an edit of your own waits to be compiled
function schedule(theirs) {
  editAt = performance.now();
  clearTimeout(errT); // (of the text before this edit)
  if (theirs && ownWaits) return;
  clearTimeout(ctimer);
  ownWaits = false;
  if (proj && proj.ws) return;
  ownWaits = !theirs;
  ctimer = setTimeout(
    () => {
      ownWaits = false;
      compile();
    },
    theirs ? Math.max(400, cdelay) : cdelay,
  );
}
// A page nobody sees (another tab is in front) does not compile what changes: once it is looked at
// again, it compiles it all at once.
let shownStale = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !shownStale) return;
  shownStale = false;
  compile();
});
// what the preview is made from: the project and the file
const pvNow = () => (proj ? proj.code + '/' + previewName() : '');

/* One compile, from the text to the preview. Only one runs at a time; an edit that comes meanwhile
   sets `again`, and it runs once more. The steps are the functions below. */
async function compile() {
  if (!ready || !proj || !files || !files.has(previewName())) {
    sayNoFile();
    return;
  }
  if (document.hidden && pvShown === pvNow()) {
    shownStale = true;
    return;
  }
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  again = false;
  setStatus('Compiling…');
  const pk = pvNow(),
    t0 = performance.now();
  // (while the kept preview is being shown the compile goes on beside it, and says so only if
  // there was none)
  let done = false;
  if (pvFastP) pvFastP.then(() => !done && pvNow() === pk && sayCompiling(pk));
  else sayCompiling(pk);
  let r;
  try {
    r = await compileRun(pk);
  } catch (e) {
    r = { e };
  }
  if (pvFastP) await pvFastP; // (so the kept preview never covers this newer one)
  done = true;
  if (!('e' in r) && pvNow() === pk)
    try {
      await compileShow(r, pk);
      // (all of the preview comes only the first time, which says nothing about the next edit)
      cdelay = r.part && r.part.full ? 150 : compileDelay(performance.now() - t0);
      clearErr();
      setStatus('Compiled');
      if (!localPrev) scheduleThumb();
    } catch (e) {
      r = { e };
    }
  // another project or file was opened meanwhile: this one is of no use, that one is next
  if (pvNow() !== pk) {
    if (!('e' in r)) pvIncrForget();
    again = true;
  } else if ('e' in r) compileFailed(r, pk);
  busy = false;
  if (again) compile();
}

// Asks Typst for the preview, and on errors what they are, in one turn with the compiler.
// → {svg}: all of it, {part}: what changed since the preview shown (preview-diff.js), or
// {e, d}: the error and Typst's list of messages.
function compileRun(pk) {
  // all of it for a supervisor link, which may show only some pages, and with Typst in the page
  // itself (no worker)
  const inc = !!$typst.svgDiff && !supLimited(),
    have = inc ? pvIncrHave(pk) : '';
  return withTypst(async () => {
    await prepare();
    const o = { mainFilePath: '/' + previewName() };
    try {
      return inc ? { part: await $typst.svgDiff(o, have) } : { svg: await $typst.svg(o) };
    } catch (e) {
      if (typstBroken(e)) throw e; // not the document: withTypst starts the compiler again
      return { e, d: await diagnose() };
    }
  });
}

// Puts the answer of compileRun into the preview.
async function compileShow({ part, svg }, pk) {
  if (part && !part.full) {
    // what changed, into the pages shown; if it can't be, all of it comes next time
    if (await pvApplyDiff(part.svg)) {
      lastSvg = '';
      pvIncr.tag = part.tag;
      pvCacheSave(null, part.tag);
    } else {
      pvIncrForget();
      again = true;
    }
  } else {
    const all = part ? part.svg : svg;
    if (all !== lastSvg) {
      const rp = renderPreview(all);
      if (rp && rp.then) await rp;
      lastSvg = all;
      pvCacheSave(all);
    }
    if (part) pvIncrMark(part.tag, pk);
  }
  pvShown = pk;
  pvFollowRendered(); // a follow that waited for this edit to show
}

// Shows the errors. The last good preview stays; without one, it says why it is empty.
function compileFailed({ e, d }, pk) {
  if (d && d.length)
    setErrSoon(fmtErr(d), Math.max(1, d.filter((x) => x.severity === 'error').length), d);
  else setErrSoon(fmtErr(e), Array.isArray(e) ? Math.max(1, e.length) : 1, e);
  if (pk === pvShown) return;
  if (!$('view').querySelector('.pv-wait')) pvBlank('', pk);
  const w = $('view').querySelector('.pv-wait');
  if (!w) return;
  w.dataset.k = pk;
  w.textContent =
    'There are errors in ' + previewName() + '. The preview appears once they are fixed.';
}

// the words in an empty preview: while its first compile runs, and when there is nothing to compile
function sayCompiling(pk) {
  if (pk === pvShown) return;
  const w = $('view').querySelector('.pv-wait');
  if (!w || w.dataset.k !== pk) pvBlank('Compiling ' + previewName() + '…', pk);
}
function sayNoFile() {
  if (!ready || !proj || proj.ws || !files || !provider || !provider.synced) return;
  const w = $('view').querySelector('.pv-wait');
  if (w) w.textContent = 'Nothing to preview yet: add a .typ file to the project.';
}
