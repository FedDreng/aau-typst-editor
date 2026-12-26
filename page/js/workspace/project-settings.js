/*
 * The workspace's project settings (who sees it, exporting it as JSON), and the
 * Documents tab: which tasks and cards point at the file that is open.
 */

function wsSettingsHtml() {
  if (!WS.canEdit()) return '';
  const g = WSD.cfg().guests;
  return (
    `<h3>Workspace</h3>` +
    `<label class="te-chk" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0">` +
    `<input type="checkbox" id="wsguests" ${g ? 'checked' : ''}` +
    ` style="width:auto;margin-top:3px">` +
    `<span>Show Canvas, Tasks, Timeline and Calendar to supervisors and view-only ` +
    `links (they can look, not change)</span></label>` +
    `<p class="hint">Off by default, so supervisors only see the document. The ` +
    `workspace is hidden from them, not locked away: anyone with a link can in ` +
    `principle read the data.</p>` +
    `<div class="row" style="flex-wrap:wrap;gap:0 6px">` +
    `<button data-wsa="feed">Calendar feed…</button>` +
    `<button data-wsa="export">Export workspace (JSON)</button></div>`
  );
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'wsguests' && WS.canEdit()) {
    WSD.setCfg({ guests: e.target.checked });
    WS.renderTabs();
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#side-body [data-wsa]');
  if (!b) return;
  if (b.dataset.wsa === 'feed') wsFeedDialog();
  else if (b.dataset.wsa === 'export') wsExportJson();
});
function wsExportJson() {
  const o = {
    format: 'aau-typst-workspace',
    version: 1,
    exported: new Date().toISOString(),
    project: proj.title,
    config: WSD.cfg(),
    items: WSD.items(),
    canvas: { nodes: WSD.cards(), edges: WSD.edges() },
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' }),
  );
  a.download = safe(proj.title) + '-workspace.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- Documents tab: which tasks and cards point at the file that is open ---------- */
function wsLinkChip() {
  const b = document.getElementById('wslinks');
  if (b) b.hidden = true;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('#wslinks');
  if (!b || !active) return;
  const r = WSD.refsOf(active),
    L = [
      ...r.items.map((i) => ({
        v: 'i:' + i.id,
        t: i.title || '(untitled)',
        sub: i.k === 'task' ? 'Task' : i.k === 'ms' ? 'Milestone' : 'Event',
        ic: i.k === 'task' ? 'task' : i.k === 'ms' ? 'ms' : 'event',
      })),
      ...r.cards.map((c) => ({
        v: 'c:' + c.id,
        t: 'Card on the canvas',
        sub: 'Canvas',
        ic: 'canvas',
      })),
    ];
  const v = await wsMenu(b, L, { w: 240, right: true });
  if (!v) return;
  if (v.startsWith('i:')) WS.openItem(v.slice(2));
  else {
    WS.show('canvas');
    setTimeout(() => WCV && WCV.focusCard(v.slice(2)), 60);
  }
});

/* the header of a workspace: no share / download / git, the tabs and the gear of the home page instead */
function wsChrome() {
  const ws = mode === 'editor' && !!proj && !!proj.ws;
  if (ws)
    for (const i of ['share', 'dlwrap', 'back', 'hsep', 'htitle', 'gitwrap']) {
      const e = $(i);
      if (e) e.style.display = 'none';
    }
  // your own picture is in the corner already, so the gear stays where it is on the Projects page
  if (ws) $('gear').style.display = 'inline-flex';
  document.body.classList.toggle('wsHome', ws);
  WS.renderTabs();
}
