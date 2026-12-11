/*
 * .typ files and folders dropped (or chosen) on the dashboard become projects;
 * inside an open project, dropped folders keep their structure.
 */

const LOOSE_HIDE = (n) => /^(\.|__MACOSX$|node_modules$|thumbs\.db$|desktop\.ini$)/i.test(n);
const LOOSE_OK = /\.(typ|bib|yml|yaml|csv|json|txt|md|final|png|jpe?g|gif|svg|webp|pdf)$/i;
const LOOSE_MAX = 2000;
const projTitle = (n) => zipTitle(String(n).replace(/\.[^./]+$/, '') + '.zip');
const entryFile = (en) => new Promise((ok, no) => en.file(ok, no));
const entryKids = async (en) => {
  const rd = en.createReader(),
    all = [];
  for (;;) {
    const b = await new Promise((ok, no) => rd.readEntries(ok, no));
    if (!b.length) break;
    all.push(...b);
  }
  return all;
};
/* has to run inside the drop event: the browser empties the DataTransfer when the event ends. The
   entries it hands out stay usable afterwards. */
function grabDrop(dt) {
  const ents = [];
  try {
    for (const it of [...((dt && dt.items) || [])]) {
      if (it.kind !== 'file') continue;
      const en = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
      if (en) ents.push(en);
    }
  } catch {}
  return { ents, files: [...((dt && dt.files) || [])] };
}
/* what was dropped, with folders opened: [{path:'dir/sub/file.typ',file}] (hidden files, .git and
   node_modules are left out) */
async function walkDrop(grab) {
  const out = [];
  let n = 0;
  const walk = async (en, base) => {
    if (n > LOOSE_MAX || LOOSE_HIDE(en.name)) return;
    if (en.isFile) {
      n++;
      try {
        out.push({ path: base + en.name, file: await entryFile(en) });
      } catch {}
    } else if (en.isDirectory) {
      for (const k of await entryKids(en)) await walk(k, base + en.name + '/');
    }
  };
  if (grab.ents.length) {
    for (const en of grab.ents) await walk(en, '');
  } else for (const f of grab.files) if (!LOOSE_HIDE(f.name)) out.push({ path: f.name, file: f });
  if (n > LOOSE_MAX) toast('That is a lot of files. Only the first ' + LOOSE_MAX + ' were read.');
  return out;
}
/* what a file picker returned (webkitRelativePath is filled in when a folder was chosen) */
function pickedItems(fl, dir) {
  return fl
    .map((f) => ({ path: (dir && f.webkitRelativePath) || f.name, file: f }))
    .filter((x) => !x.path.split('/').some(LOOSE_HIDE));
}
/* the one entry point for the dashboard: zips go to the zip importer, loose files and folders
   become projects */
async function importItems(items, ctx) {
  items = (items || []).filter((x) => x && x.file);
  if (!items.length) return;
  /* a .final or .fountain file becomes a screenplay project of its own */
  const spItems = items.filter((x) => !x.path.includes('/') && /\.(final|fountain)$/i.test(x.path));
  if (spItems.length) {
    items = items.filter((x) => !spItems.includes(x));
    await importScreenplays(spItems, ctx);
    if (!items.length) return;
  }
  const zips = [],
    rest = [];
  for (const x of items) {
    if (!x.path.includes('/') && isZip(x.file)) zips.push(x.file);
    else rest.push(x);
  }
  const groups = [],
    byDir = new Map(),
    loose = [];
  for (const x of rest) {
    const i = x.path.indexOf('/');
    if (i < 0) loose.push(x);
    else {
      const d = x.path.slice(0, i);
      if (!byDir.has(d)) byDir.set(d, []);
      byDir.get(d).push({ path: x.path.slice(i + 1), file: x.file });
    }
  }
  for (const [d, fl] of byDir) groups.push({ name: d, title: projTitle(d), files: fl });
  if (loose.length) {
    const typ = loose.filter((x) => /\.typ$/i.test(x.path));
    if (typ.length > 1 && !typ.some((x) => /^main\.typ$/i.test(x.path))) {
      const c = await askChoice(
        typ.length + ' Typst files',
        'Should they become one project, or should every .typ file be a project of its own?',
        [
          {
            v: 'one',
            t: 'One project with all of them',
            d: 'The editor picks the main document; the others can be included from it',
            primary: true,
          },
          {
            v: 'each',
            t: 'A separate project for each file',
            d: 'Pictures and data files you dropped are copied into each project',
          },
        ],
      );
      if (c === null) return;
      if (c === 'each') {
        const shared = loose.filter((x) => !/\.typ$/i.test(x.path));
        for (const t of typ)
          groups.push({ name: t.path, title: projTitle(t.path), files: [t, ...shared] });
      } else groups.push({ name: typ.length + ' files', title: 'Imported project', files: loose });
    } else
      groups.push({
        name: typ.length === 1 ? typ[0].path : loose.length + ' files',
        title: typ.length === 1 ? projTitle(typ[0].path) : 'Imported project',
        files: loose,
      });
  }
  if (!zips.length && !groups.some((g) => g.files.some((x) => /\.typ$/i.test(x.path)))) {
    toast(
      'No Typst file (.typ) found. Drop a .typ file, a folder with your .typ files, or a .zip.',
    );
    return;
  }
  if (zips.length) await importZips(zips, ctx);
  if (groups.length) await importLoose(groups, ctx);
}
async function importScreenplays(list, ctx) {
  const groups = [];
  for (const x of list) {
    try {
      const g = await spProjectFiles(x.file);
      groups.push({ name: x.path, title: g.title, files: g.files });
    } catch (e) {
      toast(e.message);
    }
  }
  if (groups.length) await importLoose(groups, ctx);
}
async function importLoose(groups, ctx) {
  const sc = ctx ? ctx.scope : scope,
    fo = ctx ? ctx.folder : folder;
  const left = [];
  groups = groups.map((g) => {
    const keep = [];
    for (const x of g.files) {
      if (LOOSE_OK.test(x.path)) keep.push(x);
      else left.push(x.path);
    }
    return Object.assign({}, g, { files: keep, hasTyp: keep.some((x) => /\.typ$/i.test(x.path)) });
  });
  const skipNoTyp = groups.filter((g) => !g.hasTyp);
  groups = groups.filter((g) => g.hasTyp);
  if (!groups.length) {
    toast(
      'No Typst file (.typ) found in ' +
        (skipNoTyp[0] ? skipNoTyp[0].name : 'what you dropped') +
        '.',
    );
    return;
  }
  const total = groups.reduce(
    (a, g) =>
      Math.max(
        a,
        g.files.reduce((b, x) => b + x.file.size, 0),
      ),
    0,
  );
  if (total > ZIP_MAX) {
    await modal((c, done) => {
      c.innerHTML =
        '<b>That is too large</b><p class="mm">One project would be over ' +
        ZIP_MAX / 1e6 +
        ' MB. Leave out big files (for example videos or fonts) and try again.</p>' +
        '<div class="row"><button class="primary" data-r="x">OK</button></div>';
      c.querySelector('[data-r=x]').onclick = () => done(null);
    });
    return;
  }
  const where = await importWhere(sc, fo);
  let titles;
  if (groups.length === 1) {
    const g = groups[0],
      n = g.files.length;
    const t = await askText('New project from “' + g.name + '”', {
      value: g.title,
      ok: 'Create',
      label:
        (n === 1 ? 'The file becomes' : 'The ' + n + ' files become') +
        ' a new project in ' +
        where +
        '. What should it be called?',
    });
    if (!t) return;
    titles = [t];
  } else {
    if (
      !(await askConfirm(
        'Create ' + groups.length + ' projects',
        'Each of them becomes its own new project in ' + where + '.',
        { ok: 'Create' },
      ))
    )
      return;
    titles = groups.map((g) => g.title);
  }
  const bz = busyBox(
    'Creating…',
    groups.length === 1 ? 'Reading your files and creating the project' : 'Starting',
  );
  const results = [];
  try {
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      bz.set(
        groups.length > 1
          ? 'Project ' + (i + 1) + ' of ' + groups.length + ': ' + g.name
          : 'Reading your files and creating the project',
      );
      try {
        const entries = [];
        for (const x of g.files) entries.push([x.path, new Uint8Array(await x.file.arrayBuffer())]);
        entries.sort((a, b) => a[0].localeCompare(b[0]));
        const zip = makeZip(entries);
        const q =
          'import?title=' +
          encodeURIComponent(titles[i]) +
          (sc ? '&team=' + encodeURIComponent(sc) : '') +
          (fo ? '&folder=' + encodeURIComponent(fo) : '');
        const r = await api('POST', q, await zip.arrayBuffer(), 'bin-up');
        if (left.length && r.import) {
          r.import.skipped = [...left.slice(0, 30), ...(r.import.skipped || [])].slice(0, 30);
          r.import.skippedCount = (r.import.skippedCount || 0) + left.length;
        }
        results.push({ f: g.name, r });
      } catch (x) {
        results.push({ f: g.name, err: x.message });
      }
    }
  } finally {
    bz.stop();
  }
  return importFinish(results);
}

/* ---------- inside an open project: folders (dropped or chosen) keep their structure ---------- */
const cleanDirName = (s) =>
  String(s)
    .replace(/[^\w\- .]/g, '_')
    .trim()
    .slice(0, 60);
function dirOf(path) {
  return String(path).split('/').slice(0, -1).map(cleanDirName).filter(Boolean).join('/');
}
/* dropped items -> plain File objects; files inside folders carry their folder in f._dir
   ("images/photos/") */
async function expandDrop(grab) {
  if (!grab.ents.some((e) => e.isDirectory)) return grab.files;
  const items = await walkDrop(grab),
    out = [],
    left = [];
  for (const x of items) {
    const top = !x.path.includes('/');
    if (!top && !OK_RE.test(x.path)) {
      left.push(x.path);
      continue;
    }
    if (!top) {
      const d = dirOf(x.path);
      x.file._dir = d ? d + '/' : '';
    }
    out.push(x.file);
  }
  if (left.length)
    toast(
      'Left out ' +
        left.length +
        ' file' +
        (left.length === 1 ? '' : 's') +
        ' the editor cannot use (' +
        [...new Set(left.map((p) => (/\.[^./]+$/.exec(p) || ['no extension'])[0].toLowerCase()))]
          .slice(0, 5)
          .join(', ') +
        ')',
    );
  return out;
}
/* several files that already exist: ask once instead of once per file */
async function askConflictPolicy(fl, prefix) {
  const clash = fl.filter((f) => {
    try {
      const n = prefix + (f._dir || '') + cleanName(f.name);
      return files.has(n) || assets.has(n);
    } catch {
      return false;
    }
  });
  if (clash.length < 2) return undefined;
  const a = await askChoice(
    clash.length + ' of these files already exist',
    'What should happen to the files that are already in the project?',
    [
      {
        v: 'replace',
        t: 'Replace them',
        d: 'Everyone in the project gets the new versions',
        primary: true,
      },
      { v: 'both', t: 'Keep both', d: 'The new ones are saved with a number added to the name' },
      { v: 'skip', t: 'Skip those files', d: 'Only files that are new are added' },
    ],
  );
  return a === null ? 'abort' : a;
}
function pickedFolder(fl) {
  const out = [],
    left = [];
  for (const f of fl) {
    const rel = f.webkitRelativePath || f.name;
    if (rel.split('/').some(LOOSE_HIDE)) continue;
    if (!OK_RE.test(rel)) {
      left.push(rel);
      continue;
    }
    const d = dirOf(rel);
    f._dir = d ? d + '/' : '';
    out.push(f);
  }
  if (left.length)
    toast(
      'Left out ' +
        left.length +
        ' file' +
        (left.length === 1 ? '' : 's') +
        ' the editor cannot use',
    );
  return out;
}
/* the Upload button asks whether to add files or a whole folder */
async function upMenu(anchor, prefix) {
  upPrefix = prefix || '';
  let v = 'files';
  try {
    v = await wsMenu(
      anchor,
      [
        { v: 'files', t: 'Upload files…', ic: 'plus' },
        { v: 'folder', t: 'Upload a folder…', ic: 'group' },
      ],
      { w: 190 },
    );
  } catch {}
  if (!v) {
    upPrefix = '';
    return;
  }
  $(v === 'folder' ? 'upd' : 'up').click();
}
