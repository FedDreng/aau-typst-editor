/*
 * A confirmation where you type a word before something is deleted (askType),
 * and the range of pages a supervisor's link may see.
 */

let lastPageCount = 0;
const askType = (title, message, word, { ok = 'Delete' } = {}) =>
  modal((c, done) => {
    c.innerHTML = `<b>${esc(title)}</b><p class="mm">${esc(message)}</p><p class="mm">Type <b class="tword"></b> to confirm.</p><input type="text" id="tyc" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Confirm by typing the name"><div class="row"><button data-r="x">Cancel</button><button class="danger" data-r="ok" disabled>${esc(ok)}</button></div>`;
    c.querySelector('.tword').textContent = word;
    const i = c.querySelector('#tyc'),
      b = c.querySelector('[data-r=ok]'),
      same = () => i.value.trim() === String(word).trim();
    i.addEventListener('input', () => {
      b.disabled = !same();
    });
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && same()) {
        e.preventDefault();
        done(true);
      }
    });
    b.onclick = () => {
      if (same()) done(true);
    };
    c.querySelector('[data-r=x]').onclick = () => done(null);
    setTimeout(() => i.focus(), 30);
  }).then((v) => v === true);
function supLimited() {
  return !!(proj && proj.role === 'comment' && proj.supPages);
}
function supKeep(n) {
  if (!supLimited()) return null;
  const r = parseRange(proj.supPages, n);
  return r && r.length ? new Set(r) : null;
}
function supPagesHtml() {
  const sp = proj.supPages || '',
    m = /^(\d+)(?:-(\d+))?$/.exec(sp),
    a = m ? +m[1] : 1,
    b = m ? (m[2] ? +m[2] : a) : lastPageCount || 1;
  const pc = lastPageCount
    ? ` The document has ${lastPageCount} page${lastPageCount === 1 ? '' : 's'}.`
    : '';
  return (
    `<div class="suppg"><label>Pages supervisors can see</label>${ddHtml(
      'suppg',
      [
        ['all', 'All pages'],
        ['range', 'Only some pages'],
      ],
      sp ? 'range' : 'all',
    )}` +
    (sp
      ? `<div class="suprange"><span>From page</span><input type="number" min="1" id="supf" value="${a}"><span>to</span><input type="number" min="1" id="supt" value="${b}"></div>`
      : '') +
    `<p class="hint">${sp ? 'Supervisors only see these pages in the preview and can only export these pages (no full PDF). The source files stay readable for anyone with the link, so use this to keep the view short, not to keep something secret.' : 'Supervisors can read the project and leave comments, but cannot change anything.'}${pc}</p></div>`
  );
}
async function saveSupPages(v, quiet) {
  try {
    const r = await api('PUT', 'doc/' + proj.code, { supPages: v });
    proj.supPages = r.supPages || '';
    if (!quiet) render(true);
    else toast('Saved: supervisors see ' + (proj.supPages ? 'page ' + proj.supPages : 'all pages'));
  } catch (x) {
    say(x.message);
  }
}
ddOn.suppg = (v) => {
  clearTimeout(supTm);
  if (v === 'all') return saveSupPages('');
  const n = lastPageCount || 1;
  saveSupPages('1-' + Math.max(1, Math.min(n, 3)));
};
let supTm = 0;
document.addEventListener('change', (e) => {
  if (e.target.id !== 'supf' && e.target.id !== 'supt') return;
  const n = lastPageCount || 9999,
    f = document.getElementById('supf'),
    t = document.getElementById('supt');
  let a = Math.max(1, Math.min(n, parseInt(f.value) || 1)),
    b = Math.max(1, Math.min(n, parseInt(t.value) || a));
  if (a > b) [a, b] = [b, a];
  f.value = a;
  t.value = b;
  clearTimeout(supTm);
  supTm = setTimeout(() => saveSupPages(a === b ? String(a) : a + '-' + b, true), 400);
});
