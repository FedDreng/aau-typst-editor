/*
 * Clicking a picture or table in the preview jumps to the matching place in the
 * source.
 */

const pvKind = (b) =>
  b.querySelector('.typst-image')
    ? 'image'
    : b.querySelectorAll('path.typst-shape').length >= 2 &&
        b.querySelectorAll('.typst-text').length >= 3
      ? 'table'
      : '';
const pvTops = (pg) => [...pg.querySelectorAll(':scope > g.typst-page > g.typst-group > *')];
const pvImgKey = (b) => {
  const im = b.querySelector('.typst-image'),
    h = im ? im.getAttribute('href') || im.getAttribute('xlink:href') || '' : '';
  const e = pvImgUrl.get(h); // (the same picture has the same link in every page)
  return e ? e.k : h;
};
// every block of one kind in reading order; a picture that sits at the same spot on several pages
// (a logo in the header, say) is page layout, not a figure
function pvBlocks(kind) {
  const host = $('view'),
    all = [];
  for (const pg of host.querySelectorAll('svg.pg')) {
    const pr = pg.getBoundingClientRect();
    for (const b of pvTops(pg))
      if (pvKind(b) === kind) {
        const r = b.getBoundingClientRect();
        all.push({
          b,
          key:
            kind === 'image'
              ? pvImgKey(b) + '@' + Math.round(r.left - pr.left) + ',' + Math.round(r.top - pr.top)
              : '',
        });
      }
  }
  if (kind !== 'image') return all.map((x) => x.b);
  const n = new Map();
  for (const x of all) n.set(x.key, (n.get(x.key) || 0) + 1);
  return all.filter((x) => n.get(x.key) < 2).map((x) => x.b);
}
// the index after the bracket that closes the one at `open` (strings and [content] blocks skipped
// properly)
function pvCallEnd(t, open) {
  let d = 0;
  for (let i = open; i < t.length; i++) {
    const c = t[i];
    if (c === '"') {
      for (i++; i < t.length && t[i] !== '"'; i++) if (t[i] === '\\') i++;
      continue;
    }
    if (c === '[') {
      let e = 1;
      for (i++; i < t.length && e; i++) {
        if (t[i] === '\\') i++;
        else if (t[i] === '[') e++;
        else if (t[i] === ']') e--;
      }
      i--;
      continue;
    }
    if (c === '(' || c === '{') d++;
    else if (c === ')' || c === '}') {
      d--;
      if (d <= 0) return i + 1;
    }
  }
  return Math.min(t.length, open + 1);
}
function pvConstructs(kind, name, txt, from, to) {
  const re = kind === 'image' ? /(?<![\w.-])image\s*\(/g : /(?<![\w.-])table\s*\(/g,
    out = [];
  re.lastIndex = Math.max(0, from);
  let m;
  while ((m = re.exec(txt)) && m.index < to) {
    const ls = txt.lastIndexOf('\n', m.index - 1) + 1;
    if (/^\s*\/\//.test(txt.slice(ls, m.index))) continue; // commented out
    const open = m.index + m[0].length - 1,
      pm =
        kind === 'image' ? /^\s*"((?:[^"\\]|\\.)*)"/.exec(txt.slice(open + 1, open + 300)) : null;
    out.push({
      name,
      from: txt[m.index - 1] === '#' ? m.index - 1 : m.index,
      to: pvCallEnd(txt, open),
      path: pm ? pm[1] : '',
    });
  }
  return out;
}
function pvFileOrder() {
  const seen = [],
    visit = (n) => {
      if (seen.includes(n) || !files.has(n)) return;
      seen.push(n);
      const t = files.get(n).toString(),
        re = /#include\s+"([^"]+)"/g,
        dir = n.includes('/') ? n.slice(0, n.lastIndexOf('/') + 1) : '';
      let m;
      while ((m = re.exec(t))) visit(m[1].startsWith('/') ? m[1].slice(1) : dir + m[1]);
    };
  visit(previewName());
  for (const n of files.keys()) if (/\.typ$/i.test(n)) visit(n);
  return seen;
}
// Work out where block B comes from: find the text just before and just after it in the source,
// then look for the matching image(...) / table(...) call in between, counting same-kind blocks so
// the right one of several is taken.
function pvLocateByText(B, kind) {
  const host = $('view'),
    all = [...host.querySelectorAll('.typst-text')],
    runs = all.map((t) => normRun(runText(t)));
  const srcs = [...files.entries()]
    .filter(([n]) => /\.typ$/i.test(n))
    .map(([name, t]) => ({ name, ...normSrc(t.toString()) }));
  // the same words at the same spot on several pages: a running header or footer, not content
  const pos = new Map();
  all.forEach((t, i) => {
    const pg = t.closest('svg.pg'),
      r = t.getBoundingClientRect(),
      pr = pg.getBoundingClientRect(),
      k = runs[i] + '@' + Math.round((r.top - pr.top) / 3);
    pos.set(k, (pos.get(k) || 0) + 1);
  });
  const layout = (i) => {
    const t = all[i],
      pg = t.closest('svg.pg'),
      r = t.getBoundingClientRect(),
      pr = pg.getBoundingClientRect();
    return pos.get(runs[i] + '@' + Math.round((r.top - pr.top) / 3)) > 1;
  };
  const near = (dir) => {
    let idx = -1;
    for (let i = 0; i < all.length; i++) {
      const t = all[i];
      if (B.contains(t) || runs[i].length < 3 || layout(i)) continue;
      const before = !!(B.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_PRECEDING);
      if (dir < 0 && before) idx = i;
      if (dir > 0 && !before) {
        idx = i;
        break;
      }
    }
    return idx;
  };
  let pi = near(-1),
    ni = near(1);
  const find = (i) => {
    if (i < 0) return null;
    const r = locateRun(runs, i, srcs);
    return r && !r.nb ? r : null;
  };
  let pr = find(pi),
    nr = find(ni);
  const end = (r) => r.s.map[Math.min(r.s.map.length - 1, r.i + r.len - 1)] + 1,
    start = (r) => r.s.map[r.i];
  // the two anchors disagree: trust the one after
  if (pr && nr && pr.s.name === nr.s.name && end(pr) > start(nr)) pr = null;
  if (!pr) pi = -1;
  if (!nr) ni = -1;
  const txt = (n) => files.get(n).toString(),
    gaps = [];
  if (pr && nr && pr.s.name === nr.s.name) gaps.push([pr.s.name, end(pr), start(nr)]);
  else {
    if (pr) gaps.push([pr.s.name, end(pr), Infinity]);
    if (nr) gaps.push([nr.s.name, 0, start(nr)]);
  }
  if (gaps.length) {
    const cands = [];
    for (const [n, a, b] of gaps) cands.push(...pvConstructs(kind, n, txt(n), a, b));
    const between = pvBlocks(kind).filter(
      (b) =>
        (pi < 0 || !!(all[pi].compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) &&
        (ni < 0 || !!(all[ni].compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING)),
    );
    const k = between.indexOf(B);
    if (cands.length && k >= 0) return cands[Math.min(k, cands.length - 1)];
    return null;
  }
  const list = [];
  // no text nearby at all: count from the top
  for (const n of pvFileOrder()) list.push(...pvConstructs(kind, n, txt(n), 0, Infinity));
  const g = pvBlocks(kind).indexOf(B);
  return g >= 0 && g < list.length ? list[g] : null;
}

// Which project file is this picture? The preview's link to it knows the length and hash of the
// picture as the compiler wrote it (base64, see preview-images.js), so compare those of the
// uploaded images.
const imgHref = (b) => {
  const im = b.querySelector('.typst-image');
  return im ? im.getAttribute('href') || im.getAttribute('xlink:href') || '' : '';
};
// picture in the preview → its file
const pvAssetCache = new Map();
async function pvAssetOf(href) {
  const e = pvImgUrl.get(href);
  if (!e) return null;
  if (pvAssetCache.has(e.k)) return pvAssetCache.get(e.k);
  let found = null;
  for (const [n, meta] of assets.entries()) {
    const size = meta && meta.size;
    if (!size || Math.ceil(size / 3) * 4 !== e.n) continue;
    try {
      const data = await getAsset(n);
      let bin = '';
      for (let i = 0; i < data.length; i += 0x8000)
        bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      const b64 = btoa(bin);
      if (pvHash(b64, 0, b64.length, 4) === e.h) {
        found = n;
        break;
      }
    } catch {}
  }
  pvAssetCache.set(e.k, found);
  if (pvAssetCache.size > 20) pvAssetCache.delete(pvAssetCache.keys().next().value);
  return found;
}
function pvResolve(p, file) {
  let q = p.startsWith('/')
    ? p.slice(1)
    : (file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '') + p;
  const out = [];
  for (const part of q.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}
async function pvLocate(B, kind) {
  const txt = (n) => files.get(n).toString();
  if (kind === 'image') {
    const h = imgHref(B),
      name = await pvAssetOf(h);
    if (name) {
      const calls = [];
      for (const n of pvFileOrder())
        calls.push(
          ...pvConstructs('image', n, txt(n), 0, Infinity).filter(
            (c) => c.path && pvResolve(c.path, n) === name,
          ),
        );
      if (calls.length) {
        const same = pvBlocks('image').filter((b) => imgHref(b) === h),
          k = Math.max(0, same.indexOf(B));
        return calls[Math.min(k, calls.length - 1)];
      }
    }
  } else {
    // the table whose cells' text is found in the source call: the one that shares the most of what
    // the block shows
    const host = $('view'),
      runs = [...B.querySelectorAll('.typst-text')].map((t) => normRun(runText(t))).filter(Boolean);
    let best = null,
      bs = 0;
    for (const n of pvFileOrder()) {
      const t = txt(n);
      for (const c of pvConstructs('table', n, t, 0, Infinity)) {
        const ct = normRun(t.slice(c.from, c.to));
        let sc = 0;
        for (const r of new Set(runs)) if (ct.includes(r)) sc += r.length >= 2 ? 1 : 0.25;
        if (sc > bs) {
          bs = sc;
          best = c;
        }
      }
    }
    if (best && bs >= 1) return best;
  }
  return pvLocateByText(B, kind);
}
function jumpSel(name, from, to) {
  if (active !== name) openFile(name);
  if (!view) return;
  const n = view.state.doc.length;
  from = Math.min(from, n);
  to = Math.min(to, n);
  view.dispatch({ selection: { anchor: to, head: from }, scrollIntoView: true });
  view.focus();
}
let pvDown = null;
$('view').addEventListener(
  'mousedown',
  (e) => {
    pvDown = [e.clientX, e.clientY];
  },
  true,
);
$('view').addEventListener('click', (e) => {
  if (!proj || !files || e.button !== 0 || e.detail > 1) return;
  // a drag, not a click
  if (pvDown && Math.hypot(e.clientX - pvDown[0], e.clientY - pvDown[1]) > 5) return;
  if (String(getSelection() || '').trim()) return;
  const t = e.target;
  if (!t.closest || t.closest('a') || t.closest('.typst-text')) return;
  const pg = t.closest('svg.pg');
  if (!pg) return;
  const tops = pvTops(pg),
    img = t.closest('.typst-image');
  let B = null,
    kind = '';
  if (img) {
    B = tops.find((b) => b.contains(img));
    kind = 'image';
  } else {
    // a rule of a table, or an empty spot inside one (cell padding)
    const own = tops.find((b) => b.contains(t));
    if (own && pvKind(own) === 'table') {
      B = own;
      kind = 'table';
    }
    let best = 1e12;
    if (!B)
      for (const b of B ? [] : tops) {
        if (pvKind(b) !== 'table') continue;
        const r = b.getBoundingClientRect();
        if (
          e.clientX < r.left - 1 ||
          e.clientX > r.right + 1 ||
          e.clientY < r.top - 1 ||
          e.clientY > r.bottom + 1
        )
          continue;
        const a = r.width * r.height;
        if (a < best) {
          best = a;
          B = b;
          kind = 'table';
        }
      }
  }
  if (!B) return;
  pvLocate(B, kind)
    .catch((err) => {
      console.error(err);
      return null;
    })
    .then((hit) => {
      if (!hit) {
        if (kind === 'image') toast("Couldn't find that image in your source");
        return;
      }
      jumpSel(hit.name, hit.from, hit.to);
    });
});
