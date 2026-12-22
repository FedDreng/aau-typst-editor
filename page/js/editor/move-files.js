/*
 * Moving and renaming files and folders inside a project. Drag a file or folder
 * in the file list onto a folder to put it in there, or onto a file or empty
 * space to put it next to that. Whatever moves, the paths in the .typ files, the
 * main document, comments and your bookmarks follow it.
 */

// ---- names. Folders end in '/' here: folderOf('a/b/c.typ') is 'a/b/', folderOf('c.typ') is ''.

const ASSET_NAME_RE = /^(?!.*\.\.)[\w\- .]+(\/[\w\- .]+)*\.\w+$/; // uploads; text files use fileRe

const folderOf = (n) => (n.includes('/') ? n.slice(0, n.lastIndexOf('/') + 1) : '');
const baseOf = (n) => n.slice(n.lastIndexOf('/') + 1);
// how a file in folder `dir` writes the path of `target`: ('a/', 'a/b.png') → 'b.png',
// ('a/', 'c.png') → '../c.png'
function relPath(dir, target) {
  const from = dir.split('/').filter(Boolean),
    to = target.split('/');
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  return '../'.repeat(from.length - i) + to.slice(i).join('/');
}

// Points the quoted paths in every .typ file at the new places. `moves` maps old path → new path
// of files that have already moved. A .typ file that moved itself also gets its relative paths
// rewritten, because they now start from another folder.
function fixRefs(moves) {
  const oldName = new Map([...moves].map(([o, n]) => [n, o]));
  // every path as it was before the move
  const before = [...files.keys(), ...assets.keys()].map((n) => oldName.get(n) || n);
  files.forEach((t, n) => {
    if (!/\.typ$/i.test(n)) return;
    const oldDir = folderOf(oldName.get(n) || n),
      newDir = folderOf(n),
      s = t.toString(),
      hits = []; // [position, length, new text]
    const find = (written, replacement) => {
      if (written === replacement) return;
      const q = '"' + written + '"';
      for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1))
        hits.push([i + 1, written.length, replacement]);
    };
    for (const old of oldDir === newDir ? moves.keys() : before) {
      const now = moves.get(old) || old,
        rel = relPath(oldDir, old),
        nrel = relPath(newDir, now);
      find('/' + old, '/' + now); // from the project's top folder
      find(rel, nrel);
      if (!rel.startsWith('../')) find('./' + rel, nrel.startsWith('../') ? nrel : './' + nrel);
    }
    // change from the end backwards, so the positions found stay right
    hits.sort((a, b) => b[0] - a[0]);
    const seen = new Set(),
      use = hits.filter((h) => !seen.has(h[0]) && seen.add(h[0]));
    if (use.length)
      t.doc.transact(() => {
        for (const [i, len, text] of use) {
          t.delete(i, len);
          t.insert(i, text);
        }
      });
  });
}

// Moves or renames files: `moves` maps old path → new path, for text files and uploads alike.
// `folders` maps old folder → new folder (without the '/') when whole folders move, so that the
// empty folders inside go along. Returns false, after saying why, if nothing moved.
async function moveFiles(moves, folders = new Map()) {
  if (!proj || !proj.canEdit || !files || !moves.size) return false;
  // check every name first, so a move never stops half-way because of one bad name
  const taken = new Set();
  for (const [o, n] of moves) {
    const isAsset = assets.has(o);
    if (!(isAsset ? ASSET_NAME_RE : fileRe).test(n)) {
      toast(
        isAsset
          ? 'Use letters, numbers, spaces, - and _ and keep an extension'
          : 'Use letters/numbers and keep one of the extensions .typ .bib .yml .csv .json .txt .md .final',
      );
      return false;
    }
    if (files.has(n) || assets.has(n) || taken.has(n)) {
      toast('There is already a file called ' + n);
      return false;
    }
    taken.add(n);
  }
  const done = new Map();

  // uploads (pictures, data files) are on the server: move them there first, one by one
  for (const [o, n] of moves) {
    if (!assets.has(o)) continue;
    try {
      await api('PUT', `asset/${proj.code}/${encodeURIComponent(o)}?to=${encodeURIComponent(n)}`);
    } catch (x) {
      toast(x.message);
      fixRefs(done);
      return done.size > 0;
    }
    if (viewing === o) viewing = n;
    ydoc.transact(() => {
      assets.set(n, assets.get(o));
      assets.delete(o);
    });
    assetCache.delete(o);
    done.set(o, n);
  }

  // text files live in the shared document: copy each to its new name and delete the old one.
  // Comments point into the old text, so note where each one is before it goes.
  const texts = [...moves].filter(([o]) => files.has(o)),
    spots = comments
      .filter((c) => texts.some(([o]) => o === c.file))
      .map((c) => ({ c, from: absOf(c.from, c.file), to: absOf(c.to, c.file) }))
      .filter((x) => x.from != null && x.to != null),
    main = mainName(),
    wasActive = moves.get(active);
  ydoc.transact(() => {
    for (const [o, n] of texts) {
      files.set(n, new Y.Text(files.get(o).toString()));
      files.delete(o);
      done.set(o, n);
    }
    const meta = ydoc.getMap('meta');
    if (moves.has(main)) meta.set('main', moves.get(main));
    else if (moves.has(meta.get('main'))) meta.set('main', moves.get(meta.get('main')));
    // empty folders inside a moved folder go along
    for (const [from, to] of folders)
      for (const d of [...dirs.keys()])
        if (d === from || d.startsWith(from + '/')) {
          dirs.delete(d);
          dirs.set(to + d.slice(from.length), true);
        }
    // a folder that a file was dragged out of stays, even when it is empty now
    for (const [o, n] of moves) {
      const d = folderOf(o).slice(0, -1);
      if (
        d &&
        folderOf(n) !== folderOf(o) &&
        ![...folders.keys()].some((f) => d === f || d.startsWith(f + '/'))
      )
        dirs.set(d, true);
    }
  });
  if (spots.length)
    Promise.all(
      spots.map(({ c, from, to }) => {
        const yt = files.get(moves.get(c.file));
        return api('PUT', 'comments/' + proj.code + '/' + c.id, {
          file: moves.get(c.file),
          from: relEnc(Y.createRelativePositionFromTypeIndex(yt, from)),
          to: relEnc(Y.createRelativePositionFromTypeIndex(yt, to, -1)),
        }).catch(() => {});
      }),
    ).then(loadComments);
  // your own bookmarks (other people's are private, so theirs stay on the old name)
  if (bms.some((b) => moves.has(b.file))) {
    for (const b of bms) if (moves.has(b.file)) b.file = moves.get(b.file);
    saveBm();
  }
  for (const [from, to] of folders)
    for (const d of [...closedDirs])
      if (d === from || d.startsWith(from + '/')) {
        closedDirs.delete(d);
        closedDirs.add(to + d.slice(from.length));
      }
  if (folders.size) saveClosedDirs();
  fixRefs(done);
  if (wasActive) openFile(wasActive);
  return true;
}

// ---- renaming: the pencil button on a file

async function renameItem(name) {
  if (!proj || !proj.canEdit || !files) return;
  const dir = folderOf(name),
    base = baseOf(name);
  const v = await askText('Rename ' + base, {
    value: base,
    ok: 'Rename',
    label:
      'References to the file in your .typ files are updated. Drag it in the list to move it to another folder.',
  });
  if (!v || v.trim() === base) return;
  // A new name with no ending keeps the old one: "intro" for intro-old.typ gives intro.typ.
  const ext = (base.match(/\.[^.]+$/) || [''])[0],
    to = withEnding(v.replace(/^\s*\/+/, ''), ext);
  if (!to || to === base) return;
  if ((await moveFiles(new Map([[name, dir + to]]))) !== false) saidName(v, to);
}

// ---- dragging in the file list

let dragged = null; // { n: 'path/file.typ' } or { dir: 'path/folder' }
const DRAG_TYPE = 'application/x-typst-file';
// a drag that started in the file list (not files dragged in from the computer)
const ours = (e) => !!dragged && !!e.dataTransfer && [...e.dataTransfer.types].includes(DRAG_TYPE);

// The folder a drop on `el` goes into ('' is the top level), or null if it is not in the file list:
// a folder row → that folder, a file row → the folder the file is in, anywhere else → the top level
function dropDir(el) {
  if (!el.closest || !el.closest('#side-body') || sideTab !== 'files') return null;
  const dirRow = el.closest('.tree .tr.dir');
  if (dirRow) return dirRow.dataset.dir;
  const fileRow = el.closest('.tree .tr[data-n]');
  return fileRow ? folderOf(fileRow.dataset.n).slice(0, -1) : '';
}
// what dropping the dragged item into folder `dir` would move: { moves, folders }, or null when
// it would not change anything (or would put a folder inside itself)
function dropPlan(dir) {
  if (!dragged || dir == null) return null;
  const into = dir ? dir + '/' : '';
  if (dragged.n) {
    if (folderOf(dragged.n) === into) return null;
    return { moves: new Map([[dragged.n, into + baseOf(dragged.n)]]), folders: new Map() };
  }
  const from = dragged.dir,
    to = into + baseOf(from);
  if (to === from || dir === from || dir.startsWith(from + '/')) return null;
  const moves = new Map();
  for (const n of [...files.keys(), ...assets.keys()])
    if (n.startsWith(from + '/')) moves.set(n, to + n.slice(from.length));
  return { moves, folders: new Map([[from, to]]) };
}
// highlights the folder (or the whole list, for the top level) a drop would go into
function dropMark(dir) {
  document.querySelectorAll('#side-body .dropto').forEach((x) => x.classList.remove('dropto'));
  if (dir == null) return;
  const el = dir
    ? document.querySelector(`#side-body .tr.dir[data-dir="${CSS.escape(dir)}"]`)
    : document.querySelector('#side-body .tree');
  if (el) el.classList.add('dropto');
}

document.addEventListener('dragstart', (e) => {
  const row = e.target.closest && e.target.closest('#side-body .tree .tr[draggable=true]');
  if (!row) return;
  dragged = row.classList.contains('dir') ? { dir: row.dataset.dir } : { n: row.dataset.n };
  e.dataTransfer.effectAllowed = 'move';
  // some browsers only start a drag that carries data
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragged));
});
document.addEventListener('dragover', (e) => {
  if (!ours(e)) return;
  const dir = dropDir(e.target),
    plan = dropPlan(dir);
  dropMark(plan ? dir : null);
  if (!plan) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
});
document.addEventListener('drop', async (e) => {
  if (!ours(e)) return;
  const plan = dropPlan(dropDir(e.target));
  dragged = null;
  dropMark(null);
  if (!plan) return;
  e.preventDefault();
  if (!plan.moves.size && plan.folders.size) {
    // an empty folder: only its name moves
    const [[from, to]] = plan.folders;
    if (dirs.has(to) || [...files.keys(), ...assets.keys()].some((n) => n.startsWith(to + '/')))
      return toast('There is already a folder called ' + to);
    ydoc.transact(() => {
      for (const d of [...dirs.keys()])
        if (d === from || d.startsWith(from + '/')) {
          dirs.delete(d);
          dirs.set(to + d.slice(from.length), true);
        }
    });
    return;
  }
  try {
    await moveFiles(plan.moves, plan.folders);
  } catch (x) {
    toast(x.message);
  }
});
document.addEventListener('dragend', () => {
  dragged = null;
  dropMark(null);
});
