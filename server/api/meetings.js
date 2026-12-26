/*
 * /api/meetings: puts the meeting log of a workspace into a project, as the
 * file meeting-log.typ (see ../meeting-log.js).
 *
 *   POST /api/meetings/<workspace code>  { to: <project code> }
 *
 * The page asks again when a meeting has changed. Only what is different in the
 * file is written, so the people in that project notice nothing else.
 */

const Y = require('../../vendor/libs.js').yjs;

const { WD } = require('../../src/wslib.js');
const { httpErr, limited, send } = require('../util.js');
const { save } = require('../store.js');
const { findDoc, SAMPLE } = require('../projects.js');
const { room } = require('../rooms.js');
const { calSource } = require('../calendar.js');
const { setText } = require('../git.js');
const { FILE, logFile, MARK } = require('../meeting-log.js');

const FILE_MAX = 2e6; // characters

// what a new project starts with, in place of the example text
const MAIN = `#set page(paper: "a4", margin: 2.5cm, numbering: "1")
#set text(size: 11pt)

= Meeting log

#include "${FILE}"
`;

async function meetingsRoute({ req, res, key, m, j, me }) {
  const [ws] = key ? findDoc(key, req, me) : [];
  if (m !== 'POST' || !ws || !ws.ws) return send(res, 404, { error: 'Not found' });
  const [d, edit] = findDoc(String(j.to || ''), req, me);
  if (!d || d.ws) return send(res, 404, { error: 'Project not found' });
  if (!edit) return send(res, 403, { error: 'You only have view access to that project' });
  if (limited('meetings:' + me.email, 600, 3600e3))
    return send(res, 429, { error: 'Too many changes. Try again later.' });

  const text = logFile(calSource(ws).items, WD.today()),
    r = room(d),
    files = r.doc.getMap('files'),
    t = files.get(FILE),
    main = files.get('main.typ'),
    now = t ? t.toString() : null;
  if (r.frozen || text.length > FILE_MAX)
    throw httpErr(413, 'That project is too big to add anything to');
  if (now && !now.startsWith(MARK))
    throw httpErr(409, `That project has a ${FILE} of its own. Rename or delete it first.`);
  const fresh = !t && main && main.toString() === SAMPLE;
  if (now !== text) {
    r.doc.transact(() => {
      if (t) setText(t, text);
      else files.set(FILE, new Y.Text(text));
      if (fresh) setText(main, MAIN);
    });
    (d.edits = d.edits || {})[me.email] = d.updated = Date.now();
    save();
  }
  return send(res, 200, { title: d.title, file: FILE, changed: now !== text });
}

module.exports = { meetingsRoute };
