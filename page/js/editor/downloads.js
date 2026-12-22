/*
 * The Download button: the PDF (also PDF/A) and the project as a .zip. PNG and SVG pages are in
 * search-chat-export.js.
 */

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
  sayStatus(std ? 'Exporting PDF/A…' : 'Exporting PDF…');
  try {
    const bytes = await withTypst(() => pdfBytes(std));
    dl(
      safe(proj.title) + (std ? '-PDFA' : '') + '.pdf',
      new Blob([bytes], { type: 'application/pdf' }),
    );
    sayStatus(std ? 'PDF/A exported' : 'PDF exported');
  } catch (e) {
    let msg = e && e.message ? e.message : String(e);
    if (std) {
      const m = /message: "([^"]+)"/.exec(msg);
      sayStatus('');
      toast('PDF/A export failed: ' + (m ? m[1] : msg).slice(0, 200));
      return;
    }
    setErr(fmtErr(e), Array.isArray(e) ? Math.max(1, e.length) : 1, e);
  }
}
// the PDF of the main file (PDF/A when `std` is set); run it inside withTypst
async function pdfBytes(std) {
  await prepare(true);
  let bytes;
  if (std && $typst.pdfA) bytes = await $typst.pdfA({ mainFilePath: '/' + mainName() }, std);
  else if (std) {
    // (Typst in the page itself: see loadTypst in boot.js; typst-worker.js does the same)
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
  return bytes;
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
  sayStatus('Preparing ZIP…');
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
    sayStatus('ZIP saved');
  } catch (e) {
    toast(e.message);
    sayStatus('');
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
