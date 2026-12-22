/*
 * History: the saved versions of a project, and what changed in each.
 */

async function loadHistory() {
  if (!proj) return;
  let got;
  try {
    got = await api('GET', 'git/' + proj.code + '/log');
  } catch {
    return;
  }
  // the side bar is only drawn again when the list changed
  if (JSON.stringify(got) === JSON.stringify(commits)) return;
  commits = got;
  render(false);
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
async function showCommit(oid) {
  const c = commits.find((x) => x.oid === oid),
    d = await api('GET', `git/${proj.code}/show/${oid}`),
    ed = proj.canEdit,
    cur = {};
  files.forEach((t, n) => (cur[n] = t.toString()));
  let out =
    `<div style="display:flex;gap:8px;align-items:center"><b style="flex:1">${esc(c.message)}</b>` +
    (ed ? `<button data-hact="restore" data-oid="${oid}">Restore whole project</button>` : '') +
    `<button data-hact="close">Close</button></div>` +
    `<p style="color:var(--muted)">${esc(c.author)} · ` +
    `${new Date(c.time * 1000).toLocaleString()}` +
    `. Showing what changed between this commit and now (green = added since, ` +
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
      (ed
        ? `<button data-hact="restore" data-oid="${oid}" data-file="${esc(n)}">Restore this file</button>`
        : '') +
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
      (ed
        ? `<button data-hact="restore" data-oid="${oid}" data-file="${esc(n)}">Restore this file</button>`
        : '') +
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
  const f = el.dataset.file;
  if (
    !(await askConfirm(
      f ? 'Restore ' + f + '?' : 'Restore the whole project?',
      f
        ? 'This file goes back to how it was in this commit, for everyone.'
        : 'Everything goes back to this commit, for everyone. Anything not committed ' +
            'will be replaced, so commit first if you want to keep it.',
      { ok: 'Restore', danger: true },
    ))
  )
    return;
  try {
    await api('POST', `git/${proj.code}/restore`, { oid: el.dataset.oid, file: f || undefined });
    $('hist').hidden = true;
    say('Restored');
  } catch (x) {
    say(x.message);
  }
});
