/*
 * Suggested edits: a comment that also says what the text should become. The project itself stays
 * as it is until an editor accepts. That happens here and not on a page, so two people who press
 * Accept at the same time never put the text in twice.
 *
 * A suggestion is a comment `c` with `c.sug`:
 *   was, to   the text now, and the text it should become (either can be empty, not both)
 *   done      'yes' (accepted) or 'no' (rejected); not there while it is open
 *   by, at    who decided, and when
 */

const Y = require('../vendor/libs.js').yjs;
const { room } = require('./rooms.js');
const { httpErr } = require('./util.js');

const SUG_MAX = 4000; // characters, for the old and the new text each

const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n') : '');
// what a page sent, checked; or null when it is no suggestion
function readSug(s) {
  if (!s || typeof s !== 'object') return null;
  const was = text(s.was),
    to = text(s.to);
  if (was === to) return null;
  if (was.length > SUG_MAX || to.length > SUG_MAX)
    throw httpErr(400, 'That is too much text for one suggestion. Pick a shorter piece.');
  return { was, to };
}

// Where `now` stands in the file: it starts at c.from, a place that follows its letter around when
// the text before it changes. Null when the text there is no longer the same.
function find(doc, c, now) {
  const t = doc.getMap('files').get(c.file);
  if (!(t instanceof Y.Text)) return null;
  let at;
  try {
    at = Y.createAbsolutePositionFromRelativePosition(
      Y.decodeRelativePosition(Buffer.from(c.from, 'base64')),
      doc,
    );
  } catch {
    return null;
  }
  if (!at || at.type !== t) return null;
  return t.toString().startsWith(now, at.index) ? { t, i: at.index } : null;
}
const place = (t, i, side) =>
  Buffer.from(
    Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(t, i, side)),
  ).toString('base64');

// Puts `to` where `now` stands. Only the part that differs is changed, so cursors and comments on
// the rest of it stay in place.
function swap(d, c, now, to, sorry) {
  const { doc } = room(d),
    hit = find(doc, c, now);
  if (!hit) throw httpErr(409, sorry);
  const { t, i } = hit,
    max = Math.min(now.length, to.length);
  let a = 0,
    b = 0;
  while (a < max && now[a] === to[a]) a++;
  while (b < max - a && now[now.length - 1 - b] === to[to.length - 1 - b]) b++;
  // (never between the two halves of an emoji)
  if (a && /[\uD800-\uDBFF]/.test(now[a - 1] || '')) a--;
  if (b && /[\uDC00-\uDFFF]/.test(now[now.length - b] || '')) b--;
  doc.transact(() => {
    if (now.length - a - b) t.delete(i + a, now.length - a - b);
    if (to.length - a - b) t.insert(i + a, to.slice(a, to.length - b));
  });
  // the first letter may be a new one: note the place again
  c.from = place(t, i);
  c.to = place(t, i + to.length, -1);
}

function decide(d, c, me, yes) {
  const s = c.sug;
  if (s.done) throw httpErr(409, 'Somebody else already decided on this suggestion');
  if (yes)
    swap(d, c, s.was, s.to, 'The text has changed since this was suggested, so change it by hand');
  Object.assign(s, { done: yes ? 'yes' : 'no', by: me.email, at: Date.now() });
  c.resolved = true;
  if (yes) (d.edits = d.edits || {})[me.email] = s.at;
}
// open again; the old text comes back if it was accepted
function undecide(d, c) {
  const s = c.sug;
  if (!s.done) return;
  if (s.done === 'yes')
    swap(d, c, s.to, s.was, 'The text has changed since this was accepted, so change it by hand');
  delete s.done;
  delete s.by;
  delete s.at;
  c.resolved = false;
}

module.exports = { decide, readSug, undecide };
