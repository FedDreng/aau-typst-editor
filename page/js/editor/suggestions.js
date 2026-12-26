/*
 * Suggested edits: say how a piece of the text should read, and an editor accepts or rejects it.
 * A suggestion is a comment with `sug` ({ was, to }), so it has replies and @names, and
 * supervisors can make them too. The text itself changes only on Accept, which the server does
 * (server/suggestions.js). Here: the window to write one, and how it looks in the text and list.
 */

IC.suggest =
  '<svg viewBox="0 0 24 24">' +
  '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17zM13.5 8.5l3 3M14 20h6"/></svg>';
const SUG_MAX = 4000; // characters (the server has the same limit)

/* The part of `was` that `now` changes, in whole words: { skip, was, to }, where `skip` is how far
   into the text it starts. Small, so that others can go on with the rest of the paragraph, but
   never without a word to hold on to when there is one. Null when nothing changed. */
function sugPart(was, now) {
  if (was === now) return null;
  const max = Math.min(was.length, now.length),
    word = (s, i) => i >= 0 && i < s.length && !/\s/.test(s[i]);
  let a = 0,
    b = 0;
  while (a < max && was[a] === now[a]) a++;
  while (b < max - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  const left = () => {
      while (a && word(was, a - 1)) a--;
    },
    right = () => {
      while (b && word(was, was.length - b)) b--;
    };
  // a word that is cut in two, in the old text or the new
  if (word(was, a) || word(now, a) || a === was.length - b) left();
  if (word(was, was.length - b - 1) || word(now, now.length - b - 1)) right();
  if (a === was.length - b) {
    // only new text: take the word before it along, or else the one after it
    while (a && !word(was, a - 1)) a--;
    left();
    if (!was.slice(a, was.length - b).trim()) {
      while (b && !word(was, was.length - b)) b--;
      right();
    }
  }
  return { skip: a, was: was.slice(a, was.length - b), to: now.slice(a, now.length - b) };
}
// both texts in one, as in the list and the window
const sugDiff = (was, to) =>
  C.diffWords(was, to)
    .map((d) => {
      const t = esc(d.value);
      return d.added ? `<ins>${t}</ins>` : d.removed ? `<del>${t}</del>` : t;
    })
    .join('');
// where an open suggestion stands in its file, or null when that text was changed since
function sugAt(c) {
  const at = absOf(c.from, c.file);
  return at != null && files.get(c.file).toString().startsWith(c.sug.was, at) ? at : null;
}
function applySuggestions() {
  C.setSuggestions(
    view,
    comments
      .filter((c) => c.sug && !c.resolved && c.file === active)
      .map((c) => ({ id: c.id, from: sugAt(c), ...c.sug, on: c.id === activeCid }))
      .filter((c) => c.from != null),
  );
}
// a suggestion's card in the Comments tab: the change, why, and the buttons
function sugHtml(c) {
  const s = c.sug,
    btn = (act, label, cls = '') =>
      `<button data-act="sug" data-do="${act}" data-id="${c.id}"${cls}>${label}</button>`;
  let foot = '';
  if (s.done)
    foot =
      `<small>${s.done === 'yes' ? 'Accepted' : 'Rejected'} by ${esc(s.by || '?')}</small>` +
      (proj.canEdit ? btn('reopen', s.done === 'yes' ? 'Undo' : 'Reopen') : '');
  else if (sugAt(c) == null)
    foot =
      '<small>The text has changed since, so this no longer fits.</small>' +
      (proj.canEdit ? btn('reject', 'Reject') : '');
  else if (proj.canEdit)
    foot = btn('accept', 'Accept', ' class="primary"') + btn('reject', 'Reject');
  return (
    `<div class="sugd" data-act="cgo" data-id="${c.id}">${sugDiff(s.was, s.to)}</div>` +
    (c.text ? `<div class="cmt">${atHtml(c)}</div>` : '') +
    (foot ? `<div class="sugf">${foot}</div>` : '')
  );
}
async function sugDecide(el) {
  el.disabled = true; // (a second click would only hear that it is decided already)
  try {
    await api('POST', `comments/${proj.code}/${el.dataset.id}/${el.dataset.do}`, {});
  } finally {
    await loadComments();
  }
}

const askSuggestion = (was) =>
  modal((c, done) => {
    c.classList.add('sugcard');
    c.innerHTML =
      `<b>Suggest a change</b><p class="mm">Write the text the way it should be. Nothing changes ` +
      `until somebody accepts it.</p><textarea rows="6" class="sugt" aria-label="The new text" ` +
      `spellcheck="false"></textarea><div class="sugd" aria-live="polite"></div>` +
      `<textarea rows="2" class="sugn" data-at placeholder="Why? (you can leave this empty)">` +
      `</textarea><div class="row"><button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">Suggest</button></div>`;
    const t = c.querySelector('.sugt'),
      note = c.querySelector('.sugn'),
      ok = c.querySelector('[data-r=ok]'),
      show = () => {
        c.querySelector('.sugd').innerHTML = sugDiff(was, t.value);
        ok.disabled = t.value === was;
      };
    t.value = was;
    show();
    t.focus();
    t.setSelectionRange(was.length, was.length);
    t.addEventListener('input', show);
    const go = () => {
      if (t.value !== was) done({ now: t.value, note: note.value.trim() });
    };
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        go();
      }
    });
    ok.onclick = go;
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
// on the selected text, or else the line the cursor is on
async function addSuggestion() {
  if (!proj || !proj.canComment || !view || !active || !files.has(active)) return;
  const st = view.state;
  let { from, to } = st.selection.main;
  if (from === to) ({ from, to } = st.doc.lineAt(from));
  const was = st.sliceDoc(from, to),
    yt = files.get(active),
    file = active;
  if (was.length > SUG_MAX) {
    toast('Select a shorter piece of text to suggest a change to');
    return;
  }
  // (others can go on writing while the window is open)
  const start = relEnc(Y.createRelativePositionFromTypeIndex(yt, from)),
    r = await askSuggestion(was);
  if (!r || !proj || files.get(file) !== yt) return;
  const at = absOf(start, file);
  if (at == null || !yt.toString().startsWith(was, at)) {
    toast('Somebody changed this text in the meantime. Try again.');
    return;
  }
  const part = sugPart(was, r.now),
    p = at + part.skip;
  await postComment({
    file,
    from: relEnc(Y.createRelativePositionFromTypeIndex(yt, p)),
    to: relEnc(Y.createRelativePositionFromTypeIndex(yt, p + part.was.length, -1)),
    quote: part.was.slice(0, 300),
    text: r.note,
    sug: { was: part.was, to: part.to },
  });
}
$('sbtn').onclick = () => addSuggestion();
