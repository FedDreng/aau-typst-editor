/*
 * Comments on the text: they stay attached to their words when the text around
 * them changes. Writing, replying, resolving and jumping to a comment.
 */

let comments = [],
  cfilter = 'open',
  activeCid = null,
  drafts = {},
  pendC = false;
const relEnc = (r) => {
  let t = '';
  Y.encodeRelativePosition(r).forEach((b) => (t += String.fromCharCode(b)));
  return btoa(t);
};
const relDec = (b) => Y.decodeRelativePosition(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
function absOf(b, file) {
  try {
    const yt = files && files.get(file);
    if (!yt) return null;
    const a = Y.createAbsolutePositionFromRelativePosition(relDec(b), ydoc);
    return a && a.type === yt ? a.index : null;
  } catch {
    return null;
  }
}
const fmtT = (t) =>
  new Date(t).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
function updateBadge() {
  const n = comments.filter((c) => !c.resolved).length,
    b = $('cbadge');
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : n;
}
function applyMarks() {
  if (!view || !proj || !ydoc) return;
  const marks = comments
    .filter((c) => c.file === active && !c.resolved && !c.sug)
    .map((c) => {
      const f = absOf(c.from, c.file),
        t = absOf(c.to, c.file);
      return f == null || t == null ? null : { id: c.id, from: f, to: t, on: c.id === activeCid };
    })
    .filter(Boolean);
  C.setCommentMarks(view, marks);
  applySuggestions();
}
async function loadComments() {
  if (!proj || !proj.canComment) return;
  const code = proj.code;
  try {
    const r = await api('GET', 'comments/' + code);
    if (!proj || proj.code !== code) return;
    comments = r;
    atTell(
      'comment',
      code,
      r.flatMap((c) => [c, ...c.replies]),
    );
  } catch {
    return;
  }
  updateBadge();
  applyMarks();
  renderComments();
}
// a small button with only an icon
const cmtButton = (act, ids, title, icon) =>
  `<button class="ib" data-act="${act}" ${ids} title="${title}">${icon}</button>`;
function replyHtml(c, r) {
  const ids = `data-id="${c.id}" data-rid="${r.id}"`;
  return (
    `<div class="cmr">${avatarHtml(r, 22)}<div class="cmw">` +
    `<b>${esc(r.name)}</b> <small>${fmtT(r.time)}</small>` +
    `<div class="cmt">${atHtml(r)}</div></div>` +
    (r.canDelete ? cmtButton('crdel', ids, 'Delete reply', IC.x) : '') +
    `</div>`
  );
}
// one comment or suggested edit, with its replies
function commentHtml(c) {
  const id = `data-id="${c.id}"`;
  let buttons = '';
  if (c.canResolve && !c.sug)
    buttons += c.resolved
      ? cmtButton('cresolve', id, 'Reopen', IC.undo)
      : cmtButton('cresolve', id, 'Mark as resolved', IC.check);
  if (c.canDelete)
    buttons += cmtButton('cdel', id, c.sug ? 'Delete suggestion' : 'Delete comment', IC.x);
  return (
    `<div class="cm${c.id === activeCid ? ' on' : ''}" data-cid="${c.id}">` +
    `<div class="cmh" data-act="cgo" ${id}>${avatarHtml(c, 26)}` +
    `<div class="cmw"><b>${esc(c.name)}</b><small>${fmtT(c.time)} · ${esc(c.file)}</small></div>` +
    `<span class="cmx">${buttons}</span></div>` +
    (c.sug
      ? sugHtml(c)
      : `<blockquote class="cmq" data-act="cgo" ${id}>${esc(c.quote)}</blockquote>` +
        `<div class="cmt">${atHtml(c)}</div>`) +
    c.replies.map((r) => replyHtml(c, r)).join('') +
    `<div class="cmrep"><textarea rows="1" data-draft="${c.id}" placeholder="Reply…">` +
    `${esc(drafts[c.id] || '')}</textarea><button data-act="creply" ${id}>Reply</button>` +
    `</div></div>`
  );
}
// the Comments tab of the panel
function commentsHtml() {
  const open = comments.filter((c) => !c.resolved),
    done = comments.filter((c) => c.resolved),
    list = (cfilter === 'open' ? open : done)
      .slice()
      .sort((a, b) => a.file.localeCompare(b.file) || a.time - b.time);
  const filter = (value, name, n) =>
    `<button data-cf="${value}" class="${cfilter === value ? 'on' : ''}">${name} ${n}</button>`;
  const none =
    cfilter === 'open'
      ? '<p class="hint">No open comments. Select some text in the editor and press ' +
        'the comment icon (or Ctrl/Cmd+Shift+L) to leave one, or the pencil (or ' +
        'Ctrl/Cmd+Shift+X) to suggest a change.</p>'
      : '<p class="hint">Nothing resolved yet.</p>';
  return (
    `<div class="fh"><h3>Comments</h3><span class="fbtns">` +
    `<button class="ib" data-act="addcomment" ` +
    `title="Comment on the selected text (Ctrl/Cmd+Shift+L)" ` +
    `aria-label="Add comment">${IC.cmtplus}</button>` +
    `<button class="ib" data-act="addsug" ` +
    `title="Suggest a change to the selected text (Ctrl/Cmd+Shift+X)" ` +
    `aria-label="Suggest a change">${IC.suggest}</button></span></div>` +
    `<div class="seg sm">${filter('open', 'Open', open.length)}` +
    `${filter('done', 'Resolved', done.length)}</div>` +
    (list.map(commentHtml).join('') || none)
  );
}
function renderComments() {
  if (sideTab !== 'comments') return;
  const a = document.activeElement;
  if (a && a.matches && a.matches('#side-body textarea')) {
    pendC = true;
    return;
  }
  render(true);
  fillAvatars($('side-body'));
}
$('side-body').addEventListener('focusout', () => {
  if (pendC)
    setTimeout(() => {
      const a = document.activeElement;
      if (!(a && a.matches && a.matches('#side-body textarea'))) {
        pendC = false;
        renderComments();
      }
    }, 150);
});
$('side-body').addEventListener('input', (e) => {
  const d = e.target.dataset && e.target.dataset.draft;
  if (d) {
    drafts[d] = e.target.value;
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px';
  }
});
$('side-body').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.dataset && e.target.dataset.draft) {
    e.preventDefault();
    e.target.closest('.cm').querySelector('[data-act=creply]').click();
  }
});
$('side-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cf]');
  if (b) {
    cfilter = b.dataset.cf;
    render(true);
    fillAvatars($('side-body'));
  }
});
$('cbtn').onclick = () => addComment();
const askComment = (quote) =>
  modal((c, done) => {
    c.innerHTML =
      `<b>Add comment</b><blockquote class="cmq">${esc(quote.slice(0, 240))}` +
      `</blockquote><textarea rows="4" data-at placeholder="Write your comment…">` +
      `</textarea><p class="mm">Type @ to mention someone. Press Ctrl+Enter to post.</p>` +
      `<div class="row">` +
      `<button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">Comment</button></div>`;
    const t = c.querySelector('textarea');
    t.focus();
    const go = () => {
      const v = t.value.trim();
      if (v) done(v);
      else t.focus();
    };
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        go();
      }
    });
    c.querySelector('[data-r=ok]').onclick = go;
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
async function addComment() {
  if (!proj || !proj.canComment || !view || !active || !files.has(active)) return;
  const st = view.state;
  let { from, to } = st.selection.main;
  if (from === to) {
    const ln = st.doc.lineAt(from);
    from = ln.from;
    to = ln.to;
  }
  const quote = st.sliceDoc(from, to).trim();
  if (!quote) {
    toast('Select some text to comment on first');
    return;
  }
  const yt = files.get(active),
    file = active,
    fr = relEnc(Y.createRelativePositionFromTypeIndex(yt, from)),
    tr = relEnc(Y.createRelativePositionFromTypeIndex(yt, to, -1));
  const text = await askComment(quote);
  if (text) await postComment({ file, from: fr, to: tr, quote: quote.slice(0, 300), text });
}
// saves a new comment or suggestion and shows it in the list
async function postComment(c) {
  try {
    const r = await api('POST', 'comments/' + proj.code, c);
    activeCid = r.id;
    cfilter = 'open';
    sideTab = 'comments';
    setSideOpen(true);
    await loadComments();
    render(true);
    fillAvatars($('side-body'));
    const el = document.querySelector('.cm[data-cid="' + r.id + '"]');
    if (el) el.scrollIntoView({ block: 'nearest' });
  } catch (x) {
    toast(x.message);
  }
}
function focusComment(id) {
  activeCid = id;
  cfilter = 'open';
  sideTab = 'comments';
  setSideOpen(true);
  render(true);
  fillAvatars($('side-body'));
  applyMarks();
  const el = document.querySelector('.cm[data-cid="' + id + '"]');
  if (el) el.scrollIntoView({ block: 'nearest' });
}
function gotoComment(id) {
  const c = comments.find((x) => x.id === id);
  if (!c) return;
  activeCid = id;
  const pos = absOf(c.from, c.file);
  if (pos == null || !files.has(c.file)) toast('The commented text has been deleted');
  else jumpTo(c.file, pos);
  render(true);
  fillAvatars($('side-body'));
  applyMarks();
}
