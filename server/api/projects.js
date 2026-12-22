/*
 * /api/dash, folder, search, fav, bm, thumb, import, ws and doc: the
 * dashboard, folders, search, favourites, bookmarks, importing, and
 * creating, changing, moving and deleting projects.
 */

const fs = require('fs');
const path = require('path');

const { THUMBS_DIR, UPLOADS_DIR } = require('../config.js');
const { cleanText, code, limited, send } = require('../util.js');
const { db, docFile, rooms, save, writeAtomic } = require('../store.js');
const { IMG_LONG, IMG_SHORT, imgKind, sendImage } = require('../static.js');
const { calCache, codesChanged, withDoc } = require('../rooms.js');
const {
  belongsTo,
  findDoc,
  isOldCode,
  listTemplates,
  meta,
  newDoc,
  renewCodes,
} = require('../projects.js');
const { actCache, activityFor, notify } = require('../updates.js');
const { pubUser, trackUpload } = require('../accounts.js');
const { svForget } = require('../surveys.js');
const { calIdx, calSource } = require('../calendar.js');
const { repoDir } = require('../git.js');
const { importZip } = require('../zip-import.js');

// deleting a project: its live room, files, pictures, git copy and thumbnail
function removeDoc(d) {
  if (d.calToken) {
    calIdx.delete(d.calToken);
    calCache.delete(d.calToken);
  }
  svForget(d);
  delete db.docs[d.id];
  delete db.sizes[d.id];
  const rm = rooms.get(d.id);
  if (rm) {
    rooms.delete(d.id);
    for (const c of rm.conns.keys()) {
      try {
        c.close(1008, 'This project was deleted');
      } catch {}
    }
    try {
      rm.awareness.destroy();
      rm.doc.destroy();
    } catch {}
  }
  for (const x of [path.join(UPLOADS_DIR, d.id), repoDir(d.id)])
    fs.rm(x, { recursive: true, force: true }, () => {});
  for (const x of [path.join(THUMBS_DIR, d.id + '.png'), docFile(d.id)])
    fs.rm(x, { force: true }, () => {});
}
async function searchRoute({ req, res, me, isMember }) {
  const q = String(new URL(req.url, 'http://x').searchParams.get('q') || '')
    .trim()
    .toLowerCase()
    .slice(0, 100);
  if (q.length < 2) return send(res, 200, []);
  if (limited('search:' + me.email, 60, 60000))
    return send(res, 429, { error: 'Searching too fast. Wait a moment.' });
  const out = [];
  let scanned = 0;
  for (const d of Object.values(db.docs).sort((a, b) => b.updated - a.updated)) {
    if (d.ws || !(d.owner === me.email || (d.team && isMember(db.teams[d.team])))) continue;
    if (++scanned > 600) break;
    const hits = [];
    let more = 0;
    try {
      withDoc(d, (doc) =>
        doc.getMap('files').forEach((t, n) => {
          const txt = t.toString(),
            low = txt.toLowerCase();
          let i = low.indexOf(q);
          while (i >= 0) {
            if (hits.length < 4) {
              const ls = txt.lastIndexOf('\n', i - 1) + 1,
                le = txt.indexOf('\n', i);
              hits.push({
                file: n,
                line: txt.slice(0, i).split('\n').length,
                text: txt.slice(
                  Math.max(ls, i - 30),
                  Math.min(le < 0 ? txt.length : le, i + q.length + 60),
                ),
                at: i - Math.max(ls, i - 30),
                len: q.length,
              });
            } else more++;
            i = low.indexOf(q, i + q.length);
          }
        }),
      );
    } catch {}
    if (hits.length)
      out.push({
        id: d.id,
        title: d.title,
        code: d.editCode,
        team: d.team ? (db.teams[d.team] || {}).name : null,
        hits,
        more,
      });
    if (out.length >= 30) break;
  }
  return send(res, 200, out);
}
// ---- favourites (at most MAX_FAVS per person) and per-person bookmarks
const MAX_FAVS = 5;

async function favRoute({ req, res, key, j, me, scopeOk, liveFavs }) {
  const [d] = findDoc(key, req, me);
  if (!d || !scopeOk(d)) return send(res, 404, { error: 'Project not found' });
  if (limited('fav:' + me.email, 200, 3600e3))
    return send(res, 429, { error: 'Slow down a little and try again.' });
  let f = liveFavs();
  const on = j.on !== undefined ? !!j.on : !f.includes(d.id);
  if (on && !f.includes(d.id)) {
    if (f.length >= MAX_FAVS)
      return send(res, 400, {
        error: 'You can have up to ' + MAX_FAVS + ' favourites. Remove one first.',
      });
    f.push(d.id);
  }
  if (!on) f = f.filter((id) => id !== d.id);
  me.favs = f;
  save();
  return send(res, 200, { favs: f });
}
async function bmRoute({ req, res, key, m, j, me }) {
  const [d] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  me.bm = me.bm || {};
  if (m === 'GET') return send(res, 200, me.bm[d.id] || []);
  if (!Array.isArray(j.list)) return send(res, 400, { error: 'Bookmarks must be a list' });
  if (limited('bm:' + me.email, 600, 3600e3))
    return send(res, 429, { error: 'Too many bookmark changes. Try again shortly.' });
  me.bm[d.id] = j.list
    .slice(0, 100)
    .map((b) => ({
      id: cleanText(b && b.id, 24) || code(8),
      file: cleanText(b && b.file, 200),
      line: Math.max(1, Math.min(1e7, (b && b.line) | 0)),
      text: cleanText(b && b.text, 120),
      label: cleanText(b && b.label, 80),
    }))
    .filter((b) => b.file);
  const ids = Object.keys(me.bm);
  if (ids.length > 400) for (const id of ids.slice(0, ids.length - 400)) delete me.bm[id];
  save();
  return send(res, 200, { ok: true });
}
async function dashRoute({ req, res, me, isMember, liveFavs }) {
  const tc = (new URL(req.url, 'http://x').searchParams.get('team') || '').toUpperCase() || null;
  const ord = me.teamOrder || [],
    teams = Object.entries(db.teams)
      .filter(([, t]) => isMember(t))
      .map(([c, t], i) => ({
        code: c,
        name: t.name,
        av: t.avatar || 0,
        k: ord.indexOf(c) < 0 ? 1e6 + i : ord.indexOf(c),
      }))
      .sort((a, b) => a.k - b.k)
      .map(({ k, ...x }) => x);
  const t = tc ? db.teams[tc] : null;
  if (tc && !isMember(t)) return send(res, 403, { error: 'You are not a member of this team' });
  const inScope = (x) => !x.ws && (tc ? x.team === tc : !x.team && x.owner === me.email);
  let dueTasks = [];
  try {
    const wd = Object.values(db.docs).find(
      (x) => x.ws && (tc ? x.team === tc : !x.team && x.owner === me.email),
    );
    if (wd)
      dueTasks = calSource(wd)
        .items.filter((o) => o.k === 'task' && !o.done && o.due)
        .map((o) => String(o.due).slice(0, 10))
        .slice(0, 500);
  } catch {}
  return send(res, 200, {
    teams,
    dueTasks,
    team: t
      ? {
          code: tc,
          name: t.name,
          av: t.avatar || 0,
          owner: t.owner === me.email,
          members: t.members.map((e) => ({
            email: e,
            name: (db.users[e] || {}).name || e,
            isOwner: e === t.owner,
            ...pubUser(db.users[e] || { email: e }),
          })),
          pending: db.invites.filter((i) => i.team === tc).map((i) => i.email),
        }
      : null,
    updates: activityFor(me).length,
    favIds: liveFavs(),
    favs: liveFavs()
      .map((id) => db.docs[id])
      .map((d) => ({
        id: d.id,
        title: d.title,
        code: d.editCode,
        folder: d.folder || null,
        updated: d.updated,
        thumb: d.thumb || 0,
        owner: (db.users[d.owner] || {}).name || '',
        team: d.team ? (db.teams[d.team] || {}).name || '' : '',
      })),
    inbox:
      db.invites.filter((i) => i.email === me.email).length +
      (me.notes || []).filter((n) => !n.read).length,
    folders: Object.values(db.folders)
      .filter(inScope)
      .map((f) => ({ id: f.id, name: f.name, parent: f.parent || null })),
    docs: Object.values(db.docs)
      .filter(inScope)
      .sort((a, b) => b.updated - a.updated)
      .map((d) => ({
        id: d.id,
        title: d.title,
        code: d.editCode,
        old: d.oldCodes,
        folder: d.folder || null,
        updated: d.updated,
        thumb: d.thumb || 0,
        owner: (db.users[d.owner] || {}).name || '',
      })),
  });
}
const sameScope = (f, team, owner) =>
  !!f && (f.team || null) === (team || null) && (!!team || f.owner === owner);

async function folderRoute({ res, key, m, j, me, isMember, scopeOk }) {
  if (m === 'POST') {
    const name = cleanText(j.name, 60);
    if (!name) return send(res, 400, { error: 'Folder name required' });
    if (
      Object.values(db.folders).filter((f) => f.owner === me.email).length >= 600 ||
      limited('mkfolder:' + me.email, 200, 3600e3)
    )
      return send(res, 429, { error: 'Too many folders. Delete unused ones or try again later.' });
    const team = j.team ? String(j.team).toUpperCase() : null;
    if (team && !isMember(db.teams[team]))
      return send(res, 403, { error: 'You are not a member of this team' });
    const parent = j.parent || null;
    if (parent && !sameScope(db.folders[parent], team, me.email))
      return send(res, 404, { error: 'Parent folder not found' });
    const f = { id: code(10), name, team, parent, owner: me.email };
    db.folders[f.id] = f;
    save();
    return send(res, 200, { id: f.id, name });
  }
  const f = db.folders[key];
  if (!f || !scopeOk(f)) return send(res, 404, { error: 'Folder not found' });
  if (m === 'PUT') {
    const name = cleanText(j.name, 60);
    if (!name) return send(res, 400, { error: 'Folder name required' });
    f.name = name;
    save();
    return send(res, 200, { ok: true });
  }
  if (m === 'DELETE') {
    if (
      Object.values(db.folders).some((x) => x.parent === f.id) ||
      Object.values(db.docs).some((x) => x.folder === f.id)
    )
      return send(res, 400, {
        error: 'Folder is not empty. Move or delete what is inside it first.',
      });
    delete db.folders[f.id];
    save();
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}
async function thumbRoute({ req, res, raw, key, m, me, scopeOk }) {
  if (m === 'GET') {
    const d = db.docs[key];
    if (!d || !scopeOk(d)) return send(res, 404, { error: 'No thumbnail' });
    return sendImage(
      req,
      res,
      path.join(THUMBS_DIR, d.id + '.png'),
      req.url.includes('v=') ? IMG_LONG : IMG_SHORT,
    );
  }
  if (m === 'POST') {
    const [d, edit] = findDoc(key, req, me);
    if (!d) return send(res, 404, { error: 'Project not found' });
    if (!edit) return send(res, 403, { error: 'View-only code' });
    if (raw.length < 100 || raw.length > 400000 || imgKind(raw) !== 'png')
      return send(res, 400, { error: 'Thumbnail must be a PNG under 400 KB' });
    if (limited('th:' + me.email, 120, 3600e3))
      return send(res, 429, { error: 'Too many thumbnails. Try again later.' });
    await writeAtomic(path.join(THUMBS_DIR, d.id + '.png'), raw);
    d.thumb = Date.now();
    save();
    return send(res, 200, { thumb: d.thumb });
  }

  return send(res, 404, { error: 'Not found' });
}
async function importRoute({ req, res, raw, me, isMember }) {
  const q = new URL(req.url, 'http://x').searchParams,
    team = q.get('team') ? String(q.get('team')).toUpperCase() : null;
  if (team && !db.teams[team]) return send(res, 404, { error: 'Team not found' });
  if (team && !isMember(db.teams[team]))
    return send(res, 403, { error: 'You are not a member of this team' });
  const folder = q.get('folder') || null;
  if (folder && !sameScope(db.folders[folder], team, me.email))
    return send(res, 404, { error: 'Folder not found' });
  if (
    Object.values(db.docs).filter((x) => x.owner === me.email && !x.ws).length >= 600 ||
    limited('import:' + me.email, 30, 3600e3)
  )
    return send(res, 429, {
      error: 'You have created a lot of projects. Delete unused ones or try again later.',
    });
  if (!raw || raw.length < 22)
    return send(res, 400, { error: 'That does not look like a zip file.' });
  const r = await importZip(raw);
  const nd = newDoc(q.get('title') || 'Imported project', team, me.email, null, r.src);
  if (folder) {
    nd.folder = folder;
    save();
  }
  try {
    trackUpload(me, raw.length, nd.id);
  } catch (e) {
    console.error('upload alert', e.message);
  }
  return send(res, 200, Object.assign(meta(nd, true), { import: r.summary }));
}
async function wsRoute({ res, key, me, isMember }) {
  // the hidden workspace (Canvas, Tasks, Timeline, Calendar, Surveys) of the home page ("me") or of
  // a team; made on first use
  const tc = String(key || '').toUpperCase(),
    team = tc && tc !== 'ME' ? tc : null;
  if (team) {
    if (!db.teams[team]) return send(res, 404, { error: 'Team not found' });
    if (!isMember(db.teams[team]))
      return send(res, 403, { error: 'You are not a member of this team' });
  }
  let d = Object.values(db.docs).find(
    (x) => x.ws && (team ? x.team === team : !x.team && x.owner === me.email),
  );
  if (!d) {
    if (limited('wsmk:' + me.email, 30, 3600e3))
      return send(res, 429, { error: 'Slow down a little and try again.' });
    d = newDoc('Workspace', team, me.email, null, { texts: new Map(), assets: [], main: null });
    d.ws = team ? 'team' : 'home';
    save();
  }
  return send(res, 200, meta(d, true));
}
// moving a project to another team, or to your own projects ({ team: null }). It lands at the top
// level there. Whoever may delete the project (its owner, or a member of its team) may move it,
// into a team they are in. The page asks them to type the team's name first.
async function moveRoute({ req, res, key, j, me, isMember, scopeOk }) {
  const [d] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (d.ws) return send(res, 403, { error: 'A workspace cannot be moved' });
  if (!scopeOk(d))
    return send(res, 403, { error: 'Only the owner or a team member can move this project' });
  const to = j.team ? String(j.team).toUpperCase() : null,
    t = to ? db.teams[to] : null;
  if (to && !t) return send(res, 404, { error: 'Team not found' });
  if (to && !isMember(t)) return send(res, 403, { error: 'You are not a member of this team' });
  if ((d.team || null) === to) return send(res, 400, { error: 'The project is already there' });
  if (limited('move:' + me.email, 60, 3600e3))
    return send(res, 429, { error: 'Too many moves. Try again later.' });
  d.team = to;
  // if its team is deleted, a project goes back to its owner, so the owner must be in the new place
  if (!t || !t.members.includes(d.owner)) d.owner = me.email;
  delete d.folder; // folders belong to one team (or one person)
  if (t)
    for (const e of t.members)
      if (e !== me.email)
        notify(e, {
          kind: 'move',
          title: me.name + ' moved ' + d.title + ' to ' + t.name,
          text: 'Everyone in the team can open and change it.',
          doc: d.editCode,
        });
  actCache.clear(); // the "while you were away" lists depend on who can see the project
  save();
  return send(res, 200, meta(d, true));
}
// New codes for a project ({ all: true }: the supervisor and view-only codes too), for when a link
// reached someone who should not have it. Not for guests with the edit code: they could lock the
// project's own people's links out.
async function codesRoute({ req, res, key, j, me, scopeOk }) {
  const [d] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (d.ws) return send(res, 403, { error: 'A workspace has no codes to share' });
  if (!scopeOk(d))
    return send(res, 403, { error: 'Only the owner or a team member can make new codes' });
  if (limited('codes:' + d.id, 10, 3600e3))
    return send(res, 429, { error: 'The codes were changed a lot just now. Try again later.' });
  renewCodes(d, j.all === true);
  codesChanged(d, (c) => belongsTo(d, c.email) || !isOldCode(d, c.code));
  actCache.clear(); // (the "while you were away" lists name projects by their code)
  save();
  return send(res, 200, Object.assign(meta(d, true), { own: true }));
}
async function docRoute({ req, res, key, m, j, me, isMember, scopeOk }) {
  if (m === 'POST') {
    const team = j.team ? String(j.team).toUpperCase() : null;
    if (team && !db.teams[team]) return send(res, 404, { error: 'Team not found' });
    if (team && !isMember(db.teams[team]))
      return send(res, 403, { error: 'You are not a member of this team' });
    const folder = j.folder || null;
    if (folder && !sameScope(db.folders[folder], team, me.email))
      return send(res, 404, { error: 'Folder not found' });
    const tid = j.template ? String(j.template) : null;
    if (tid && !listTemplates().some((t) => t.id === tid))
      return send(res, 404, { error: 'Template not found' });
    if (
      Object.values(db.docs).filter((x) => x.owner === me.email && !x.ws).length >= 600 ||
      limited('mkdoc:' + me.email, 120, 3600e3)
    )
      return send(res, 429, {
        error: 'You have created a lot of projects. Delete unused ones or try again later.',
      });
    const nd = newDoc(j.title, team, me.email, tid);
    if (folder) {
      nd.folder = folder;
      save();
    }
    return send(res, 200, meta(nd, true));
  }
  const [d, edit, role] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  // (own: whether they may make new codes)
  if (m === 'GET') return send(res, 200, Object.assign(meta(d, edit, role), { own: scopeOk(d) }));
  if (d.ws) return send(res, 403, { error: 'A workspace cannot be changed this way' });
  if (!edit) return send(res, 403, { error: 'View-only code' });
  if (m === 'PUT') {
    if (typeof j.title === 'string') d.title = cleanText(j.title, 80) || 'Untitled';
    if (j.supPages !== undefined) {
      const v = String(j.supPages || '').replace(/\s+/g, '');
      if (v && !/^\d{1,4}(-\d{1,4})?$/.test(v))
        return send(res, 400, { error: 'Use a page number or a range like 3-7' });
      if (v) d.supPages = v;
      else delete d.supPages;
    }
    if (j.folder !== undefined) {
      if (j.folder === null) delete d.folder;
      else if (sameScope(db.folders[j.folder], d.team, d.owner)) d.folder = j.folder;
      else return send(res, 404, { error: 'Folder not found' });
    }
    save();
    return send(res, 200, meta(d, true));
  }
  if (m === 'DELETE') {
    if (!scopeOk(d))
      return send(res, 403, { error: 'Only the owner or a team member can delete this project' });
    removeDoc(d);
    save();
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

module.exports = {
  bmRoute,
  codesRoute,
  dashRoute,
  docRoute,
  favRoute,
  folderRoute,
  importRoute,
  moveRoute,
  removeDoc,
  searchRoute,
  thumbRoute,
  wsRoute,
};
