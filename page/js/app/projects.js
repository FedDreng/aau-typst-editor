/*
 * Opening a project (and closing the one before): joining its live document,
 * showing uploaded files (pictures, PDFs), opening a file in the editor, and the
 * people in the header.
 */

function teardown() {
  WS.onClose();
  qnClose();
  lkCloseAll();
  SVP.close();
  SP.close();
  closeAssetView();
  if (view) {
    try {
      view.destroy();
    } catch (e) {}
    view = null;
  }
  if (provider) {
    const p = provider;
    provider = null;
    try {
      p.destroy();
    } catch (e) {}
  }
  if (ydoc) {
    const y = ydoc;
    ydoc = null;
    try {
      y.destroy();
    } catch (e) {}
  }
  pvTok++;
  pvBlank(ready ? 'Opening…' : 'Loading the Typst compiler…');
  clearErr();
  if (ready) statusEl.textContent = '';
  comments = [];
  activeCid = null;
  proj = null;
  remoteInfo = null;
  files = null;
  assets = null;
  dirs = null;
  active = null;
  assetCache.clear();
  commits = [];
  $('hist').hidden = true;
  $('fname').textContent = 'No file';
  $('users').innerHTML = '';
}
let openWant = null; // a file to open once the next project has loaded, instead of its main file
async function openProject(c) {
  c = String(c || '').trim();
  if (!/^[A-Za-z0-9]{4,16}$/.test(c)) throw new Error('That project link is not valid');
  let m;
  document.body.classList.add('wsLoad');
  try {
    m = await docFetch(c);
  } finally {
    document.body.classList.remove('wsLoad');
  }
  teardown();
  proj = m;
  setMode('editor');
  if (!m.ws)
    $('editor').innerHTML =
      '<div class="pv-wait"><span class="pv-spin"></span>Opening ' +
      esc(m.title || 'the project') +
      '…</div>';
  proj.ws = !!m.ws;
  if (!m.ws) store.set('aau:last', m.code);
  if (location.hash.slice(1) !== m.code) location.hash = m.code;
  ydoc = new Y.Doc();
  files = ydoc.getMap('files');
  assets = ydoc.getMap('assets');
  dirs = ydoc.getMap('dirs');
  closedDirs = loadClosedDirs();
  provider = new C.WebsocketProvider(
    (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws',
    m.code,
    ydoc,
    { protocols: ['aau.v1', token] },
  );
  const col = colorOf(me.email);
  provider.awareness.setLocalStateField('user', {
    name: me.name,
    color: col.color,
    colorLight: col.light,
    ah: me.ah,
    av: me.av || 0,
  });
  provider.awareness.on('change', renderUsers);
  provider.on('status', (e) => {
    $('conn').textContent =
      e.status === 'connected'
        ? proj.canEdit
          ? 'Connected'
          : proj.canComment
            ? 'Connected (comments only)'
            : 'Connected (view only)'
        : 'Reconnecting…';
  });
  localPrev = null;
  updatePvNote();
  bms = [];
  loadBm();
  comments = [];
  activeCid = null;
  drafts = {};
  updateBadge();
  provider.messageHandlers[4] = () => loadComments();
  provider.messageHandlers[5] = () => loadChat();
  chatMsgs = [];
  chatSeen = 0;
  if (!proj.ws) {
    loadChat();
    loadComments();
  }
  let shownFast = false;
  provider.on('sync', (s) => {
    if (s && !active) {
      if (
        files.has('script.final') &&
        files.has('main.typ') &&
        /screenplay/.test(String(files.get('main.typ')))
      )
        sideTab = 'script';
    }
    const want = openWant;
    if (s) openWant = null;
    if (s && !active && want && files.has(want)) openFile(want);
    if (s && !active)
      openFile(
        files.has('script.final') &&
          files.has('main.typ') &&
          /screenplay/.test(String(files.get('main.typ')))
          ? 'script.final'
          : files.has(mainName())
            ? mainName()
            : [...files.keys()][0],
      );
    if (s) applyMarks();
    // the first time the text is here: the kept preview, and the first compile without a pause
    if (s && !shownFast) {
      shownFast = true;
      pvOpenFast();
    }
  });
  files.observe(() => {
    if (!files) return;
    if (active && !files.has(active))
      openFile(files.has(mainName()) ? mainName() : [...files.keys()][0] || null);
    render(true);
    schedule();
  });
  files.observeDeep(() => {
    schedule();
    refreshOutline();
  });
  ydoc.getMap('meta').observe(() => {
    recompileNow();
    wcSoon();
  });
  assets.observe(() => {
    if (!assets) return;
    if (viewing && !assets.has(viewing)) closeAssetView();
    render(true);
    schedule();
  });
  dirs.observe(() => {
    if (dirs) render(true);
  });
  remoteInfo = null;
  vcBusy = '';
  render(true);
  if (proj.ws) {
    WS.onOpen();
    wsChrome();
  } else {
    loadHistory();
    loadRemote();
    SVP.open();
  }
}
let viewing = null,
  viewUrl = null;
const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  pdf: 'application/pdf',
};
function closeAssetView() {
  if (viewUrl) {
    URL.revokeObjectURL(viewUrl);
    viewUrl = null;
  }
  if (!viewing) return;
  viewing = null;
  $('imgview').hidden = true;
  $('imgview').innerHTML = '';
  $('editor').style.display = '';
  $('fname').textContent = active || 'No file';
}
async function viewAsset(n) {
  if (!assets || !assets.has(n)) return;
  const ext = (n.split('.').pop() || '').toLowerCase(),
    mime = MIME[ext];
  if (viewUrl) {
    URL.revokeObjectURL(viewUrl);
    viewUrl = null;
  }
  viewing = n;
  $('editor').style.display = 'none';
  $('imgview').hidden = false;
  $('fname').textContent = n;
  $('imgview').innerHTML =
    '<div class="stage"><span style="color:var(--muted)">Loading…</span></div>';
  render(true);
  try {
    const data = await getAsset(n);
    if (viewing !== n) return;
    const blob = new Blob([data], { type: mime || 'application/octet-stream' });
    viewUrl = URL.createObjectURL(blob);
    const kb =
      data.length < 1024
        ? data.length + ' B'
        : data.length < 1048576
          ? (data.length / 1024).toFixed(1) + ' KB'
          : (data.length / 1048576).toFixed(1) + ' MB';
    const iv = $('imgview');
    if (/^image\//.test(mime || '')) {
      iv.innerHTML =
        `<div class="stage"><img alt="${esc(n)}"></div><div class="meta">` +
        `<span id="imeta">${esc(n)} · ${kb}</span>` +
        `<button data-iv="dl">Download</button>` +
        `<button data-iv="close">Back to editor</button></div>`;
      const im = iv.querySelector('img');
      im.onload = () => {
        const m = $('imeta');
        if (m && viewing === n)
          m.textContent = `${n} · ${im.naturalWidth} × ${im.naturalHeight} px · ${kb}`;
      };
      im.src = viewUrl;
    } else if (mime === 'application/pdf') {
      iv.innerHTML =
        `<div class="stage" style="padding:0"><iframe title="${esc(n)}"></iframe>` +
        `</div><div class="meta"><span>${esc(n)} · ${kb}</span>` +
        `<button data-iv="dl">Download</button>` +
        `<button data-iv="close">Back to editor</button></div>`;
      iv.querySelector('iframe').src = viewUrl;
    } else {
      iv.innerHTML =
        `<div class="stage">` +
        `<span style="color:var(--muted)">No preview for this file type.</span>` +
        `</div><div class="meta"><span>${esc(n)} · ${kb}</span>` +
        `<button data-iv="dl">Download</button>` +
        `<button data-iv="close">Back to editor</button></div>`;
    }
  } catch (x) {
    if (viewing === n) {
      $('imgview').innerHTML =
        `<div class="stage"><span style="color:var(--err)">${esc(x.message)}` +
        `</span></div><div class="meta"><span></span>` +
        `<button data-iv="close">Back to editor</button></div>`;
    }
  }
}
$('imgview').addEventListener('click', (e) => {
  const b = e.target.closest('[data-iv]');
  if (!b) return;
  if (b.dataset.iv === 'close') {
    closeAssetView();
    render(true);
  } else if (b.dataset.iv === 'dl' && viewing && viewUrl) {
    const a = document.createElement('a');
    a.href = viewUrl;
    a.download = viewing.split('/').pop();
    a.click();
  }
});
function openFile(name) {
  closeAssetView();
  if (view) {
    view.destroy();
    view = null;
  }
  active = name;
  $('fname').textContent = name || 'No file';
  $('editor').innerHTML = '';
  if (typeof updatePvNote === 'function') updatePvNote();
  if (name && files.has(name)) {
    view = C.makeEditor(
      $('editor'),
      files.get(name),
      provider.awareness,
      !proj.canEdit,
      projectNames,
      {
        onComment: () => addComment(),
        onMarkClick: (id) => focusComment(id),
        vim: vimOn(),
        diags: () => diagsFor(name),
        onUpdate: () => {
          wcSoon();
          bmSync();
        },
        onBookmark: () => toggleBookmark(),
        autocorrect: acOn,
        lang: acLang,
        spellEnabled: spellEnabledNow,
        spellLang: () => spellLang() || projLang(),
        personal: personalDict,
        addWord: addPersonal,
        onSpellError: spellErr,
      },
    );
    provider.awareness.setLocalStateField('file', name);
    applySpell();
  }
  render(true);
  schedule();
  applyMarks();
  wcSoon();
  applyBm();
  toolVis();
  wsLinkChip();
  SP.onFile(name);
}
function renderUsers() {
  if (!provider) return;
  const st = [...provider.awareness.getStates().entries()],
    seen = new Set(),
    h = [];
  for (const [id, s] of st) {
    if (!s.user) continue;
    const k = s.user.name + s.user.color;
    if (seen.has(k)) continue;
    seen.add(k);
    h.push(
      `<span class="chip" data-cid="${id}" role="button" tabindex="0" title="` +
        (id === provider.awareness.clientID
          ? 'You'
          : esc(s.file ? 'Jump to ' + s.file : 'Not in a file')) +
        `">${avatarHtml(s.user, 20)}${esc(s.user.name)}` +
        (id === provider.awareness.clientID ? ' (you)' : '') +
        `</span>`,
    );
  }
  $('users').innerHTML = h.join('');
  fillAvatars($('users'));
  render(false);
}
