/*
 * Starting up: start() runs after the login check and opens the dashboard, or
 * the project in the address.
 */

async function start(u) {
  me = u;
  try {
    Object.assign(me, await api('GET', 'me'));
  } catch {}
  $('auth').style.display = 'none';
  renderAcct();
  document.body.classList.add('qnOk');
  const c = location.hash.slice(1);
  if (c) {
    try {
      await openProject(c);
      return;
    } catch (e) {
      toast(e.message);
    }
  }
  await showDash();
  // on a phone the site opens on Quick notes (the Projects page is under it)
  if (qnStartsHere()) qnOpen();
}
setInterval(() => {
  if (document.hidden) return;
  loadLists();
  loadHistory();
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && token && me) {
    loadLists();
    loadHistory();
  }
});
(async function loadCompiler() {
  const FONTS = [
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
  // the fonts start downloading now, while the compiler script is still loading
  const fontP = Promise.all(
    FONTS.map((n) =>
      fetch('./fonts/' + n + '.ttf')
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    ),
  );
  try {
    const mod = await import('./typst-all-in-one.js');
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
    const bufs = (await fontP).filter(Boolean).map((b) => new Uint8Array(b));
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
    ready = true;
    statusEl.textContent = 'Ready';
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
    statusEl.textContent = 'Failed';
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
