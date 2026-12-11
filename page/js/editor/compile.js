/*
 * Compiling: Typst runs in the browser and makes the preview. Errors and hints
 * on how to fix them, and downloads: PDF, PDF/A, and the project as a .zip.
 */

const statusEl = $('status'),
  err = $('err');
let errList = [];
function parseLoc(d) {
  const name = String((d && d.path) || '').replace(/^\/+/, '');
  if (!name || !files || !files.has(name)) return null;
  const m = /^(\d+):(\d+)(?:-(\d+):(\d+))?$/.exec(String(d.range || '').trim());
  return m
    ? { name, l1: +m[1], c1: +m[2], l2: +(m[3] || m[1]), c2: +(m[4] || m[2]) }
    : { name, l1: 0, c1: 0, l2: 0, c2: 0 };
}
function lcToPos(t, l, c) {
  let pos = 0;
  for (let i = 0; i < l; i++) {
    const n = t.indexOf('\n', pos);
    if (n < 0) return t.length;
    pos = n + 1;
  }
  return Math.min(pos + Math.max(0, c), t.length);
}
function goToError(i) {
  const d = errList[i],
    loc = parseLoc(d);
  if (!loc) return;
  if (active !== loc.name) openFile(loc.name);
  if (!view) return;
  const t = files.get(loc.name).toString(),
    a = lcToPos(t, loc.l1, loc.c1);
  let b = lcToPos(t, loc.l2, loc.c2);
  if (b < a) b = a;
  view.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true });
  view.focus();
}
function setErr(text, n, diags) {
  errList = (Array.isArray(diags) ? diags : []).map(niceDiag);
  if (errList.length) {
    err.innerHTML = errList
      .map((d, i) => {
        const loc = parseLoc(d),
          sev = String(d.severity || 'error');
        const hints =
          Array.isArray(d.hints) && d.hints.length
            ? '<div class="eh2">' + d.hints.map((x) => 'hint: ' + esc(x)).join('<br>') + '</div>'
            : '';
        return (
          `<div class="eit${loc ? ' go' : ''}${sev === 'hint' ? ' hn' : ''}${sev === 'warning' ? ' wn' : ''}"` +
          (loc ? ` data-ei="${i}" tabindex="0" role="button" title="Go to this error"` : '') +
          `><div class="eh"><b class="sv ${esc(sev)}">${esc(sev)}</b>` +
          (loc
            ? `<span class="loc">${esc(loc.name)} · line ${loc.l1 + 1}</span>`
            : d.path
              ? `<span class="loc">${esc(d.path)}</span>`
              : '') +
          `</div><div class="em">${esc(d.message || '')}</div>${hints}</div>`
        );
      })
      .join('');
    const ph = pkgHint(errList.map((d) => d.message || '').join(' '));
    if (ph)
      err.insertAdjacentHTML(
        'beforeend',
        '<div class="eh2" style="margin-top:8px">' + esc(ph.trim()) + '</div>',
      );
  } else err.textContent = text;
  const b = $('errbtn');
  b.style.display = 'inline-flex';
  b.querySelector('b').textContent = n > 99 ? '99+' : n;
  b.title = n + (n === 1 ? ' error' : ' errors') + ' - click to show';
  statusEl.textContent = 'Error';
  paintDiags();
}
function clearErr() {
  errList = [];
  paintDiags();
  err.style.display = 'none';
  err.textContent = '';
  $('errbtn').style.display = 'none';
  $('errbtn').classList.remove('on');
}
err.addEventListener('click', (e) => {
  const it = e.target.closest('[data-ei]');
  if (it) goToError(+it.dataset.ei);
});
err.addEventListener('keydown', (e) => {
  const it = e.target.closest && e.target.closest('[data-ei]');
  if (it && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    goToError(+it.dataset.ei);
  }
});
$('errbtn').onclick = (e) => {
  e.stopPropagation();
  const on = err.style.display !== 'block';
  err.style.display = on ? 'block' : 'none';
  $('errbtn').classList.toggle('on', on);
};
document.addEventListener('click', (e) => {
  if (err.style.display === 'block' && !e.target.closest('#err,#errbtn')) {
    err.style.display = 'none';
    $('errbtn').classList.remove('on');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && err.style.display === 'block' && !document.querySelector('.modal')) {
    err.style.display = 'none';
    $('errbtn').classList.remove('on');
  }
});
function pkgHint(t) {
  return /package|@preview/i.test(t) &&
    /(download|network|fetch|not found|failed|unavailable|could not)/i.test(t)
    ? '\n\n' +
        'Hint: this package could not be loaded. Check the package name and version, ' +
        'and that the server can reach packages.typst.org, or put the .tar.gz file ' +
        "of the package in the server's pkg folder (see the Packages tab for what " +
        'is bundled).'
    : '';
}
function fmtErr(e) {
  const r = fmtErr0(e);
  return r + pkgHint(r);
}
function fmtErr0(e) {
  if (Array.isArray(e))
    return e
      .map(
        (d) =>
          (d.severity || 'error') +
          ': ' +
          (d.message || JSON.stringify(d)) +
          (d.path ? '\n  at ' + d.path : '') +
          (d.range ? ' ' + d.range : ''),
      )
      .join('\n\n');
  return e && e.message ? e.message : String(e);
}
let cdelay = 450,
  lastSvg = '';
function schedule() {
  clearTimeout(ctimer);
  if (proj && proj.ws) return;
  ctimer = setTimeout(compile, cdelay);
}
async function getAsset(n) {
  const meta = assets.get(n) || {},
    key = n;
  const c = assetCache.get(key);
  if (c && c.size === meta.size && c.v === meta.v) return c.data;
  const data = new Uint8Array(
    await api('GET', `asset/${proj.code}/${encodeURIComponent(n)}`, null, 'bin'),
  );
  assetCache.set(key, { size: meta.size, v: meta.v, data });
  return data;
}
let warmP = Promise.resolve();
async function prepare() {
  try {
    await warmP;
  } catch {
    warmP = Promise.resolve();
  }
  await $typst.resetShadow();
  for (const [n, t] of files.entries()) await $typst.addSource('/' + n, t.toString());
  for (const n of assets.keys()) {
    try {
      $typst.mapShadow('/' + n, await getAsset(n));
    } catch {}
  }
}
async function diagnose() {
  try {
    const c = await $typst.getCompiler(),
      o = await c.compile({ mainFilePath: '/' + previewName(), diagnostics: 'full' });
    const rank = { error: 0, warning: 1, hint: 2 };
    return (o.diagnostics || [])
      .slice()
      .sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3));
  } catch {
    return null;
  }
}
async function compile() {
  if (
    ready &&
    proj &&
    !proj.ws &&
    files &&
    provider &&
    provider.synced &&
    !files.has(previewName())
  ) {
    const w = $('view').querySelector('.pv-wait');
    if (w) w.textContent = 'Nothing to preview yet: add a .typ file to the project.';
  }
  if (!ready || !proj || !files || !files.has(previewName())) return;
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  again = false;
  statusEl.textContent = 'Compiling…';
  const pk = proj.code + '/' + previewName(),
    same = () => proj && proj.code + '/' + previewName() === pk;
  if (pk !== pvShown) {
    const w = $('view').querySelector('.pv-wait');
    if (!w || w.dataset.k !== pk) pvBlank('Compiling ' + previewName() + '…', pk);
  }
  const t0 = performance.now();
  try {
    await prepare();
    const svg = await $typst.svg({ mainFilePath: '/' + previewName() });
    if (!same()) {
      busy = false;
      compile();
      return;
    }
    if (svg !== lastSvg) {
      const rp = renderPreview(svg);
      if (rp && rp.then) await rp;
      lastSvg = svg;
    }
    pvShown = pk;
    cdelay = Math.max(400, Math.min(1500, Math.round((performance.now() - t0) * 0.6) + 200));
    clearErr();
    statusEl.textContent = 'Compiled';
    if (!localPrev) scheduleThumb();
  } catch (e) {
    if (!same()) {
      busy = false;
      compile();
      return;
    }
    const d = await diagnose();
    if (d && d.length)
      setErr(fmtErr(d), Math.max(1, d.filter((x) => x.severity === 'error').length), d);
    else setErr(fmtErr(e), Array.isArray(e) ? Math.max(1, e.length) : 1, e);
    if (pk !== pvShown) {
      if (!$('view').querySelector('.pv-wait')) pvBlank('', pk);
      const w = $('view').querySelector('.pv-wait');
      if (w) w.dataset.k = pk;
      if (w)
        w.textContent =
          'There are errors in ' + previewName() + '. The preview appears once they are fixed.';
    }
  }
  busy = false;
  if (again) compile();
}
const dl = (name, blob) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const safe = (s) => (s || 'document').replace(/[\\/:*?"<>|]/g, '_');
async function downloadPdf(std) {
  if (!ready || !proj) return;
  if (supLimited()) {
    toast('The PDF is not available with this link. Export the pages as PNG or SVG instead.');
    return;
  }
  statusEl.textContent = std ? 'Exporting PDF/A…' : 'Exporting PDF…';
  try {
    await prepare();
    let bytes;
    if (std) {
      const c = await $typst.getCompiler();
      bytes = await c.runWithWorld(
        { mainFilePath: '/' + mainName(), diagnostics: 'none' },
        async (w) => {
          const k = Object.getOwnPropertySymbols(w)[0];
          w[k].set_pdf_opts({ pdf_standard: std });
          const r = await w.pdf({ diagnostics: 'none' });
          return r && r.result ? r.result : r;
        },
      );
      if (!bytes || !bytes.length) throw new Error('The compiler returned no PDF');
    } else bytes = await $typst.pdf({ mainFilePath: '/' + mainName() });
    dl(
      safe(proj.title) + (std ? '-PDFA' : '') + '.pdf',
      new Blob([bytes], { type: 'application/pdf' }),
    );
    statusEl.textContent = std ? 'PDF/A exported' : 'PDF exported';
  } catch (e) {
    let msg = e && e.message ? e.message : String(e);
    if (std) {
      const m = /message: "([^"]+)"/.exec(msg);
      statusEl.textContent = '';
      toast('PDF/A export failed: ' + (m ? m[1] : msg).slice(0, 200));
      return;
    }
    setErr(fmtErr(e), Array.isArray(e) ? Math.max(1, e.length) : 1, e);
  }
}
/* minimal ZIP writer (stored, no compression) so no library is needed */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function makeZip(entries) {
  const te = new TextEncoder(),
    parts = [],
    cd = [];
  let off = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const [name, data] of entries) {
    const nm = te.encode(name),
      crc = crc32(data),
      h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true);
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, nm.length, true);
    h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nm.length, true);
    c.setUint32(42, off, true);
    cd.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  let cdSize = 0;
  for (const x of cd) cdSize += x.length;
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true);
  e.setUint16(10, entries.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, off, true);
  return new Blob([...parts, ...cd, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function downloadZip() {
  if (!proj || !files) return;
  statusEl.textContent = 'Preparing ZIP…';
  try {
    const te = new TextEncoder(),
      entries = [];
    files.forEach((t, n) => entries.push([n, te.encode(t.toString())]));
    for (const n of assets.keys()) {
      try {
        entries.push([n, await getAsset(n)]);
      } catch {
        toast('Could not include ' + n);
      }
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]));
    dl(safe(proj.title) + '.zip', makeZip(entries));
    statusEl.textContent = 'ZIP saved';
  } catch (e) {
    toast(e.message);
    statusEl.textContent = 'Error';
  }
}
const dlMenu = $('dlmenu');
$('dl').onclick = (e) => {
  e.stopPropagation();
  dlMenu.hidden = !dlMenu.hidden;
};
dlMenu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dl]');
  if (!b) return;
  dlMenu.hidden = true;
  b.dataset.dl === 'pdf'
    ? downloadPdf()
    : b.dataset.dl === 'pdfa'
      ? downloadPdf('a-2b')
      : b.dataset.dl === 'zip'
        ? downloadZip()
        : exportPages(b.dataset.dl);
});
document.addEventListener('click', () => {
  dlMenu.hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dlMenu.hidden = true;
});
