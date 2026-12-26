/*
 * /api/sources: what the Sources tab needs from other projects. The sources
 * themselves live in the workspace's own document (wsSrc, see
 * page/js/workspace/store.js); only the page reads and changes them.
 *
 *   GET  /api/sources?team=CODE   which sources each project of the team has, and how often each
 *                                 is cited (without a team: your own projects)
 *   GET  /api/sources/<code>      the text of a project's .bib files, to import from
 *   POST /api/sources/<code>      { list: [source, …] }: puts them in that project's .bib file
 */

const Y = require('../../vendor/libs.js').yjs;

const BIBLIB = require('../../src/biblib.js');
const { httpErr, limited, send } = require('../util.js');
const { db, rooms, save } = require('../store.js');
const { findDoc } = require('../projects.js');
const { room, withDoc } = require('../rooms.js');

const LIST_MAX = 300, // sources in one go
  BIB_MAX = 3e6; // characters in a .bib file

const textsOf = (doc) => {
  const out = {};
  doc.getMap('files').forEach((t, n) => {
    if (/\.(typ|bib)$/i.test(n)) out[n] = String(t);
  });
  return out;
};

// a project's sources, kept until it changes
const seen = new Map(); // project id → { at: its `updated` time, v }
function sourcesIn(d) {
  // (somebody has it open: its `updated` time is only written down now and then)
  if (rooms.has(d.id)) seen.delete(d.id);
  const c = seen.get(d.id);
  if (c && c.at === d.updated) return c.v;
  const v = withDoc(d, (doc) => {
    const files = textsOf(doc),
      cites = new Map(),
      list = [];
    for (const n in files)
      if (/\.typ$/i.test(n))
        for (const m of files[n].matchAll(/(?:@|cite\(\s*<)([A-Za-z0-9_][\w:.-]*)/g)) {
          // (a dot after a key ends the sentence)
          const k = m[1].replace(/[:.-]+$/, '');
          cites.set(k, (cites.get(k) || 0) + 1);
        }
    for (const n in files)
      if (/\.bib$/i.test(n))
        for (const e of BIBLIB.parse(files[n]).slice(0, 1000))
          list.push({
            key: e.key,
            cites: cites.get(e.key) || 0,
            f: { title: e.f.title || '', year: BIBLIB.yearOf(e.f), doi: BIBLIB.doiOf(e.f) },
          });
    return list;
  });
  if (!rooms.has(d.id)) seen.set(d.id, { at: d.updated, v });
  return v;
}

async function overview({ req, res, me, isMember }) {
  const team = new URL(req.url, 'http://x').searchParams.get('team') || '';
  if (team && !isMember(db.teams[team]))
    return send(res, 403, { error: 'Only team members can see this' });
  const projects = [];
  for (const d of Object.values(db.docs)) {
    if (d.ws || (team ? d.team !== team : d.team || d.owner !== me.email)) continue;
    try {
      projects.push({ code: d.editCode, old: d.oldCodes, title: d.title, refs: sourcesIn(d) });
    } catch {
      continue;
    }
    await new Promise(setImmediate); // let other requests through in between
  }
  return send(res, 200, { projects });
}

function add(d, me, list) {
  if (!Array.isArray(list) || !list.length || list.length > LIST_MAX)
    throw httpErr(400, `Pick between 1 and ${LIST_MAX} sources`);
  list = list.filter((s) => s && typeof s === 'object' && s.f && typeof s.f === 'object');
  const r = room(d);
  if (r.frozen) throw httpErr(413, 'That project is too big to add anything to');
  const files = r.doc.getMap('files'),
    { file, listed } = BIBLIB.target(textsOf(r.doc), (n) => r.doc.getMap('assets').has(n)),
    t = files.get(file),
    now = t ? t.toString() : '',
    { text, keys } = BIBLIB.merge(now, list);
  if (now.length + text.length > BIB_MAX) throw httpErr(413, `${file} would get too big`);
  if (text) {
    r.doc.transact(() => {
      if (t) t.insert(t.length, text);
      else files.set(file, new Y.Text(text));
    });
    (d.edits = d.edits || {})[me.email] = d.updated = Date.now();
    save();
  }
  return { file, listed, keys };
}

async function sourcesRoute(ctx) {
  const { req, res, key, m, j, me } = ctx;
  if (!key) return m === 'GET' ? overview(ctx) : send(res, 404, { error: 'Not found' });
  const [d, edit] = findDoc(key, req, me);
  if (!d || d.ws) return send(res, 404, { error: 'Project not found' });
  if (m === 'GET') {
    const files = withDoc(d, textsOf);
    return send(res, 200, {
      text: Object.keys(files)
        .filter((n) => /\.bib$/i.test(n))
        .map((n) => files[n])
        .join('\n')
        .slice(0, BIB_MAX),
    });
  }
  if (m !== 'POST') return send(res, 404, { error: 'Not found' });
  if (!edit) return send(res, 403, { error: 'You only have view access to that project' });
  if (limited('sources:' + me.email, 300, 3600e3))
    return send(res, 429, { error: 'Too many changes. Try again later.' });
  return send(res, 200, add(d, me, j.list));
}

module.exports = { sourcesRoute };
