/*
 * History: the versions the server keeps by itself, the commits, and what
 * changed since each. Either can be put back, whole or one file at a time.
 */

async function loadHistory() {
  if (!proj) return;
  const code = proj.code;
  let got, auto;
  try {
    [got, auto] = await Promise.all([
      api('GET', 'git/' + code + '/log'),
      proj.canEdit ? api('GET', 'versions/' + code) : [],
    ]);
  } catch {
    return;
  }
  if (!proj || proj.code !== code) return;
  // the side bar is only drawn again when a list changed
  if (JSON.stringify([got, auto]) === JSON.stringify([commits, autoVers])) return;
  commits = got;
  autoVers = auto;
  render(false);
}
// ---- the automatic versions in the side bar: one line per day, which opens to its versions
const autoOpen = new Set(); // the days that are open
function autoDay(t) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const n = Math.ceil((start - t) / 864e5); // days ago
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 7) return new Date(t).toLocaleDateString('en', { weekday: 'long' });
  return 'Older';
}
const autoWhy = { restore: 'before a restore', pull: 'before a pull' };
function autoVersHtml() {
  const days = new Map();
  for (const v of autoVers) {
    const k = autoDay(v.t);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(v);
  }
  const time = { hour: '2-digit', minute: '2-digit' },
    row = (v, k) =>
      `<button class="nm item vauto" data-act="showauto" data-t="${v.t}">` +
      (k === 'Older'
        ? new Date(v.t).toLocaleString(undefined, { day: 'numeric', month: 'short', ...time })
        : new Date(v.t).toLocaleTimeString(undefined, time)) +
      ` <small>${esc(autoWhy[v.why] || v.by.join(', '))}</small></button>`;
  return (
    '<h3>Automatic versions</h3>' +
    ([...days]
      .map(([k, list]) => {
        const open = autoOpen.has(k);
        return (
          `<button class="nm item vday" data-act="autoday" data-k="${k}" aria-expanded="${open}">` +
          `${k}<small>${list.length}</small></button>` +
          (open ? list.map((v) => row(v, k)).join('') : '')
        );
      })
      .join('') || '<p>None yet.</p>') +
    '<p class="vhint">Saved every 10 minutes while someone writes.</p>'
  );
}
function renderDiff(a, b) {
  return C.diffLines(a, b)
    .map((p) => {
      const L = p.value.replace(/\n$/, '').split('\n');
      if (p.added) return L.map((l) => `<span class="a">+ ${esc(l)}</span>`).join('');
      if (p.removed) return L.map((l) => `<span class="d">- ${esc(l)}</span>`).join('');
      return (L.length > 6 ? [...L.slice(0, 2), '…', ...L.slice(-2)] : L)
        .map((l) => `<span class="c">  ${esc(l)}</span>`)
        .join('');
    })
    .join('');
}
// where a version is on the server
const verUrl = (kind, id) =>
  kind === 'auto' ? `versions/${proj.code}/${id}` : `git/${proj.code}/show/${id}`;
let histShown = null; // the version that is open: { kind: 'auto' or 'git', id }
async function showVersion(kind, id) {
  const c = kind === 'auto' ? autoVers.find((x) => x.t === +id) : commits.find((x) => x.oid === id),
    code = proj.code,
    d = await api('GET', verUrl(kind, id));
  if (!c || !proj || proj.code !== code) return;
  histShown = { kind, id };
  const ed = proj.canEdit,
    cur = {},
    when = new Date(kind === 'auto' ? c.t : c.time * 1000).toLocaleString(),
    who = kind === 'auto' ? c.by.join(', ') : c.author,
    button = (n) =>
      ed ? `<button data-hact="restore" data-file="${esc(n)}">Restore this file</button>` : '';
  files.forEach((t, n) => (cur[n] = t.toString()));
  let out =
    `<div style="display:flex;gap:8px;align-items:center"><b style="flex:1">` +
    `${esc(kind === 'auto' ? 'Automatic version' : c.message)}</b>` +
    (ed ? `<button data-hact="restore">Restore whole project</button>` : '') +
    `<button data-hact="close">Close</button></div>` +
    `<p style="color:var(--muted)">${who ? esc(who) + ' · ' : ''}${when}` +
    `. Showing what changed between this version and now (green = added since, ` +
    `red = removed since).</p>`;
  let any = false;
  for (const n of [...new Set([...Object.keys(d.files), ...Object.keys(cur)])].sort()) {
    const a = d.files[n],
      b = cur[n];
    if (a === b) continue;
    any = true;
    out +=
      `<div style="display:flex;gap:8px;align-items:center"><b style="flex:1">` +
      `${esc(n)} <small>(` +
      (a === undefined ? 'added since' : b === undefined ? 'deleted since' : 'changed') +
      `)</small></b>` +
      button(n) +
      `</div><div class="diff">${renderDiff(a || '', b || '')}</div>`;
  }
  const ca = [...assets.keys()];
  for (const n of new Set([...d.assets, ...ca])) {
    if (d.assets.includes(n) && ca.includes(n)) continue;
    any = true;
    out +=
      `<p>${wsIc('image', 14)} <b>${esc(n)}</b> <small>(` +
      (d.assets.includes(n) ? 'deleted since' : 'added since') +
      `)</small> ` +
      button(n) +
      '</p>';
  }
  if (!any) out += '<p>No differences from the current version.</p>';
  $('hist').innerHTML = out;
  $('hist').hidden = false;
}
$('hist').addEventListener('click', async (e) => {
  const el = e.target.closest('[data-hact]');
  if (!el) return;
  if (el.dataset.hact === 'close') {
    $('hist').hidden = true;
    return;
  }
  const f = el.dataset.file,
    { kind, id } = histShown;
  if (
    !(await askConfirm(
      f ? 'Restore ' + f + '?' : 'Restore the whole project?',
      (f
        ? 'This file goes back to how it was in this version, for everyone.'
        : 'Everything goes back to this version, for everyone.') +
        ' How it is now is kept under Automatic versions.',
      { ok: 'Restore', danger: true },
    ))
  )
    return;
  try {
    const url = kind === 'auto' ? verUrl(kind, id) + '/restore' : `git/${proj.code}/restore`,
      r = await api('POST', url, { oid: id, file: f || undefined });
    $('hist').hidden = true;
    say(
      r.missing && r.missing.length
        ? 'Restored, but these pictures are no longer kept: ' + r.missing.join(', ')
        : 'Restored',
    );
    loadHistory();
  } catch (x) {
    say(x.message);
  }
});
