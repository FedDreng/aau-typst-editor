/*
 * The Typst compiler, in a Web Worker of its own: compiling a long report takes seconds (a
 * 100-page report about 2 s after each edit, and more for its preview), and in the page itself
 * the editor froze for all of that time, so typing lagged behind. Here it runs beside the page,
 * which goes on at once.
 *
 * The page talks to it through a stand-in for the library's $typst (typstWorker in
 * js/app/boot.js), with the same calls: each message is {id, op, args, token}, and the answer
 * {id, ok, v} or {id, ok: false, err}. Calls run one at a time, in the order they came, as they
 * did in the page (the compiler can only do one thing at a time; see withTypst in
 * js/editor/typst-queue.js).
 */

let $t = null, // the library's $typst, once it is set up
  token = ''; // the page's login, for packages from the server
let turn = Promise.resolve();

// Loads the library (`url`: its address with the page's ?v= version) and the fonts, and sets the
// compiler and renderer up.
async function setUp(url, fonts) {
  incrClose(); // (nothing kept from before)
  // the library looks for `window` in a few places, which a worker doesn't have
  globalThis.window = globalThis;
  const mod = await import(url);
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
  const bufs = (
    await Promise.all(
      fonts.map((u) =>
        fetch(u)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null),
      ),
    )
  )
    .filter(Boolean)
    .map((b) => new Uint8Array(b));
  if (bufs.length) mod.$typst.use(mod.TypstSnippet.preloadFonts(bufs));
  mod.$typst.use(mod.TypstSnippet.fetchPackageRegistry());
  await mod.$typst.getCompiler();
  await mod.$typst.getRenderer();
  $t = mod.$typst;
}

const compiler = () => $t.getCompiler();
// Runs `use` with a snapshot of the project (a compile works on one), and frees it after. The
// library's own compile() leaves that to the browser's garbage collector, which hardly ever runs
// in this worker: every edit kept another snapshot, with all that Typst remembered for it, so the
// memory grew and compiles got slower for as long as the page was open.
const withSnapshot = async (o, use) =>
  (await compiler()).runWithWorld(o, async (w) => {
    const k = Object.getOwnPropertySymbols(w)[0]; // (what the library's object stands for)
    return use(w[k], k);
  });
const DIAGS_FULL = 3; // (messages with their place in the text; the library's 'full')

/* The preview's compiles use Typst's incremental mode, as typst.app's preview does. A plain
   compile writes every page out again and draws all of them (56 MB of SVG for a 100-page report),
   and the page then had to find the few that changed. Here the compiler keeps what it sent last
   time and gives only what is new, and the renderer keeps the document and draws only the pages
   that changed: the rest come as "the same as before" (data-reuse-from; the page patches its
   preview with them, see preview-diff.js). A word typed in a 50-page document: 20 KB, not 10 MB.
   Both are kept from one compile to the next. The page says which preview it shows (`have`, the
   tag of the answer it put in); any other, and all of it comes again. */
// (so a fresh worker's tags are never an old one's)
const INCR_ID = Math.random().toString(36).slice(2);
let incr = null; // {srv, ses, n, tag}
// keeps something the library frees when `use` returns, until close() (the library's own
// withIncrementalServer and runWithSession, which free what they made)
const hold = (use) =>
  new Promise((ok, no) => {
    let close;
    const done = new Promise((r) => (close = r));
    use(async (x) => {
      ok({ x, close });
      await done;
    }).catch(no);
  });
function incrClose() {
  if (!incr) return;
  incr.srv.close();
  incr.ses.close();
  incr = null;
}
async function incrOpen() {
  const comp = await compiler(),
    rend = await $t.getRenderer(),
    srv = await hold((f) => comp.withIncrementalServer(f));
  let ses;
  try {
    ses = await hold((f) => rend.runWithSession(f));
  } catch (e) {
    srv.close();
    throw e;
  }
  return { srv, ses, n: 0, tag: '' };
}
// Typst's stylesheet, from `css` (the renderer's answer for it alone), in the preview `svg`. The
// incremental answers leave it empty, and without it the page showed a second, coloured layer of
// text (the text kept for selecting, which it hides) and filled the shapes that are only outlines.
// The page keeps it from the first answer (all of the preview) on.
function withCss(svg, css) {
  const a = css.indexOf('<style'),
    b = css.indexOf('</style>', a);
  if (a < 0 || b < 0) return svg;
  const style = css.slice(a, b + 8),
    empty = '<style type="text/css"></style>',
    at = svg.indexOf(empty);
  if (at >= 0) return svg.slice(0, at) + style + svg.slice(at + empty.length);
  const open = svg.indexOf('>') + 1; // (after <svg ...>)
  return svg.slice(0, open) + style + svg.slice(open);
}
// → {svg, full, tag}: all of the preview (full) or what changed since the one tagged `have`
async function svgDiff(o, have) {
  const full = !incr || !have || have !== incr.tag;
  if (full) {
    incrClose();
    incr = await incrOpen();
  }
  const rend = await $t.getRenderer();
  let d;
  try {
    d = await withSnapshot({ mainFilePath: o.mainFilePath }, (w, k) =>
      w.incr_compile(incr.srv.x[k], DIAGS_FULL),
    );
  } catch (e) {
    incrClose(); // (not known what it kept)
    throw e;
  }
  // errors in the document give no result; what was kept stays as it was (the page asks for the
  // messages with a compile of its own, see diagnose in typst-queue.js)
  if (!d || !d.result) throw new Error('The document has errors');
  try {
    rend.manipulateData({
      renderSession: incr.ses.x,
      action: full ? 'reset' : 'merge',
      data: d.result,
    });
    let svg = rend.renderSvgDiff({ renderSession: incr.ses.x });
    if (full)
      svg = withCss(
        svg,
        await rend.renderSvg({ renderSession: incr.ses.x, data_selection: { css: true } }),
      );
    incr.tag = INCR_ID + ':' + ++incr.n;
    return { svg, full, tag: incr.tag };
  } catch (e) {
    incrClose();
    throw e;
  }
}

const OPS = {
  setUp,
  addSource: (path, text) => $t.addSource(path, text),
  mapShadow: (path, bytes) => $t.mapShadow(path, bytes),
  unmapShadow: (path) => $t.unmapShadow(path),
  // (another project, or a fresh start: what the preview kept goes too)
  resetShadow: () => {
    incrClose();
    return $t.resetShadow();
  },
  svg: (o) => $t.svg(o),
  svgDiff,
  // all of the preview the page shows now (`tag`), for the copy kept in the browser; null when the
  // page shows another one by now
  svgKept: async (tag) =>
    incr && incr.tag === tag
      ? (await $t.getRenderer()).renderSvg({ renderSession: incr.ses.x })
      : null,
  pdf: (o) => $t.pdf(o),
  // a compile for its messages only (the document itself stays here)
  compile: async (o) => {
    const r = await withSnapshot({ mainFilePath: o.mainFilePath }, (w) =>
      w.get_artifact(0, DIAGS_FULL),
    );
    return { diagnostics: (r && r.diagnostics) || [] };
  },
  evictCache: async (n) => (await compiler()).evictCache(n),
  // a PDF/A (`std`: which one, e.g. "a-2b")
  pdfA: async (o, std) =>
    (await compiler()).runWithWorld(
      { mainFilePath: o.mainFilePath, diagnostics: 'none' },
      async (w) => {
        const k = Object.getOwnPropertySymbols(w)[0];
        w[k].set_pdf_opts({ pdf_standard: std });
        const r = await w.pdf({ diagnostics: 'none' });
        return r && r.result ? r.result : r;
      },
    ),
};

// An error as plain data for the page (an Error object may not survive the trip): a list of
// messages from Typst stays a list, so the page shows each one.
function errOut(e) {
  if (Array.isArray(e)) {
    try {
      return { list: JSON.parse(JSON.stringify(e)) };
    } catch {}
  }
  if (e && typeof e === 'object')
    return {
      name: String(
        typeof WebAssembly === 'object' && e instanceof WebAssembly.RuntimeError
          ? 'RuntimeError'
          : e.name || 'Error',
      ),
      message: String(e.message !== undefined ? e.message : e),
    };
  return { text: String(e) };
}

onmessage = (ev) => {
  const { id, op, args, token: tk } = ev.data || {};
  if (tk !== undefined) token = tk || '';
  turn = turn.then(async () => {
    let v;
    try {
      if (!OPS[op]) throw new Error('Unknown call to the Typst worker: ' + op);
      if (op !== 'setUp' && !$t) throw new Error('The Typst compiler is not set up');
      v = await OPS[op](...(args || []));
    } catch (e) {
      postMessage({ id, ok: false, err: errOut(e) });
      return;
    }
    // A PDF's bytes are handed over, not copied. Bytes that are part of a bigger block (the
    // compiler's own memory, say) are copied out first: sending them as they are would send all
    // of the block.
    if (v instanceof Uint8Array && (v.byteOffset !== 0 || v.byteLength !== v.buffer.byteLength))
      v = v.slice();
    try {
      postMessage({ id, ok: true, v }, v instanceof Uint8Array ? [v.buffer] : []);
    } catch {
      // (could not be handed over, or not sent at all: something the page has no use for)
      try {
        postMessage({ id, ok: true, v: v instanceof Uint8Array ? v.slice() : undefined });
      } catch (e) {
        postMessage({ id, ok: false, err: errOut(e) });
      }
    }
  });
};
