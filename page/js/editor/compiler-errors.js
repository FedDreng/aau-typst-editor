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

// "#lunch.overview()" without "#import "/survey-lunch.typ" as lunch" above it: the compiler says
// "unknown variable" and, for a name like feedback-1-2, suggests a subtraction. Say which line is
// missing instead. Each survey data file names its import line in a comment at its top.
function surveyImportHint(d) {
  const m = /^unknown variable: ([\w-]+)/.exec(String((d && d.message) || ''));
  if (!m || !files) return null;
  let line = null;
  files.forEach((t, n) => {
    if (line || !/\.typ$/i.test(n)) return;
    const head = t.toString().slice(0, 1500);
    if (!head.startsWith('// aau-survey:')) return;
    const im = /^\/\/\s+(#import "[^"]+" as ([\w-]+))\s*$/m.exec(head);
    if (im && im[2] === m[1]) line = im[1];
  });
  if (!line) return null;
  return Object.assign({}, d, {
    message: m[1] + ' is survey data, but this file does not load it',
    hints: ['add this line near the top of the file: ' + line],
  });
}

// the compiler says "failed to load file (access denied)" for a picture that is not in the project:
// say what is really wrong
function niceDiag(d) {
  try {
    const sv = surveyImportHint(d);
    if (sv) return sv;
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
    const why = lookElsewhere(ref, full, dir, has);
    return Object.assign({}, d, {
      message:
        'Cannot find the file "' +
        ref +
        '"' +
        (dir && !ref.startsWith('/') ? ' in ' + dir + '/' : ''),
      hints: [why.text].concat(Array.isArray(d.hints) ? d.hints : []),
      // the error list shows a button that writes the right path in
      fix: why.path
        ? { name: loc.name, at: lcToPos(s, loc.l1, loc.c1), ref, path: why.path }
        : null,
    });
  } catch {
    return d;
  }
}

// why a file that is "in the project" is not found, and what to write instead:
// { text, path } where path (if any) is the right one, with a / in front
function lookElsewhere(ref, full, dir, has) {
  const all = [...files.keys(), ...assets.keys()],
    base = (n) => n.slice(n.lastIndexOf('/') + 1).toLowerCase(),
    stem = (n) => n.replace(/\.[^./]+$/, '').toLowerCase();
  // Typst looks for files next to the file that uses them, not from the top of the project
  const top = ref.replace(/^\/+/, '');
  if (dir && !ref.startsWith('/') && has(top))
    return {
      text:
        'Paths start from the folder of this file (' +
        dir +
        '/). The file is at the top of the ' +
        'project, so write "/' +
        top +
        '" (with a / in front)',
      path: '/' + top,
    };
  const same = all.find((n) => n.toLowerCase() === full.toLowerCase());
  if (same)
    return {
      text: 'Capital letters must match: the file is called "/' + same + '"',
      path: '/' + same,
    };
  const moved = all.filter((n) => base(n) === base(full));
  if (moved.length === 1)
    return {
      text: 'There is a file with that name at "/' + moved[0] + '": write that',
      path: '/' + moved[0],
    };
  const other = all.find((n) => stem(n) === stem(full));
  if (other)
    return { text: 'The file ends differently: it is "/' + other + '"', path: '/' + other };
  return {
    text:
      'Upload it with the upload button in the file list, or check the spelling, ' +
      'capital letters and folder of the name',
  };
}
// the "Use …" button in the error list: write the right path in place of the wrong one
function fixPath(f) {
  const t = f && files && files.get(f.name);
  if (!t || !proj || !proj.canEdit) return false;
  const s = t.toString(),
    q = '"' + f.ref + '"';
  // the nearest "ref" to where the compiler pointed (the text may have moved a little since)
  let i = s.lastIndexOf(q, f.at + q.length);
  if (i < 0 || f.at - i > 300) i = s.indexOf(q, f.at);
  if (i < 0 || Math.abs(i - f.at) > 300) return false;
  ydoc.transact(() => {
    t.delete(i + 1, f.ref.length);
    t.insert(i + 1, f.path);
  });
  return true;
}
