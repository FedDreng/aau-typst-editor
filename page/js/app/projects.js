/*
 * Opening a project (and closing the one before): joining its live document,
 * showing uploaded files (pictures, PDFs), opening a file in the editor, and the
 * people in the header.
 */

function teardown() {
  saveCursor(); // leaving the project: keep where you were
  WS.onClose();
  paClose();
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
  if (ready) setStatus('');
  comments = [];
  activeCid = null;
  proj = null;
  remoteInfo = null;
  files = null;
  assets = null;
  dirs = null;
  active = null;
  assetCache.clear();
  pvAssetCache.clear();
  pvImgDrop(); // the preview's picture links
  pvPics.clear(); // and the smaller copies of its pictures
  commits = [];
  autoVers = [];
  $('hist').hidden = true;
  $('fname').textContent = 'No file';
  $('users').innerHTML = '';
  peopleTipHide();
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
  proj.ws = !!m.ws; // a workspace (tasks, canvas and so on) is stored as a project too
  setMode('editor');
  if (!proj.ws) {
    $('editor').innerHTML =
      '<div class="pv-wait"><span class="pv-spin"></span>Opening ' +
      esc(m.title || 'the project') +
      '…</div>';
    store.set('aau:last', m.code);
  }
  if (location.hash.slice(1) !== m.code) location.hash = m.code;

  joinDocument();
  closedDirs = loadClosedDirs();
  localPrev = null;
  updatePvNote();
  bms = [];
  loadBm();
  comments = [];
  activeCid = null;
  drafts = {};
  updateBadge();
  chatMsgs = [];
  chatSeen = 0;
  if (!proj.ws) {
    loadChat();
    loadComments();
  }
  provider.on('sync', openFirstFile());
  watchProject();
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
// Joins the project's live document: everybody in it sees each other's changes at once.
function joinDocument() {
  ydoc = new Y.Doc();
  files = ydoc.getMap('files');
  assets = ydoc.getMap('assets');
  dirs = ydoc.getMap('dirs');
  provider = new C.WebsocketProvider(
    (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws',
    proj.code,
    ydoc,
    { protocols: ['aau.v1', token] },
  );
  // how the others see you
  const col = colorOf(me.email);
  provider.awareness.setLocalStateField('user', {
    name: me.name,
    color: col.color,
    colorLight: col.light,
    ah: me.ah,
    av: me.av || 0,
  });
  provider.awareness.on('change', renderUsers);
  provider.awareness.on('change', nameTagsMoved);
  provider.on('status', (e) => {
    const only = proj.canEdit ? '' : proj.canComment ? ' (comments only)' : ' (view only)';
    $('conn').textContent = e.status === 'connected' ? 'Connected' + only : 'Reconnecting…';
  });
  // what the server says over the same connection (server/rooms.js)
  provider.messageHandlers[4] = () => loadComments();
  provider.messageHandlers[5] = () => loadChat();
  provider.messageHandlers[6] = () => codesRefresh();
  provider.on('connection-close', (e) => {
    if (e && e.code === 4403) codesLost();
    if (e && e.code === 4404) projectGone();
  });
}
const isScreenplay = () =>
  files.has('script.final') &&
  files.has('main.typ') &&
  /screenplay/.test(String(files.get('main.typ')));
// → what to do when the document is here, and again after each time the connection was lost
function openFirstFile() {
  let shownFast = false;
  return (synced) => {
    if (!synced) return;
    const want = openWant;
    openWant = null;
    if (!active) {
      if (isScreenplay()) sideTab = 'script';
      // the file that was asked for, or the one you had open last time in this project
      const last = !proj.ws && store.get(lastFileKey());
      if (want && files.has(want)) openFile(want);
      else if (last && files.has(last)) {
        openFile(last);
        restoreCursor(); // and where you were in it, with the preview there too
      }
    }
    if (!active) openFile(isScreenplay() ? 'script.final' : mainOrFirst());
    applyMarks();
    // the first time the text is here: the kept preview, and the first compile without a pause
    if (!shownFast) {
      shownFast = true;
      pvOpenFast();
    }
  };
}
const mainOrFirst = () => (files.has(mainName()) ? mainName() : [...files.keys()][0]);
// Draws the file list again and compiles when something changes, by you or somebody else.
function watchProject() {
  files.observe(() => {
    if (!files) return;
    if (active && !files.has(active)) openFile(mainOrFirst() || null);
    render(true);
    schedule();
  });
  files.observeDeep((_, tr) => {
    schedule(!tr.local);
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
        (proj && proj.canEdit && /^(png|jpe?g|webp)$/.test(ext)
          ? `<button data-iv="crop">Crop</button>`
          : '') +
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
  } else if (b.dataset.iv === 'crop' && viewing && viewUrl) {
    cropAsset(viewing);
  } else if (b.dataset.iv === 'dl' && viewing && viewUrl) {
    const a = document.createElement('a');
    a.href = viewUrl;
    a.download = viewing.split('/').pop();
    a.click();
  }
});
// Cropping (or making smaller) a picture that is already in the project. Then: replace it, so
// every #image("…") of it shows the new one, or keep both and save the new one next to it.
async function cropAsset(n) {
  if (!proj || !proj.canEdit || !assets.has(n)) return;
  const ext = n.split('.').pop().toLowerCase(),
    base = n.split('/').pop();
  let r;
  try {
    const data = await getAsset(n);
    const f = new File([data], base, { type: MIME[ext] || 'image/png' });
    r = await cropImage(f, { title: 'Crop “' + base + '”', ok: 'Save', tune: true });
    if (!r || r === f) return; // cancelled, or nothing changed
  } catch (x) {
    return toast(x.message);
  }
  const dir = n.slice(0, n.length - base.length);
  let to = dir + r.name;
  if (to === n) {
    const a = await askChoice('Save the cropped picture', 'What should happen to ' + base + '?', [
      {
        v: 'replace',
        t: 'Replace ' + base,
        d: 'Everyone in the project gets the cropped one, wherever it is used',
        primary: true,
      },
      {
        v: 'both',
        t: 'Keep both',
        d: 'The cropped one is saved as ' + freeName(n).slice(dir.length),
      },
    ]);
    if (a === null) return;
    if (a === 'both') to = freeName(n);
  } else if (assets.has(to) || files.has(to)) to = freeName(to); // another format: a new file
  try {
    await api(
      'POST',
      `asset/${proj.code}/${encodeURIComponent(to)}`,
      await r.arrayBuffer(),
      'bin-up',
    );
    assets.set(to, { size: r.size, v: Date.now() });
    assetCache.delete(to);
  } catch (x) {
    return toast(x.message);
  }
  if (to === n) {
    toast('Cropped ' + base);
    viewAsset(n);
  } else {
    toast('Saved as ' + to.slice(dir.length) + '. Use it with #image("/' + to + '")');
    viewAsset(to);
  }
  render(true);
}
// The file you have open is kept in this browser, per project, so coming back to the project
// opens it again instead of the main file.
const lastFileKey = () => 'aau:file:' + proj.id;
// Where the cursor was in that file, too. It is kept the way comments keep their place (a
// position in the shared text, not a number), so it stays right when others edit before it.
const lastPosKey = () => 'aau:pos:' + proj.id;
function saveCursor() {
  clearTimeout(saveCursorT);
  if (!view || !proj || proj.ws || !active || !files || !files.has(active)) return;
  const at = Y.createRelativePositionFromTypeIndex(
    files.get(active),
    view.state.selection.main.head,
  );
  store.set(lastPosKey(), JSON.stringify({ f: active, at: relEnc(at) }));
}
let saveCursorT = null;
const saveCursorSoon = () => {
  clearTimeout(saveCursorT);
  saveCursorT = setTimeout(saveCursor, 600);
};
addEventListener('pagehide', saveCursor);
function restoreCursor() {
  let o = null;
  try {
    o = JSON.parse(store.get(lastPosKey()) || 'null');
  } catch {}
  if (!o || o.f !== active || !view || typeof o.at !== 'string') return;
  const pos = absOf(o.at, active);
  if (pos === null) return;
  view.dispatch({
    selection: { anchor: Math.min(pos, view.state.doc.length) },
    scrollIntoView: true,
  });
  pvJumpSoon(); // the preview goes there once it is shown, also when following is off
}
function openFile(name) {
  closeAssetView();
  if (name && proj && !proj.ws && files && files.has(name)) store.set(lastFileKey(), name);
  if (view) {
    saveCursor(); // the file you leave keeps its place until you open another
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
        onSuggest: () => addSuggestion(),
        onMarkClick: (id) => focusComment(id),
        vim: vimOn(),
        diags: () => diagsFor(name),
        onUpdate: () => {
          wcSoon();
          bmSync();
          saveCursorSoon();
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
  SP.onFile(name);
}
