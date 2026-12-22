/*
 * The status dot by the preview, and the list of errors behind the red count: what each error says,
 * a button that fixes it where we can, and a click that goes to its place in the text. The same
 * errors marked in the editor itself are in compiler-errors.js.
 */

const statusEl = $('status'),
  err = $('err');
// The status by the preview is a small, quiet dot, so it does not catch the eye on every
// keystroke: green = compiled, yellow = working on it, red = errors. Hover it for the words.
// A compile that is done quickly never turns it yellow, so it does not blink while you type.
let statusBusyT = 0,
  statusSayT = 0;
function setStatus(text) {
  const s = !text ? '' : /^(Error|Failed)$/.test(text) ? 'err' : /…$/.test(text) ? 'busy' : 'ok';
  const show = () => {
    statusEl.dataset.s = s;
    statusEl.title = text;
    statusEl.querySelector('.sr').textContent = text;
  };
  clearTimeout(statusBusyT);
  if (s === 'busy' && statusEl.dataset.s === 'ok') statusBusyT = setTimeout(show, 700);
  else show();
}
// Words next to the dot, only for things you asked for (an export). They go again after a bit.
function sayStatus(text) {
  clearTimeout(statusSayT);
  statusEl.querySelector('.say').textContent = text;
  if (text && !/…$/.test(text)) statusSayT = setTimeout(() => sayStatus(''), 4000);
}
let errList = [];
function parseLoc(d) {
  const name = String((d && d.path) || '').replace(/^\/+/, '');
  if (!name || !files || !files.has(name)) return null;
  const m = /^(\d+):(\d+)(?:-(\d+):(\d+))?$/.exec(String(d.range || '').trim());
  return m
    ? { name, l1: +m[1], c1: +m[2], l2: +(m[3] || m[1]), c2: +(m[4] || m[2]) }
    : { name, l1: 0, c1: 0, l2: 0, c2: 0 };
}
function lcToPos(t, l, c) {
  let pos = 0;
  for (let i = 0; i < l; i++) {
    const n = t.indexOf('\n', pos);
    if (n < 0) return t.length;
    pos = n + 1;
  }
  return Math.min(pos + Math.max(0, c), t.length);
}
function goToError(i) {
  const d = errList[i],
    loc = parseLoc(d);
  if (!loc) return;
  if (active !== loc.name) openFile(loc.name);
  if (!view) return;
  const t = files.get(loc.name).toString(),
    a = lcToPos(t, loc.l1, loc.c1);
  let b = lcToPos(t, loc.l2, loc.c2);
  if (b < a) b = a;
  view.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true });
  view.focus();
}
function setErr(text, n, diags) {
  errList = (Array.isArray(diags) ? diags : []).map(niceDiag);
  if (errList.length) {
    err.innerHTML = errList
      .map((d, i) => {
        const loc = parseLoc(d),
          sev = String(d.severity || 'error');
        const hints =
          Array.isArray(d.hints) && d.hints.length
            ? '<div class="eh2">' + d.hints.map((x) => 'hint: ' + esc(x)).join('<br>') + '</div>'
            : '';
        return (
          `<div class="eit${loc ? ' go' : ''}${sev === 'hint' ? ' hn' : ''}${sev === 'warning' ? ' wn' : ''}"` +
          (loc ? ` data-ei="${i}" tabindex="0" role="button" title="Go to this error"` : '') +
          `><div class="eh"><b class="sv ${esc(sev)}">${esc(sev)}</b>` +
          (loc
            ? `<span class="loc">${esc(loc.name)} · line ${loc.l1 + 1}</span>`
            : d.path
              ? `<span class="loc">${esc(d.path)}</span>`
              : '') +
          `</div><div class="em">${esc(d.message || '')}</div>${hints}` +
          (d.fix && proj && proj.canEdit
            ? `<button type="button" class="efix" data-fix="${i}">` +
              `Use "${esc(d.fix.path)}"</button>`
            : '') +
          `</div>`
        );
      })
      .join('');
    const ph = pkgHint(errList.map((d) => d.message || '').join(' '));
    if (ph)
      err.insertAdjacentHTML(
        'beforeend',
        '<div class="eh2" style="margin-top:8px">' + esc(ph.trim()) + '</div>',
      );
  } else err.textContent = text;
  const b = $('errbtn');
  b.style.display = 'inline-flex';
  b.querySelector('b').textContent = n > 99 ? '99+' : n;
  b.title = n + (n === 1 ? ' error' : ' errors') + ' - click to show';
  setStatus('Error');
  paintDiags();
}
function clearErr() {
  clearTimeout(errT);
  errList = [];
  paintDiags();
  err.style.display = 'none';
  err.textContent = '';
  $('errbtn').style.display = 'none';
  $('errbtn').classList.remove('on');
}
err.addEventListener('click', (e) => {
  const fx = e.target.closest('[data-fix]');
  if (fx) {
    e.stopPropagation();
    const d = errList[+fx.dataset.fix];
    if (d && fixPath(d.fix)) {
      fx.disabled = true;
      fx.textContent = 'Fixed';
    } else toast('That line has changed. Fix it by hand.');
    return;
  }
  const it = e.target.closest('[data-ei]');
  if (it) goToError(+it.dataset.ei);
});
err.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('[data-fix]')) return; // the button handles its own keys
  const it = e.target.closest && e.target.closest('[data-ei]');
  if (it && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    goToError(+it.dataset.ei);
  }
});
$('errbtn').onclick = (e) => {
  e.stopPropagation();
  const on = err.style.display !== 'block';
  err.style.display = on ? 'block' : 'none';
  $('errbtn').classList.toggle('on', on);
};
document.addEventListener('click', (e) => {
  if (err.style.display === 'block' && !e.target.closest('#err,#errbtn')) {
    err.style.display = 'none';
    $('errbtn').classList.remove('on');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && err.style.display === 'block' && !document.querySelector('.modal')) {
    err.style.display = 'none';
    $('errbtn').classList.remove('on');
  }
});
function pkgHint(t) {
  return /package|@preview/i.test(t) &&
    /(download|network|fetch|not found|failed|unavailable|could not)/i.test(t)
    ? '\n\n' +
        'Hint: this package could not be loaded. Check the package name and version, ' +
        'and that the server can reach packages.typst.org, or put the .tar.gz file ' +
        "of the package in the server's pkg folder (see the Packages tab for what " +
        'is bundled).'
    : '';
}
function fmtErr(e) {
  const r = fmtErr0(e);
  return r + pkgHint(r);
}
function fmtErr0(e) {
  if (Array.isArray(e))
    return e
      .map(
        (d) =>
          (d.severity || 'error') +
          ': ' +
          (d.message || JSON.stringify(d)) +
          (d.path ? '\n  at ' + d.path : '') +
          (d.range ? ' ' + d.range : ''),
      )
      .join('\n\n');
  return e && e.message ? e.message : String(e);
}
