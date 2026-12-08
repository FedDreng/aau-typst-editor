/*
 * Renaming a file in a project (text files and uploads), keeping the references
 * in the .typ files up to date.
 */

const ASSET_NAME_RE = /^(?!.*\.\.)[\w\- .]+(\/[\w\- .]+)*\.\w+$/;
function renRefs(oldN, newN) {
  const dirOf = (n) => (n.includes('/') ? n.slice(0, n.lastIndexOf('/') + 1) : '');
  files.forEach((t, n) => {
    if (!/\.typ$/i.test(n)) return;
    const d = dirOf(n),
      pairs = [['/' + oldN, '/' + newN]];
    if (oldN.startsWith(d) && newN.startsWith(d))
      pairs.push([oldN.slice(d.length), newN.slice(d.length)]);
    const s = t.toString(),
      hits = [];
    for (const [a, b] of pairs) {
      const q = '"' + a + '"';
      let i = -1;
      while ((i = s.indexOf(q, i + 1)) >= 0) hits.push([i + 1, a.length, b]);
    }
    hits.sort((x, y) => y[0] - x[0]);
    const seen = new Set(),
      use = hits.filter((h) => !seen.has(h[0]) && seen.add(h[0]));
    if (use.length)
      t.doc.transact(() => {
        for (const [i, l, b] of use) {
          t.delete(i, l);
          t.insert(i, b);
        }
      });
  });
}
async function renameItem(name, isAsset) {
  if (!proj || !proj.canEdit || !files) return;
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '',
    base = name.slice(dir.length);
  const v = await askText('Rename ' + base, {
    value: base,
    ok: 'Rename',
    label: 'Folders stay as they are. References to the file in your .typ files are updated.',
  });
  if (!v || v.trim() === base) return;
  const nn = dir + v.trim().replace(/^\/+/, ''),
    re = isAsset ? ASSET_NAME_RE : fileRe;
  if (!re.test(nn))
    return toast(
      isAsset
        ? 'Use letters, numbers, spaces, - and _ and keep an extension'
        : 'Use letters/numbers and keep one of the extensions .typ .bib .yml .csv .json .txt .md .final',
    );
  if (files.has(nn) || assets.has(nn)) return toast('A file with that name already exists');
  if (isAsset) {
    try {
      const data = await getAsset(name);
      await api(
        'POST',
        `asset/${proj.code}/${encodeURIComponent(nn)}`,
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        'bin-up',
      );
      assets.set(nn, { size: data.length, v: Date.now() });
      await api('DELETE', `asset/${proj.code}/${encodeURIComponent(name)}`);
      assets.delete(name);
      assetCache.delete(name);
      renRefs(name, nn);
      if (viewing === name) viewing = nn;
    } catch (x) {
      toast(x.message);
    }
    return;
  }
  const wasMain = mainName() === name,
    wasActive = active === name,
    txt = files.get(name).toString();
  ydoc.transact(() => {
    files.set(nn, new Y.Text(txt));
    files.delete(name);
    if (wasMain || ydoc.getMap('meta').get('main') === name) ydoc.getMap('meta').set('main', nn);
  });
  renRefs(name, nn);
  if (wasActive) openFile(nn);
}
