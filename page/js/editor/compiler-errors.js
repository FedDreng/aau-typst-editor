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
    const full = o.join('/');
    if (files.has(full) || assets.has(full)) return d;
    return Object.assign({}, d, {
      message: 'Cannot find the file "' + ref + '" in this project',
      hints: [
        'Upload it with the upload button in the file list, or check the spelling, ' +
          'capital letters and folder of the name',
      ].concat(Array.isArray(d.hints) ? d.hints : []),
    });
  } catch {
    return d;
  }
}
