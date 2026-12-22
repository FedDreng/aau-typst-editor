/*
 * The page's one Typst compiler and everything that has to go through it: calls wait their turn
 * (withTypst), a crashed compiler is replaced by a fresh one, and the project's files are handed
 * over before each compile (prepare). The compiler itself is started in app/boot.js.
 */

let warmP = Promise.resolve();
// The page has one Typst compiler, and it can only do one thing at a time: a second call while
// one is still running fails with "recursive use of an object detected which would lead to
// unsafe aliasing in rust". So everything that uses it (the preview, the PDF, PNG and SVG
// downloads, the consent PDF of a survey) waits its turn here. `fn` should load the files it
// needs and compile them in one go, because the one before may have loaded other files.
//
// The same message also comes when the compiler crashed inside (a rare bug of Typst on some
// half-typed text): it stops in the middle of its work and stays busy, so from then on every
// compile fails with that message, until the page is reloaded. So when a turn fails that way,
// a fresh compiler is loaded (in place of the broken one) and the turn is tried once more.
let typstQ = Promise.resolve();
function withTypst(fn) {
  const run = typstQ.then(async () => {
    try {
      return await fn();
    } catch (e) {
      if (!typstBroken(e) || !(await typstFresh())) throw e;
      return await fn();
    } finally {
      await typstTidy();
    }
  });
  typstQ = run.catch(() => {});
  return run;
}
// Typst remembers the work of each compile to make the next one quick. Without being told to
// forget what was not used lately, that memory grows with every compile for as long as the page is
// open (one cause of a page that gets slower until it is reloaded). So it forgets what the last
// TYPST_KEEP compiles did not use. Typst suggests 10, but that is only a few words typed: back in
// another chapter, the first edit laid all of it out again (up to 0.4 s in a 100-page report, and
// under 0.1 s with 100; 40 was not enough).
const TYPST_KEEP = 100;
async function typstTidy() {
  try {
    await (await $typst.getCompiler()).evictCache(TYPST_KEEP);
  } catch {}
}
// whether an error means the compiler itself broke (not an error in the document): the message
// of a busy compiler, or of a crash inside it, as Chrome, Firefox and Safari word it
const TYPST_BROKEN = new RegExp(
  'recursive use of an object|RuntimeError|unreachable (code|executed)|' +
    'memory access out of bounds|panicked at',
  'i',
);
function typstBroken(e) {
  if (typeof WebAssembly === 'object' && e instanceof WebAssembly.RuntimeError) return true;
  return TYPST_BROKEN.test(String((e && e.message) || e) + ' ' + ((e && e.name) || ''));
}
// Loads a fresh compiler. A broken one keeps some memory, so after a few the page asks for a
// reload instead. → whether there is a fresh one.
let typstFreshCount = 0;
async function typstFresh() {
  if (typstFreshCount >= 3) {
    setStatus('Error');
    toast('The Typst compiler keeps crashing. Reload the page to start it again.');
    return false;
  }
  typstFreshCount++;
  console.warn('The Typst compiler broke; loading a fresh one');
  typstForget();
  try {
    await loadTypst(typstFreshCount);
    await warmP;
    return true;
  } catch (e) {
    console.warn('Could not load a fresh Typst compiler', e);
    return false;
  }
}
/* Hands the project's files to the compiler; run it inside withTypst. Only what changed since the
   last time: handing over every file on every compile copied all pictures into the compiler again
   (16 MB for a report with photos). `full`: the pictures as they are, for the PDF and exports; else
   big ones as smaller copies (pvPicFor in picture-copies.js). */
let typstHas = null, // path → the text or bytes the compiler has; null: not known
  typstHasFor = '';
// another part of the page emptied the compiler, or it is a fresh one
function typstForget() {
  typstHas = null;
}
async function prepare(full) {
  try {
    await warmP;
  } catch {
    warmP = Promise.resolve();
  }
  const want = new Map();
  for (const [n, t] of files.entries()) want.set('/' + n, t.toString());
  const names = [...assets.keys()],
    datas = await getAssets(names);
  for (let i = 0; i < names.length; i++)
    if (datas[i]) want.set('/' + names[i], full ? datas[i] : await pvPicFor(names[i], datas[i]));
  try {
    if (!typstHas || typstHasFor !== proj.code) {
      typstHas = null;
      await $typst.resetShadow();
      typstHas = new Map();
      typstHasFor = proj.code;
    }
    for (const p of [...typstHas.keys()])
      if (!want.has(p)) {
        await $typst.unmapShadow(p);
        typstHas.delete(p);
      }
    for (const [p, v] of want) {
      if (typstHas.get(p) === v) continue;
      if (typeof v === 'string') await $typst.addSource(p, v);
      else
        try {
          await $typst.mapShadow(p, v);
        } catch {
          continue; // (as before: a file the compiler won't take is left out)
        }
      typstHas.set(p, v);
    }
  } catch (e) {
    typstHas = null; // not known what it has now: all of it again next time
    throw e;
  }
}
async function diagnose() {
  try {
    const c = await $typst.getCompiler(),
      o = await c.compile({ mainFilePath: '/' + previewName(), diagnostics: 'full' });
    const rank = { error: 0, warning: 1, hint: 2 };
    return (o.diagnostics || [])
      .slice()
      .sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3));
  } catch {
    return null;
  }
}
