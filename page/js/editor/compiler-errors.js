/*
 * Compiler errors shown in the editor itself: a wavy underline, a coloured line,
 * and the message when you hover over it.
 */

function diagsFor(name) {
  const out = [];
  if (!files || !errList || !errList.length) return out;
  const t = files.get(name);
  if (!t) return out;
  const s = t.toString();
  for (const d of errList) {
    if (!d || !d.range) continue;
    const loc = parseLoc(d);
    if (!loc || loc.name !== name) continue;
    const a = lcToPos(s, loc.l1, loc.c1);
    let b = lcToPos(s, loc.l2, loc.c2);
    if (b < a) b = a;
    out.push({
      from: a,
      to: b,
      severity: String(d.severity || 'error'),
      message: String(d.message || ''),
      hints: Array.isArray(d.hints) ? d.hints.map(String) : [],
    });
  }
  return out;
}
function paintDiags() {
  try {
    if (view && active && window.Collab && Collab.setDiagnostics)
      Collab.setDiagnostics(view, diagsFor(active));
  } catch {}
}

// the compiler says "failed to load file (access denied)" for a picture that is not in the project:
// say what is really wrong
function niceDiag(d) {
  try {
    if (
      !d ||
      !/failed to load file|file not found|access denied|no such file/i.test(
        String(d.message || ''),
      )
    )
      return d;
    const loc = parseLoc(d);
    if (!loc || !d.range) return d;
    const t = files.get(loc.name);
    if (!t) return d;
    const s = t.toString(),
      seg = s.slice(lcToPos(s, loc.l1, loc.c1), lcToPos(s, loc.l2, loc.c2)),
      m = /["']([^"']+)["']/.exec(seg);
    if (!m) return d;
    const ref = m[1],
      dir = loc.name.includes('/') ? loc.name.slice(0, loc.name.lastIndexOf('/')) : '',
      o = [];
    for (const x of (ref.startsWith('/') ? ref.slice(1) : (dir ? dir + '/' : '') + ref).split(
      '/',
    )) {
      if (x === '..') o.pop();
      else if (x && x !== '.') o.push(x);
    }
    const full = o.join('/'),
      has = (n) => files.has(n) || assets.has(n);
    if (has(full))
      // it is there, but this browser could not download it
      return Object.assign({}, d, {
        message: 'The file "' + ref + '" is in the project, but it could not be loaded',
        hints: ['Check your internet connection and reload the page'],
      });
    return Object.assign({}, d, {
      message:
        'Cannot find the file "' +
        ref +
        '"' +
        (dir && !ref.startsWith('/') ? ' in ' + dir + '/' : ''),
      hints: [lookElsewhere(ref, full, dir, has)].concat(Array.isArray(d.hints) ? d.hints : []),
    });
  } catch {
    return d;
  }
}

// why a file that is "in the project" is not found, and what to write instead
function lookElsewhere(ref, full, dir, has) {
  const all = [...files.keys(), ...assets.keys()],
    base = (n) => n.slice(n.lastIndexOf('/') + 1).toLowerCase(),
    stem = (n) => n.replace(/\.[^./]+$/, '').toLowerCase();
  // Typst looks for files next to the file that uses them, not from the top of the project
  const top = ref.replace(/^\/+/, '');
  if (dir && !ref.startsWith('/') && has(top))
    return (
      'Paths start from the folder of this file (' +
      dir +
      '/). The file is at the top of the ' +
      'project, so write "/' +
      top +
      '" (with a / in front)'
    );
  const same = all.find((n) => n.toLowerCase() === full.toLowerCase());
  if (same) return 'Capital letters must match: the file is called "/' + same + '"';
  const moved = all.filter((n) => base(n) === base(full));
  if (moved.length === 1)
    return 'There is a file with that name at "/' + moved[0] + '": write that';
  const other = all.find((n) => stem(n) === stem(full));
  if (other) return 'The file ends differently: it is "/' + other + '"';
  return (
    'Upload it with the upload button in the file list, or check the spelling, ' +
    'capital letters and folder of the name'
  );
}
