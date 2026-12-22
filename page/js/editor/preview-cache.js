/*
 * Opening a project quickly. The first compile of a long report takes a few seconds (Typst lays out
 * every page), so:
 * - the last preview of each project is kept in this browser and shown the moment the project
 *   opens, while the new one compiles (it replaces only the pages that changed);
 * - uploaded pictures are kept too, so they are not downloaded again on the next visit, and the
 *   ones that are downloaded come several at a time;
 * - so are the smaller copies of big pictures that the preview's compiles get (picture-copies.js).
 * They are kept with the browser's Cache Storage and wiped when you log out.
 */

const PVC_PREVIEW = 'aau-preview-v1',
  PVC_ASSETS = 'aau-assets-v1',
  PVC_SMALL = 'aau-small-v1', // smaller copies of big pictures (see picture-copies.js)
  PVC_KEEP_PREVIEWS = 8, // projects
  PVC_KEEP_ASSETS = 400, // pictures and files
  PVC_MAX = 120e6; // a preview bigger than this is not kept
const pvcOk = () => typeof caches !== 'undefined' && !!window.isSecureContext;
// Cache Storage files things by address, so each one gets a made-up address (nothing is fetched
// from it)
const pvcUrl = (...parts) =>
  location.origin + '/__cache/' + parts.map((p) => encodeURIComponent(String(p))).join('/');

async function pvcGet(name, url) {
  if (!pvcOk() || !url) return null;
  try {
    return (await (await caches.open(name)).match(url)) || null;
  } catch {
    return null;
  }
}
// keeps `body` at `url`; older copies of the same thing (addresses starting with `same`) go, and so
// do the oldest entries over `keep` (the newest is always last)
async function pvcPut(name, url, body, keep, same) {
  if (!pvcOk() || !url) return;
  try {
    const c = await caches.open(name);
    if (same) for (const r of await c.keys()) if (r.url.startsWith(same)) await c.delete(r);
    await c.put(url, new Response(body));
    const ks = await c.keys();
    for (let i = 0; i < ks.length - keep; i++) await c.delete(ks[i]);
  } catch {}
}
// A preview is kept compressed: with its pictures a 100-page report is 55 MB, and 21 MB like this.
// (Without it, in an old browser, a long one is not kept.)
const PVC_GZ = 'x-gzip';
async function pvcPutText(name, url, text, keep) {
  if (typeof CompressionStream !== 'function') {
    if (text.length <= 30e6) await pvcPut(name, url, text, keep);
    return;
  }
  try {
    const gz = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')),
      body = await new Response(gz).blob();
    await pvcPut(name, url, new Blob([body], { type: PVC_GZ }), keep);
  } catch {}
}
async function pvcGetText(name, url) {
  const r = await pvcGet(name, url);
  if (!r) return null;
  if (r.headers.get('Content-Type') !== PVC_GZ) return r.text(); // (kept as it is)
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
}
function pvcClear() {
  if (!pvcOk()) return;
  clearTimeout(pvcT);
  for (const n of [PVC_PREVIEW, PVC_ASSETS, PVC_SMALL]) caches.delete(n).catch(() => {});
}

/* ---------- the last preview ---------- */
const pvcKey = () => (proj && proj.id && files ? pvcUrl('pv', proj.id, previewName()) : '');
let pvcT = null;
// after a compile: keep the new preview (a few seconds later, so typing doesn't write it each time)
function pvCacheSave(svg, tag) {
  clearTimeout(pvcT);
  const url = pvcKey();
  // a supervisor link may show only some pages: nothing is kept then
  if (!url || (svg && svg.length > PVC_MAX) || supLimited()) return;
  if (svg) {
    pvcT = setTimeout(() => pvcPutText(PVC_PREVIEW, url, svg, PVC_KEEP_PREVIEWS), 3000);
    return;
  }
  // Only what changed came (preview-diff.js): all of it is asked for once typing has stopped a
  // while, as writing a long report out takes the compiler a moment
  pvcT = setTimeout(async () => {
    if (pvcKey() !== url || pvIncr.tag !== tag) return;
    let all = null;
    try {
      all = await withTypst(() => $typst.svgKept(tag));
    } catch {}
    if (all && all.length <= PVC_MAX && pvcKey() === url)
      pvcPutText(PVC_PREVIEW, url, all, PVC_KEEP_PREVIEWS);
  }, 15000);
}
let pvFastP = null; // compile() waits for this before it shows its preview, a newer one
// the project's text has arrived: show the kept preview, and compile straight away (no pause)
function pvOpenFast() {
  if (!proj || proj.ws || !files) return;
  const url = pvcKey(),
    pk = proj.code + '/' + previewName();
  if (url && pvShown !== pk && !supLimited())
    pvFastP = (async () => {
      const svg = await pvcGetText(PVC_PREVIEW, url);
      if (!svg || !proj || !files || proj.code + '/' + previewName() !== pk || pvShown === pk)
        return;
      const rp = renderPreview(svg);
      if (rp && rp.then) await rp;
      lastSvg = svg;
      pvShown = pk;
      pvJumpTry(); // a reopened project shows where you were, already on the kept preview
      setStatus(ready ? 'Updating…' : 'Loading the Typst compiler…');
    })()
      .catch(() => {})
      .finally(() => {
        pvFastP = null;
      });
  clearTimeout(ctimer);
  ownWaits = false;
  compile();
}

/* ---------- uploaded pictures and files ---------- */
// the uploaded file `n`, from memory, from this browser, or downloaded (and then kept)
async function getAsset(n) {
  const meta = assets.get(n) || {},
    c = assetCache.get(n);
  if (c && c.size === meta.size && c.v === meta.v) return c.data;
  // a new upload gets a new v, so a kept copy is only used while it is still the same file
  const base = proj.id ? pvcUrl('asset', proj.id, n) + '/' : '',
    url = base && base + encodeURIComponent((meta.v || 0) + '-' + (meta.size || 0));
  let data = null;
  const r = await pvcGet(PVC_ASSETS, url);
  if (r) data = new Uint8Array(await r.arrayBuffer());
  if (!data || (meta.size && data.length !== meta.size)) {
    data = new Uint8Array(
      await api('GET', `asset/${proj.code}/${encodeURIComponent(n)}`, null, 'bin'),
    );
    pvcPut(PVC_ASSETS, url, data, PVC_KEEP_ASSETS, base);
  }
  assetCache.set(n, { size: meta.size, v: meta.v, data });
  return data;
}
// several at a time (a report with 30 photos used to fetch them one after the other)
async function getAssets(names, at = 6) {
  const out = new Array(names.length);
  let i = 0;
  const one = async () => {
    while (i < names.length) {
      const k = i++;
      try {
        out[k] = await getAsset(names[k]);
      } catch {
        out[k] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(at, names.length) }, one));
  return out;
}
