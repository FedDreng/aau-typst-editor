/*
 * Starting up: start() runs after the login check and opens the Dashboard, the
 * project in the address, or after a reload the page you were on.
 */

// `u`: you, as /api/me tells it
async function start(u) {
  me = u;
  $('auth').style.display = 'none';
  renderAcct();
  document.body.classList.add('qnOk');
  syncWords();
  const page = lastPlace(),
    c = location.hash.slice(1);
  if (c) {
    try {
      await openProject(c);
      return;
    } catch (e) {
      toast(e.message);
    }
  }
  // on a phone the site opens on the notes, with the Projects page under them. The notes are there
  // at once: that page takes a moment to load, and would be seen first
  const notes = qnStartsHere(),
    loaded = showDash(!notes && page === 'home');
  if (notes) paOpen('notes');
  await loaded;
  if (page === 'notes' && !notes) dact.quicknotes(); // (fetches the notes too)
  if (paTab === 'stats') {
    // you were there before your teams were: now they can be chosen
    paClose();
    paOpen('stats');
  }
  piAsk();
}
// The version history is only shown in the Version control panel, so it is only asked for while
// that panel is open (it used to be fetched, and the side bar drawn again, every 8 seconds)
setInterval(() => {
  if (document.hidden) return;
  loadLists();
  if (sideTab === 'vc') loadHistory();
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && token && me) {
    loadLists();
    if (sideTab === 'vc') loadHistory();
  }
});
// the fonts Typst gets besides its own
const TYPST_FONTS = [
  'CourierPrime-Regular',
  'CourierPrime-Bold',
  'CourierPrime-Italic',
  'CourierPrime-BoldItalic',
  'Barlow-Regular',
  'Barlow-Italic',
  'Barlow-Medium',
  'Barlow-SemiBold',
  'Barlow-Bold',
  'Barlow-BoldItalic',
  'Barlow-ExtraBold',
  'Barlow-Light',
  'SourceSansPro-Regular',
  'SourceSansPro-It',
  'SourceSansPro-Light',
  'SourceSansPro-Semibold',
  'SourceSansPro-SemiboldIt',
  'SourceSansPro-Bold',
  'SourceSansPro-BoldIt',
];
/* Typst runs in a Web Worker (typst-worker.js), so typing never waits for a compile: a long report
   takes seconds to compile after each edit, and the editor froze for all of that while Typst ran
   in the page. Everything else uses it as before, through $typst: here a stand-in with the same
   calls, each sent to the worker. Only if the worker can't start (a browser too old to load the
   library in one) does Typst run in the page itself, as it used to. */
let typstW = null, // the worker, with stop(): ends it, failing every call still waiting
  typstHere = false; // the worker could not start: Typst runs in the page
// Loads the Typst compiler and sets it up. `fresh` (a number): a new one, after the old one broke
// (see typstFresh in typst-queue.js).
async function loadTypst(fresh) {
  if (!typstHere)
    try {
      await typstWorker();
      return;
    } catch (e) {
      console.warn('Typst could not start in a worker, so it runs in the page', e);
      typstHere = true;
      if (typstW) typstW.stop();
      typstW = null;
    }
  await loadTypstHere(fresh);
}
// Starts Typst in a worker of its own (a broken one before is let go, with all its memory) and
// puts the stand-in in place. → when it is set up.
function typstWorker() {
  if (typstW) typstW.stop();
  const w = (typstW = new Worker('./typst-worker.js'));
  const wait = new Map();
  let n = 0,
    gone = null;
  // every call still waiting fails the way a broken compiler's do, so withTypst (typst-queue.js)
  // starts a fresh one; and so does every call after
  const fail = (why) => {
    gone = new Error('RuntimeError: the Typst worker stopped' + (why ? ': ' + why : ''));
    gone.name = 'RuntimeError';
    for (const p of wait.values()) p.no(gone);
    wait.clear();
  };
  w.stop = () => {
    fail('replaced');
    w.terminate();
  };
  w.onmessage = (ev) => {
    const { id, ok, v, err } = ev.data || {},
      p = wait.get(id);
    if (!p) return;
    wait.delete(id);
    if (ok) p.yes(v);
    else p.no(typstErrIn(err));
  };
  // the worker itself stopped (it could not load, or ran out of memory)
  w.onerror = (ev) => {
    ev.preventDefault();
    fail(ev.message);
  };
  const call = (op, ...args) =>
    new Promise((yes, no) => {
      if (gone) return no(gone);
      const id = ++n;
      wait.set(id, { yes, no });
      w.postMessage({ id, op, args, token });
    });
  const compiler = {
    compile: (o) => call('compile', o),
    evictCache: (k) => call('evictCache', k),
  };
  window.$typst = {
    addSource: (path, text) => call('addSource', path, text),
    // (the worker gets a copy of the bytes: the page keeps its own, see prepare in typst-queue.js)
    mapShadow: (path, bytes) => call('mapShadow', path, bytes),
    unmapShadow: (path) => call('unmapShadow', path),
    resetShadow: () => call('resetShadow'),
    svg: (o) => call('svg', o),
    // the preview's compile: only what changed (see the worker, and preview-diff.js)
    svgDiff: (o, have) => call('svgDiff', o, have),
    svgKept: (tag) => call('svgKept', tag),
    pdf: (o) => call('pdf', o),
    pdfA: (o, std) => call('pdfA', o, std),
    getCompiler: async () => compiler,
    getRenderer: async () => ({}),
  };
  warmP = call(
    'setUp',
    new URL('./typst-all-in-one.js', location.href).href,
    TYPST_FONTS.map((f) => new URL('./fonts/' + f + '.ttf', location.href).href),
  );
  warmP.catch(() => {});
  return warmP;
}
// an error from the worker as the library itself would have thrown it
function typstErrIn(x) {
  if (!x) return new Error('Typst failed');
  if (x.list) return x.list;
  if ('text' in x) return x.text;
  const e = new Error(x.message);
  e.name = x.name;
  return e;
}
// (in the page) the fonts: fetched once, and used again by a fresh compiler
let typstFontP = null;
// Loads the Typst compiler into the page itself and starts setting it up in the background.
async function loadTypstHere(fresh) {
  if (!typstFontP) {
    // the fonts start downloading now, while the compiler script is still loading
    typstFontP = Promise.all(
      TYPST_FONTS.map((n) =>
        fetch('./fonts/' + n + '.ttf')
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null),
      ),
    );
  }
  // a fresh copy has a compiler of its own, apart from the old one (see typstFresh)
  const mod = await import('./typst-all-in-one.js' + (fresh ? '?fresh=' + fresh : ''));
  // packages come from this server (bundled in pkg/, or fetched once from the official registry
  // by the server and kept), never straight from the internet
  mod.FetchPackageRegistry.prototype.pullPackageData = function (spec) {
    if (spec && spec.namespace && spec.namespace !== 'preview') return undefined;
    try {
      const x = new XMLHttpRequest();
      x.overrideMimeType('text/plain; charset=x-user-defined');
      x.open(
        'GET',
        './pkg/' +
          encodeURIComponent(spec.name) +
          '-' +
          encodeURIComponent(spec.version) +
          '.tar.gz',
        false,
      );
      if (token) x.setRequestHeader('Authorization', 'Bearer ' + token);
      x.send(null);
      if (
        x.status === 200 &&
        typeof x.response === 'string' &&
        x.response.length > 100 &&
        x.getResponseHeader('Content-Type') !== 'text/html'
      )
        return Uint8Array.from(x.response, (c) => c.charCodeAt(0));
    } catch {}
    return undefined;
  };
  // (a fresh compiler gets copies, in case the old one took the font data over)
  const bufs = (await typstFontP)
    .filter(Boolean)
    .map((b) => new Uint8Array(fresh ? b.slice(0) : b));
  if (bufs.length) mod.$typst.use(mod.TypstSnippet.preloadFonts(bufs));
  mod.$typst.use(mod.TypstSnippet.fetchPackageRegistry());
  window.$typst = mod.$typst;
  // set the compiler and renderer up in the background right away (while somebody is still
  // logging in); anything that needs them waits in prepare()
  warmP = (async () => {
    await mod.$typst.getCompiler();
    await mod.$typst.getRenderer();
  })();
  warmP.catch(() => {});
}
(async function loadCompiler() {
  try {
    await loadTypst();
    ready = true;
    setStatus('Ready');
    {
      const m = $('msg');
      if (m && !proj) m.textContent = '';
    }
    compile();
    return;
  } catch (e) {
    {
      const m = $('msg');
      if (m) m.textContent = 'Could not load the Typst compiler.';
    }
    setErr(String((e && e.message) || e), 1);
    setStatus('Failed');
  }
})();
if (token) $('auth').style.display = 'none';
if (token)
  api('GET', 'me')
    .then(start)
    .catch(() => {
      token = null;
      $('auth').style.display = 'flex';
      discNotice();
    });
else discNotice();
