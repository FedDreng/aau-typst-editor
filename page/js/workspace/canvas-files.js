/*
 * JSON Canvas files (https://jsoncanvas.org): what a card or a line becomes in
 * such a file, and the other way around. Making and reading the whole file is in
 * canvas.js (exportCanvas and importCanvas).
 */

/* ---- to a file ---- */
// What a card is in the file. The kinds JSON Canvas does not know become text. → null: left out
// (charText and kids are the canvas's: the text of a character, and the cards on a board)
function cvNodeOf(c, { charText, kids }) {
  const text = (t) => ({ type: 'text', text: t });
  switch (c.type) {
    case 'text':
      return { ...text(c.text || ''), ...(c.style ? { style: c.style } : {}) };
    case 'link':
      return { type: 'link', url: c.url || '', ...(c.text ? { label: c.text } : {}) };
    case 'file':
      if (wsIsProjRef(c.file)) return text(`**${wsProjParts(c.file).title}** (project)`);
      return { type: 'file', file: c.file || '' };
    case 'group':
      return { type: 'group', label: c.label || '' };
    case 'todo':
      return text(WTD.md(c));
    case 'char': {
      const [name, ...more] = charText(c).split('\n');
      return text([`**${name}** (character)`, ...more].join('\n'));
    }
    case 'board':
      return text(`**${c.label || 'Board'}** (board, ${kids(c.id).length} cards)`);
    case 'item': {
      const it = WSD.item(c.ref);
      if (!it) return text('(deleted item)');
      return text(
        `**${it.title || 'Untitled'}**` +
          (it.due ? `\n\nDue ${it.due}` : '') +
          (it.k === 'ev' && it.start ? `\n\n${String(it.start).replace('T', ' ')}` : ''),
      );
    }
  }
  return null;
}
function cvEdgeOf(e) {
  const o = { id: e.id, fromNode: e.fromNode, toNode: e.toNode };
  for (const k of ['fromSide', 'toSide', 'fromEnd', 'toEnd', 'color', 'label'])
    if (e[k]) o[k] = e[k];
  return o;
}

/* ---- from a file ---- */
// The file can come from any program, so nothing in it is trusted: numbers are kept within
// limits, and texts and lists have a longest length.
const cvNumIn = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? cvClamp(v, a, b) : d),
  cvPosIn = (v) => cvNumIn(v, 0, -1e6, 1e6),
  cvColorIn = (v) =>
    typeof v === 'string' && (/^[1-6]$/.test(v) || /^#[0-9a-f]{6}$/i.test(v)) ? v : null;
// the cards of the file, or null (after saying why)
async function cvReadFile(file) {
  let o = null;
  try {
    o = JSON.parse(await file.text());
  } catch {}
  if (!o || !Array.isArray(o.nodes)) {
    toast('That is not a valid JSON Canvas file');
    return null;
  }
  const nodes = o.nodes
    .filter(
      (n) =>
        n &&
        typeof n === 'object' &&
        typeof n.id === 'string' &&
        ['text', 'file', 'link', 'group'].includes(n.type),
    )
    .slice(0, 1500);
  if (!nodes.length) {
    toast('Nothing to import in that file');
    return null;
  }
  return { nodes, edges: (Array.isArray(o.edges) ? o.edges : []).slice(0, 3000) };
}
// what a card of the file has here; null: a link that is not allowed
function cvCardIn(n) {
  if (n.type === 'text')
    return {
      type: 'text',
      text: String(n.text || '').slice(0, 20000),
      style: ['sticky', 'card', 'plain'].includes(n.style) ? n.style : 'card',
    };
  if (n.type === 'group') return { type: 'group', label: String(n.label || '').slice(0, 80) };
  if (n.type === 'link') {
    const url = cvUrl(n.url);
    if (!url) return null;
    return { type: 'link', url, ...(n.label ? { text: String(n.label).slice(0, 120) } : {}) };
  }
  const name = String(n.file || '');
  if ((files && files.has(name)) || (assets && assets.has(name)))
    return { type: 'file', file: name };
  // a file this project does not have: only its name
  return { type: 'text', style: 'card', text: name ? '`' + name.slice(0, 200) + '`' : '(file)' };
}
// `ids`: the id in the file → the id here
function cvEdgeIn(e, ids) {
  const f = { fromNode: ids.get(e.fromNode), toNode: ids.get(e.toNode) },
    color = cvColorIn(e.color);
  for (const k of ['fromSide', 'toSide'])
    if (['top', 'right', 'bottom', 'left'].includes(e[k])) f[k] = e[k];
  for (const k of ['fromEnd', 'toEnd']) if (['none', 'arrow'].includes(e[k])) f[k] = e[k];
  if (color) f.color = color;
  if (typeof e.label === 'string' && e.label) f.label = e.label.slice(0, 60);
  return f;
}
