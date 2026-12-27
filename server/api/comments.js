/*
 * /api/comments and /api/chat: comments on the text (a suggested edit is a
 * comment too), their replies, and the chat of a project.
 */

const { code, send } = require('../util.js');
const { db, save } = require('../store.js');
const { notifyComments } = require('../rooms.js');
const { belongsTo, findDoc } = require('../projects.js');
const { notify, present } = require('../updates.js');
const { pubUser } = require('../accounts.js');
const { atOut, namedIn, names, peopleOf } = require('../mentions.js');
const { decide, readSug, undecide } = require('../suggestions.js');

// The code a notification links to. Only the owner and the team members get the edit code; anyone
// else in a comment thread (a supervisor, say) gets the comment code, so a notification never
// hands out more access than that person already has.
const codeFor = (email, d) => (belongsTo(d, email) ? d.editCode : d.supCode || d.viewCode);
// Whether someone in a comment thread may still be told about it. After the project got new codes,
// anyone from outside must have opened it again first: the notification would give them a new code,
// and they may be the one it was changed for.
const mayNotify = (email, d) =>
  !d.codesAt ||
  belongsTo(d, email) ||
  (((db.users[email] || {}).seenDoc || {})[d.id] || 0) > d.codesAt;

// Tells everyone `c` names, also when they have the project open (they may be looking elsewhere).
// `before`: who was named already, when a comment is changed.
function tellNamed(d, me, c, before = []) {
  for (const e of new Set((c.at || []).map((x) => x.e)))
    if (e !== me.email && !before.includes(e) && mayNotify(e, d))
      notify(e, {
        kind: 'mention',
        title: me.name + ' mentioned you in ' + d.title,
        text: c.text.slice(0, 120),
        doc: codeFor(e, d),
      });
}

const clean = (v, n) =>
  String(v == null ? '' : v)
    .trim()
    .slice(0, n);

// ---- what the page gets to see

// Who wrote it and what it says, the same for a comment, a reply and a chat message.
function messageOut(x, me) {
  const u = db.users[x.by] || { email: x.by };
  return {
    id: x.id,
    by: x.by,
    name: u.name || x.by,
    ...pubUser(u),
    time: x.time,
    text: x.text,
    at: atOut(x, me),
    mine: x.by === me.email,
  };
}
const sugOut = (s) => ({
  was: s.was,
  to: s.to,
  done: s.done,
  by: s.by && ((db.users[s.by] || {}).name || s.by),
});
function commentOut(c, me, edit) {
  const may = (x) => x.by === me.email || edit;
  return {
    ...messageOut(c, me),
    file: c.file,
    from: c.from,
    to: c.to,
    quote: c.quote,
    resolved: !!c.resolved,
    sug: c.sug && sugOut(c.sug),
    canDelete: may(c),
    canResolve: may(c),
    replies: (c.replies || []).map((r) => ({ ...messageOut(r, me), canDelete: may(r) })),
  };
}

// ---- comments

/* Each of these gets `ctx`: what the router gives every route, plus the project `d`, whether this
   person can edit it (`edit`), and `c`, the comment it is about. `done(c)` saves, tells everyone
   who has the project open, and answers with the comment. */

// who can be named with @ (never their emails)
function listPeople({ res, d, me }) {
  const people = peopleOf(d)
    .filter((u) => u.email !== me.email)
    .map((u) => ({ name: u.name, ...pubUser(u) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return send(res, 200, people);
}

function addComment({ res, d, j, me, done }) {
  const text = clean(j.text, 2000),
    file = clean(j.file, 120),
    from = clean(j.from, 300),
    to = clean(j.to, 300),
    sug = readSug(j.sug); // a suggested edit (then the comment itself may be empty)
  if (j.sug && !sug) return send(res, 400, { error: 'Change something in the text first' });
  if (!text && !sug) return send(res, 400, { error: 'Write a comment first' });
  if (!file || !from || !to) return send(res, 400, { error: 'Select some text to comment on' });
  const c = {
    id: code(10),
    by: me.email,
    time: Date.now(),
    file,
    from,
    to,
    quote: clean(j.quote, 300),
    text,
    at: namedIn(d, text),
    resolved: false,
    replies: [],
  };
  if (sug) c.sug = sug;
  d.comments.push(c);
  if (d.comments.length > 2000) d.comments.shift();
  // the owner hears about it, unless they are looking at it or are named in it (told below)
  if (me.email !== d.owner && !present(d.owner, d) && !names(c, d.owner))
    notify(d.owner, {
      kind: 'comment',
      title: me.name + (sug ? ' suggested a change in ' : ' commented on ') + d.title,
      text: (text || sug.to || 'Remove: ' + sug.was).slice(0, 120),
      doc: d.editCode,
    });
  tellNamed(d, me, c);
  return done(c);
}

// `act`: accept, reject, or reopen (decide again)
function decideSuggestion({ res, d, edit, me, c, act, done }) {
  if (!c.sug) return send(res, 400, { error: 'This is not a suggestion' });
  if (!edit) return send(res, 403, { error: 'Only editors can decide on a suggestion' });
  if (act === 'reopen') {
    undecide(d, c);
    return done(c);
  }
  decide(d, c, me, act === 'accept');
  if (c.by !== me.email && !present(c.by, d) && mayNotify(c.by, d))
    notify(c.by, {
      kind: 'comment',
      title: `${me.name} ${act}ed your suggestion in ${d.title}`,
      text: (c.sug.to || 'Remove: ' + c.sug.was).slice(0, 120),
      doc: codeFor(c.by, d),
    });
  return done(c);
}

function addReply({ res, d, j, me, c, done }) {
  const text = clean(j.text, 2000);
  if (!text) return send(res, 400, { error: 'Write a reply first' });
  const r = { id: code(10), by: me.email, time: Date.now(), text, at: namedIn(d, text) };
  c.replies = c.replies || [];
  c.replies.push(r);
  tellNamed(d, me, r);
  // everybody in the thread, and the owner
  for (const e of new Set([c.by, d.owner, ...c.replies.map((x) => x.by)]))
    if (e !== me.email && !names(r, e) && !present(e, d) && mayNotify(e, d))
      notify(e, {
        kind: 'reply',
        title: me.name + ' replied in ' + d.title,
        text: text.slice(0, 120),
        doc: codeFor(e, d),
      });
  return done(c);
}

function changeComment({ res, d, edit, j, me, c, done }) {
  // the file it is on moved or was renamed: the page sends the new name and positions
  if (typeof j.file === 'string') {
    if (!edit) return send(res, 403, { error: 'Only editors can move files' });
    const file = clean(j.file, 120),
      from = clean(j.from, 300),
      to = clean(j.to, 300);
    if (!file || !from || !to) return send(res, 400, { error: 'Missing file or position' });
    Object.assign(c, { file, from, to });
  }
  if (typeof j.resolved === 'boolean') {
    if (c.sug) return send(res, 400, { error: 'Accept or reject the suggestion instead' });
    if (!(edit || c.by === me.email))
      return send(res, 403, { error: 'Only the author or an editor can resolve this' });
    c.resolved = j.resolved;
  }
  if (typeof j.text === 'string') {
    if (c.by !== me.email)
      return send(res, 403, { error: 'You can only edit your own comments' });
    const text = clean(j.text, 2000);
    if (!text) return send(res, 400, { error: 'The comment cannot be empty' });
    const before = (c.at || []).map((x) => x.e);
    c.text = text;
    c.at = namedIn(d, text);
    tellNamed(d, me, c, before);
  }
  return done(c);
}

// a whole comment, or with ?reply=<id> only that reply
function removeComment({ req, res, d, edit, me, c }) {
  const rid = new URL(req.url, 'http://x').searchParams.get('reply');
  const r = rid && (c.replies || []).find((x) => x.id === rid);
  if (rid && !r) return send(res, 404, { error: 'Reply not found' });
  if (!(edit || (r || c).by === me.email)) return send(res, 403, { error: 'Not allowed' });
  if (r) c.replies = c.replies.filter((x) => x !== r);
  else d.comments = d.comments.filter((x) => x !== c);
  save();
  notifyComments(d);
  return send(res, 200, { ok: true });
}

/* /api/comments/<project>[/people | /<comment>[/reply | /accept | /reject | /reopen]] */
async function commentsRoute(ctx) {
  const { req, res, parts, key, m, me } = ctx;
  const [d, edit, role] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (role === 'view')
    return send(res, 403, { error: 'Comments are not available with the view-only code' });
  d.comments = d.comments || [];
  const done = (c) => {
    save();
    notifyComments(d);
    return send(res, 200, commentOut(c, me, edit));
  };
  const cid = parts[4],
    act = parts[5],
    more = { ...ctx, d, edit, act, done };

  if (!cid && m === 'GET')
    return send(
      res,
      200,
      d.comments.map((c) => commentOut(c, me, edit)),
    );
  if (cid === 'people' && m === 'GET') return listPeople(more);
  if (!cid && m === 'POST') return addComment(more);

  const c = d.comments.find((x) => x.id === cid);
  if (!c) return send(res, 404, { error: 'Comment not found' });
  more.c = c;
  if (m === 'POST' && ['accept', 'reject', 'reopen'].includes(act)) return decideSuggestion(more);
  if (m === 'POST' && act === 'reply') return addReply(more);
  if (m === 'PUT') return changeComment(more);
  if (m === 'DELETE') return removeComment(more);
  return send(res, 404, { error: 'Not found' });
}

// ---- chat

/* /api/chat/<project>[/<message>] */
async function chatRoute({ req, res, parts, key, m, j, me }) {
  const [d, edit, role] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (role === 'view')
    return send(res, 403, { error: 'Chat is not available with the view-only code' });
  d.chat = d.chat || [];
  if (m === 'GET')
    return send(
      res,
      200,
      d.chat.slice(-200).map((c) => messageOut(c, me)),
    );
  if (m === 'POST') {
    const text = clean(j.text, 1500);
    if (!text) return send(res, 400, { error: 'Write a message first' });
    const c = { id: code(10), by: me.email, time: Date.now(), text, at: namedIn(d, text) };
    d.chat.push(c);
    tellNamed(d, me, c);
    if (d.chat.length > 1000) d.chat.shift();
    save();
    notifyComments(d, 5);
    return send(res, 200, messageOut(c, me));
  }
  if (m === 'DELETE' && parts[4]) {
    const c = d.chat.find((x) => x.id === parts[4]);
    if (!c) return send(res, 404, { error: 'Not found' });
    if (!(c.by === me.email || edit)) return send(res, 403, { error: 'Not allowed' });
    d.chat = d.chat.filter((x) => x !== c);
    save();
    notifyComments(d, 5);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

module.exports = { chatRoute, commentsRoute };
