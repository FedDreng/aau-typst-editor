/*
 * Uploading files by dragging them in or choosing them, and putting a picture in
 * where it is dropped in the editor.
 */

const IMG_RE = /\.(png|jpe?g|gif|svg|webp)$/i,
  OK_RE = /\.(png|jpe?g|gif|svg|webp|pdf|csv|json|txt|bib|yml|yaml|typ|md|final)$/i;
const cleanName = (n) => {
  const c = String(n)
    .replace(/[^\w\- .]/g, '_')
    .trim();
  if (!OK_RE.test(c)) throw new Error('"' + n + '" is not a supported file type');
  if (c.length > 60) throw new Error('"' + n + '" has too long a name (max 60 characters)');
  return c;
};
const freeName = (n) => {
  const m = /^(.*?)(\.[^.]+)$/.exec(n);
  let i = 2,
    c;
  do {
    c = m[1] + '-' + i + m[2];
    i++;
  } while (files.has(c) || assets.has(c));
  return c;
};
async function uploadFiles(fl, prefix = '', policy) {
  fl = await spConvertFiles(fl);
  const added = [];
  for (const f of fl) {
    try {
      let n = prefix + (f._dir || '') + cleanName(f.name);
      if (f.size > 10e6) throw new Error('"' + f.name + '" is over 10 MB');
      const isTyp = /\.(typ|bib|yml|yaml|csv|json|txt|md|final)$/i.test(n);
      let replace = false;
      if (files.has(n) || assets.has(n)) {
        const a =
          policy ||
          (await askChoice(
            '"' + n + '" already exists',
            'What should happen to the file you dropped?',
            [
              {
                v: 'replace',
                t: 'Replace the existing file',
                d: 'Everyone in the project gets the new version',
                primary: true,
              },
              { v: 'both', t: 'Keep both', d: 'Saved as ' + freeName(n) },
              { v: 'skip', t: 'Skip this file' },
            ],
          ));
        if (a === null || a === 'skip') continue;
        if (a === 'both') n = freeName(n);
        else replace = true;
        if (replace && files.has(n) !== isTyp) {
          toast('"' + n + '" exists as a different kind of file');
          continue;
        }
      }
      if (isTyp) {
        const txt = await f.text();
        if (replace) {
          const t = files.get(n);
          ydoc.transact(() => {
            t.delete(0, t.length);
            t.insert(0, txt);
          });
        } else files.set(n, new Y.Text(txt));
      } else {
        await api(
          'POST',
          `asset/${proj.code}/${encodeURIComponent(n)}`,
          await f.arrayBuffer(),
          'bin-up',
        );
        assets.set(n, { size: f.size, v: Date.now() });
        assetCache.delete(n);
      }
      added.push({ n, img: IMG_RE.test(n), orig: f });
    } catch (x) {
      toast(x.message);
    }
  }
  return added;
}
// with a / in front, so the path works from a file in any folder
function imageSnippet(n, kind) {
  n = '/' + n;
  if (kind === 'sized') return `#image("${n}", width: 100%)`;
  if (kind === 'figure') return `#figure(\n  image("${n}", width: 80%),\n  caption: [Caption],\n)`;
  return `#image("${n}")`;
}
async function handleDrop(fl, pos, prefix = '') {
  if (!proj || !proj.canEdit) {
    toast('This project is view-only');
    return;
  }
  if (!fl.length) return;
  if (pos !== 'cursor') {
    fl = await cropProjectImages(fl);
    if (!fl.length) return;
  }
  const v = view,
    imgs = fl.filter((f) => IMG_RE.test(f.name));
  const at =
    pos && v && imgs.length
      ? pos === 'cursor'
        ? v.state.selection.main.head
        : v.posAtCoords({ x: pos.x, y: pos.y })
      : null;
  let kind = 'upload';
  if (at !== null || (pos && v && imgs.length)) {
    const one = imgs.length === 1,
      nm = one ? cleanNameSafe(imgs[0].name) : '';
    kind = await askChoice(
      one ? 'Add image "' + nm + '"' : 'Add ' + imgs.length + ' images',
      'How should it go into your document?',
      [
        {
          v: 'image',
          t: 'Insert as image',
          d: '#image("/' + (nm || 'name.png') + '")',
          primary: true,
        },
        {
          v: 'sized',
          t: 'Insert as full-width image',
          d: '#image("/' + (nm || 'name.png') + '", width: 100%)',
        },
        {
          v: 'figure',
          t: 'Insert as figure with caption',
          d: '#figure(image(...), caption: [...])',
        },
        { v: 'upload', t: 'Only upload it to the project', d: 'Use it later with #image(...)' },
      ],
    );
    if (kind === null) return;
  }
  const pol = await askConflictPolicy(fl, prefix);
  const added = pol === 'abort' ? [] : await uploadFiles(fl, prefix, pol);
  const ins = added.filter((a) => a.img);
  if (kind !== 'upload' && ins.length && v && v === view) {
    const len = v.state.doc.length,
      from = Math.min(at === null ? len : at, len),
      prev = from > 0 ? v.state.doc.sliceString(from - 1, from) : '\n';
    const text =
      (prev === '\n' ? '' : '\n') + ins.map((a) => imageSnippet(a.n, kind)).join('\n\n') + '\n';
    v.dispatch({
      changes: { from, insert: text },
      selection: { anchor: from + text.length },
      scrollIntoView: true,
    });
    v.focus();
  }
  if (added.length)
    toast(added.length === 1 ? 'Added ' + added[0].n : 'Added ' + added.length + ' files');
}
const cleanNameSafe = (n) => {
  try {
    return cleanName(n);
  } catch {
    return n;
  }
};
let dragN = 0;
const dz = $('dropzone');
const hasFiles = (e) =>
  e.dataTransfer &&
  [...e.dataTransfer.types].includes('Files') &&
  (typeof wsTab !== 'function' || wsTab() === 'docs');
const canDrop = () =>
  me && mode === 'editor' && proj && proj.canEdit && !document.querySelector('.modal');
document.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (canDrop()) {
    dragN++;
    dz.style.display = 'flex';
  }
});
document.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = canDrop() ? 'copy' : 'none';
});
document.addEventListener('dragleave', (e) => {
  if (!hasFiles(e) || !canDrop()) return;
  dragN = Math.max(0, dragN - 1);
  if (!dragN) dz.style.display = 'none';
});
document.addEventListener(
  'drop',
  async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragN = 0;
    dz.style.display = 'none';
    if (!me || mode !== 'editor' || !proj) {
      return;
    }
    if (document.querySelector('.modal')) return;
    const inEd = e.target.closest && e.target.closest('#editor');
    const dr = e.target.closest && e.target.closest('[data-dir]');
    const grab = grabDrop(e.dataTransfer);
    try {
      await handleDrop(
        await expandDrop(grab),
        inEd ? { x: e.clientX, y: e.clientY } : null,
        dr ? dr.dataset.dir + '/' : '',
      );
    } catch (x) {
      toast(x.message);
    }
  },
  true,
);
$('up').onchange = async (e) => {
  const fl = [...e.target.files];
  e.target.value = '';
  const pf = upPrefix;
  upPrefix = '';
  try {
    await handleDrop(fl, null, pf);
  } catch (x) {
    toast(x.message);
  }
};
$('upd').onchange = async (e) => {
  const fl = pickedFolder([...e.target.files]);
  e.target.value = '';
  const pf = upPrefix;
  upPrefix = '';
  try {
    await handleDrop(fl, null, pf);
  } catch (x) {
    toast(x.message);
  }
};
