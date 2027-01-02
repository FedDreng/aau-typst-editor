/*
 * Importing a project from a .zip file (for example one exported from
 * typst.app): drop it on the dashboard or press Import zip.
 */

const ZIP_MAX = 60e6;
const isZip = (f) => /\.zip$/i.test(f.name) || /^application\/(x-)?zip(-compressed)?$/.test(f.type);
function busyBox(title, msg) {
  let stop = () => {};
  const p = modal((c, done) => {
    stop = done;
    c.classList.add('busybox');
    c.innerHTML =
      '<b>' + esc(title) + '</b><p class="mm">' + esc(msg) + '</p><div class="indet"><i></i></div>';
  });
  return {
    stop: () => stop(null),
    set: (m) => {
      const el = document.querySelector('.busybox .mm');
      if (el) el.textContent = m;
    },
    p,
  };
}
function pickZips() {
  askChoice('Start a project from files', 'You can also drop files or a folder onto this page.', [
    {
      v: 'files',
      t: 'A .zip, .typ files or a screenplay',
      d: 'A project zip, your .typ files with their images and .bib files, or a .final / .fountain screenplay',
      primary: true,
    },
    { v: 'folder', t: 'A folder', d: 'Everything inside the folder becomes the project' },
  ]).then((v) => {
    if (v) pickImport(v === 'folder');
  });
}
function pickImport(dir) {
  const i = document.createElement('input');
  i.type = 'file';
  i.multiple = true;
  i.style.display = 'none';
  if (dir) i.webkitdirectory = true;
  else
    i.accept =
      '.zip,application/zip,.typ,.final,.fountain,.bib,.csv,.json,.txt,.md,.yml,.yaml,.png,.jpg,.jpeg,.gif,.svg,.webp,.pdf';
  i.onchange = () => {
    const fl = [...i.files];
    i.remove();
    if (fl.length) importItems(pickedItems(fl, dir)).catch((x) => toast(x.message));
  };
  document.body.appendChild(i);
  i.click();
}
const zipTitle = (n) =>
  n
    .replace(/\.zip$/i, '')
    .replace(/[-_ ]+(export|download|backup)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim() || 'Imported project';
function importReport(results) {
  const ok = results.filter((x) => x.r),
    bad = results.filter((x) => x.err);
  const ul = (a) => '<ul class="implist">' + a.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
  const more = (n, shown) =>
    n > shown ? '<li class="mm">… and ' + (n - shown) + ' more</li>' : '';
  let h = '';
  for (const { f, r } of ok) {
    const s = r.import || {};
    h +=
      '<div class="impone"><b>' +
      esc(r.title) +
      '</b> <span class="mm">' +
      (s.files || 0) +
      ' file' +
      ((s.files || 0) === 1 ? '' : 's') +
      ' imported' +
      (s.main ? ' · main document: ' + esc(s.main) : '') +
      '</span>';
    if (s.renamedCount)
      h +=
        '<p class="mm">Renamed so the editor can use them (the references in your ' +
        'documents were updated):</p><ul class="implist">' +
        s.renamed.map(([a, b]) => '<li>' + esc(a) + ' → ' + esc(b) + '</li>').join('') +
        more(s.renamedCount, s.renamed.length) +
        '</ul>';
    if (s.skippedCount)
      h +=
        '<p class="mm">Left out, because the editor cannot use these file types yet:</p>' +
        '<ul class="implist">' +
        s.skipped.map((x) => '<li>' + esc(x) + '</li>').join('') +
        more(s.skippedCount, s.skipped.length) +
        '</ul>';
    if (s.converted && s.converted.length)
      h +=
        '<p class="mm">Converted from the old Windows text encoding: ' +
        s.converted.map(esc).join(', ') +
        '</p>';
    h += '</div>';
  }
  for (const { f, err } of bad)
    h +=
      '<div class="impone"><b>' +
      esc(f) +
      '</b><p class="mm impbad">Could not be imported: ' +
      esc(err) +
      '</p></div>';
  return h;
}
async function importZips(all, ctx) {
  const sc = ctx ? ctx.scope : scope,
    fo = ctx ? ctx.folder : folder;
  const fl = [...all].filter(isZip);
  if (!fl.length) {
    toast('Drop a .zip file to import a Typst project');
    return;
  }
  const big = fl.filter((f) => f.size > ZIP_MAX);
  if (big.length) {
    await modal((c, done) => {
      c.innerHTML =
        '<b>That zip is too large</b><p class="mm">' +
        esc(big.map((f) => f.name).join(', ')) +
        ' is over ' +
        ZIP_MAX / 1e6 +
        ' MB. Remove big files (for example videos or fonts) from the zip and try ' +
        'again.</p><div class="row">' +
        '<button class="primary" data-r="x">OK</button></div>';
      c.querySelector('[data-r=x]').onclick = () => done(null);
    });
    return;
  }
  const where = await importWhere(sc, fo);
  let titles;
  if (fl.length === 1) {
    const t = await askText('Import “' + fl[0].name + '”', {
      value: zipTitle(fl[0].name),
      ok: 'Import',
      label:
        'The files in the zip become a new project in ' + where + '. What should it be called?',
    });
    if (!t) return;
    titles = [t];
  } else {
    if (
      !(await askConfirm(
        'Import ' + fl.length + ' projects',
        'Every zip file becomes its own new project in ' + where + '.',
        { ok: 'Import' },
      ))
    )
      return;
    titles = fl.map((f) => zipTitle(f.name));
  }
  const bz = busyBox(
    'Importing…',
    fl.length === 1 ? 'Reading ' + fl[0].name + ' and creating the project' : 'Starting',
  );
  const results = [];
  try {
    for (let i = 0; i < fl.length; i++) {
      bz.set(
        fl.length > 1
          ? 'Project ' + (i + 1) + ' of ' + fl.length + ': ' + fl[i].name
          : 'Reading ' + fl[i].name + ' and creating the project',
      );
      try {
        const q =
          'import?title=' +
          encodeURIComponent(titles[i]) +
          (sc ? '&team=' + encodeURIComponent(sc) : '') +
          (fo ? '&folder=' + encodeURIComponent(fo) : '');
        results.push({
          f: fl[i].name,
          r: await api('POST', q, await fl[i].arrayBuffer(), 'bin-up'),
        });
      } catch (x) {
        results.push({ f: fl[i].name, err: x.message });
      }
    }
  } finally {
    bz.stop();
  }
  return importFinish(results);
}
async function importWhere(sc, fo) {
  let tn = '';
  if (sc) {
    const f = dd && (dd.teams || []).find((t) => t.code === sc);
    tn = f ? f.name : '';
    if (!tn) {
      try {
        tn = (await api('GET', 'dash?team=' + encodeURIComponent(sc))).team.name;
      } catch {}
    }
  }
  return sc ? 'the team “' + (tn || sc) + '”' : fo ? 'this folder' : 'your projects';
}
async function importFinish(results) {
  const ok = results.filter((x) => x.r);
  const notes = ok.some(
    (x) =>
      x.r.import &&
      (x.r.import.renamedCount || x.r.import.skippedCount || (x.r.import.converted || []).length),
  );
  if (ok.length === 1 && results.length === 1 && !notes) {
    await openProject(ok[0].r.code);
    toast('Imported “' + ok[0].r.title + '”');
    return;
  }
  if (notes || results.some((x) => x.err)) {
    const go = await modal((c, done) => {
      c.classList.add('impcard');
      c.innerHTML =
        '<b>' +
        (ok.length
          ? 'Imported ' +
            (ok.length === 1 ? '“' + esc(ok[0].r.title) + '”' : ok.length + ' projects')
          : 'Nothing was imported') +
        '</b><div class="impbody">' +
        importReport(results) +
        '</div><div class="row"><button data-r="x">' +
        (ok.length === 1 ? 'Stay here' : 'Close') +
        '</button>' +
        (ok.length === 1 ? '<button class="primary" data-r="ok">Open project</button>' : '') +
        '</div>';
      c.querySelector('[data-r=x]').onclick = () => done(null);
      const b = c.querySelector('[data-r=ok]');
      if (b) {
        b.onclick = () => done(true);
        b.focus();
      }
    });
    if (go === true && ok.length === 1) {
      await openProject(ok[0].r.code);
      return;
    }
  } else toast('Imported ' + ok.length + ' projects');
  await loadDash();
}
// dropping a zip anywhere on the dashboard
const zdz = document.createElement('div');
zdz.id = 'dropzip';
zdz.innerHTML =
  '<span>Drop a .zip, .typ files, a screenplay (.final or .fountain) or a folder ' +
  'to start a new project<small>For example a project you exported from typst.app, ' +
  'or a folder with your main.typ</small></span>';
document.body.appendChild(zdz);
let zipDrag = 0;
const zipDrop = (e) =>
  me &&
  mode === 'dash' &&
  e.dataTransfer &&
  [...e.dataTransfer.types].includes('Files') &&
  !document.querySelector('.modal');
document.addEventListener(
  'dragenter',
  (e) => {
    if (!zipDrop(e)) return;
    e.preventDefault();
    zipDrag++;
    zdz.style.display = 'flex';
  },
  true,
);
document.addEventListener(
  'dragover',
  (e) => {
    if (!zipDrop(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  },
  true,
);
document.addEventListener(
  'dragleave',
  (e) => {
    if (!zipDrop(e)) return;
    zipDrag = Math.max(0, zipDrag - 1);
    if (!zipDrag) zdz.style.display = 'none';
  },
  true,
);
// a zip dropped onto an open project: offer to import it as a new project (in the same team)
// instead of adding it as a file
document.addEventListener(
  'drop',
  (e) => {
    if (
      !me ||
      mode !== 'editor' ||
      !proj ||
      document.querySelector('.modal') ||
      !e.dataTransfer ||
      !e.dataTransfer.files.length ||
      ![...e.dataTransfer.files].every(isZip)
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const dz0 = document.getElementById('dropzone');
    if (dz0) dz0.style.display = 'none';
    importZips([...e.dataTransfer.files], { scope: proj.team || '', folder: null }).catch((x) =>
      toast(x.message),
    );
  },
  true,
);
document.addEventListener(
  'drop',
  (e) => {
    if (!zipDrop(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    zipDrag = 0;
    zdz.style.display = 'none';
    const g = grabDrop(e.dataTransfer);
    walkDrop(g)
      .then((items) => importItems(items))
      .catch((x) => toast(x.message));
  },
  true,
);
