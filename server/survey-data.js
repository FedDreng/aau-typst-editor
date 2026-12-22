/*
 * Survey answers inside reports: copies a survey's answers into a data file
 * in a project, keeps it up to date, and the survey editor's requests.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Y = require('../vendor/libs.js').yjs;
const SVLIB = require('../src/svlib.js');

const { httpErr, limited, send } = require('./util.js');
const { db, save, writeAtomic } = require('./store.js');
const { room, svDefCache, withDoc } = require('./rooms.js');
const { findDoc } = require('./projects.js');
const { streamPlain } = require('./static.js');
const {
  svConsentFile,
  svConsentOf,
  svDefinition,
  svExists,
  svFileAnswers,
  svFilesDir,
  svIds,
  svIdx,
  svRead,
  svRewrite,
  svState,
} = require('./surveys.js');

/* can this person put this project's content somewhere else (their own or their team's)? */
const svMine = (t, me) =>
  t.owner === me.email ||
  !!(t.team && db.teams[t.team] && (db.teams[t.team].members || []).includes(me.email));

/* for people who can edit the project: the survey list with links and counts, answers, and
   switching links on and off */

/* ---------- survey data inside reports: the survey lives in a home/team workspace, the data file
   is written into a project ---------- */
const svAccessibleWs = (me) =>
  Object.values(db.docs).filter(
    (w) =>
      w.ws &&
      (w.team
        ? !!(db.teams[w.team] && (db.teams[w.team].members || []).includes(me.email))
        : w.owner === me.email),
  );
function svYSet(t, next) {
  // replace the text of a Y.Text with the smallest edit (so other people's cursors stay put)
  const cur = t.toString();
  if (cur === next) return false;
  const hi = (c) => c >= 0xd800 && c <= 0xdbff,
    lo = (c) => c >= 0xdc00 && c <= 0xdfff,
    m = Math.min(cur.length, next.length);
  let a = 0;
  while (a < m && cur.charCodeAt(a) === next.charCodeAt(a)) a++;
  if (a > 0 && hi(cur.charCodeAt(a - 1))) a--;
  let b = 0;
  while (b < m - a && cur.charCodeAt(cur.length - 1 - b) === next.charCodeAt(next.length - 1 - b))
    b++;
  if (b > 0 && lo(cur.charCodeAt(cur.length - b))) b--;
  if (cur.length - a - b > 0) t.delete(a, cur.length - a - b);
  if (next.length - a - b > 0) t.insert(a, next.slice(a, next.length - b));
  return true;
}
const svClock = (ms, tz) => {
  const d = new Date(ms - (Number.isFinite(tz) ? tz : 0) * 60000);
  return d.toISOString().replace('T', ' ').slice(0, 16);
};
function svDataText(w, sid, tz, file) {
  svDefCache.delete(w.id + '/' + sid);
  const def = svDefinition(w, sid);
  if (!def) return null;
  const rs = svRead(w.id, sid),
    now = Date.now(),
    clock = (ms) => svClock(ms, tz);
  const sv = def.sv;
  return {
    text: SVLIB.typstFile(sv, def.qs, rs, {
      at: now,
      when: clock(now),
      raw: sv.raw,
      fmtTime: clock,
      file,
    }),
    n: rs.length,
    sv,
  };
}
const svTzOf = (j) => {
  const v = Number(j && j.tz);
  return Number.isFinite(v) && Math.abs(v) <= 900 ? Math.round(v) : 0;
};
/* the survey data files of a project: [{file,id,n,at}] */
function svScan(target) {
  return withDoc(target, (doc) => {
    const out = [];
    doc.getMap('files').forEach((t, n) => {
      if (!/\.typ$/i.test(n)) return;
      let h = null;
      try {
        h = SVLIB.readHeader(t.toString());
      } catch {}
      if (h) out.push({ file: n, id: h.id, n: h.n, at: h.at });
    });
    return out;
  });
}
function svOwnerOf(me, sid) {
  for (const w of svAccessibleWs(me)) if (svExists(w, sid)) return w;
  return null;
}
/* writes (or creates) the data file of one survey in a project */
function svWriteInto(target, w, sid, tz, mayCreate) {
  let gen = svDataText(w, sid, tz);
  if (!gen) throw httpErr(404, 'That survey no longer exists');
  const r = room(target),
    doc = r.doc,
    files = doc.getMap('files');
  let name = null;
  files.forEach((t, n) => {
    if (name || !/\.typ$/i.test(n)) return;
    try {
      const h = SVLIB.readHeader(t.toString());
      if (h && h.id === sid) name = n;
    } catch {}
  });
  let created = false,
    changed = false;
  if (!name && mayCreate) {
    const base = SVLIB.dataFileName(gen.sv),
      assets = doc.getMap('assets');
    name = base;
    let i = 2;
    while (files.has(name) || assets.has(name)) name = base.replace(/\.typ$/, '-' + i++ + '.typ');
    name = { fresh: name };
  }
  // The text names the file as it is called in this project (survey-x-2.typ when there was
  // already a survey-x.typ), so the line it suggests for loading it is right and its name in
  // the report is its own.
  const fname = name && (name.fresh || name);
  if (fname && fname !== SVLIB.dataFileName(gen.sv)) gen = svDataText(w, sid, tz, fname) || gen;
  doc.transact(() => {
    if (name && name.fresh) {
      name = name.fresh;
      files.set(name, new Y.Text(gen.text));
      created = true;
      changed = true;
    } else if (name) changed = svYSet(files.get(name), gen.text);
  }, 'svpush');
  if (changed) {
    r.dirty = true;
    target.updated = Date.now();
    save();
  }
  return { file: name, n: gen.n, created, changed, title: gen.sv.title };
}
function svLinkAdd(w, sid, target) {
  w.svLinks = w.svLinks || {};
  const a = (w.svLinks[sid] = w.svLinks[sid] || []);
  if (!a.includes(target.id)) {
    a.push(target.id);
    if (a.length > 40) a.shift();
    save();
  }
}
/* the projects that contain this survey's data file, checked against the projects themselves */
function svLinksOf(w, sid, me) {
  const out = [],
    keep = [];
  for (const id of (w.svLinks && w.svLinks[sid]) || []) {
    const t = db.docs[id];
    if (!t || t.ws) continue;
    if (!(
      t.owner === me.email ||
      (t.team && db.teams[t.team] && (db.teams[t.team].members || []).includes(me.email))
    ))
      continue;
    let h = null;
    try {
      h = svScan(t).find((x) => x.id === sid);
    } catch {}
    if (!h) continue;
    keep.push(id);
    out.push({ id: t.id, code: t.editCode, title: t.title, file: h.file, n: h.n, at: h.at });
  }
  if (w.svLinks && JSON.stringify(keep) !== JSON.stringify(w.svLinks[sid] || [])) {
    if (keep.length) w.svLinks[sid] = keep;
    else delete w.svLinks[sid];
    save();
  }
  return out;
}
function svSyncRoute(req, res, parts, j, me) {
  const m = req.method,
    [t, edit] = findDoc(parts[3], req, me);
  if (!t || t.ws) return send(res, 404, { error: 'Project not found' });
  if (m === 'GET') {
    const items = [];
    for (const h of svScan(t)) {
      const w = svOwnerOf(me, h.id);
      if (!w) {
        items.push({ file: h.file, sid: h.id, had: h.n, at: h.at, found: false });
        continue;
      }
      const def = svDefinition(w, h.id);
      items.push({
        file: h.file,
        sid: h.id,
        had: h.n,
        at: h.at,
        found: true,
        title: def ? def.sv.title : '',
        now: svState(w.id, h.id).n,
        where: w.team ? (db.teams[w.team] || {}).name || 'Team' : 'Your workspace',
      });
    }
    return send(res, 200, { items });
  }
  if (m !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!edit) return send(res, 403, { error: 'You need edit access to the project' });
  if (limited('svsync:' + me.email, 600, 3600e3))
    return send(res, 429, { error: 'Too many reloads. Try again in a little while.' });
  const only = j.sid ? String(j.sid) : '',
    tz = svTzOf(j),
    out = [];
  for (const h of svScan(t)) {
    if (only && h.id !== only) continue;
    const w = svOwnerOf(me, h.id);
    if (!w) {
      out.push({
        file: h.file,
        sid: h.id,
        ok: false,
        why: 'This survey is in a workspace you cannot open',
      });
      continue;
    }
    try {
      const r = svWriteInto(t, w, h.id, tz, false);
      svLinkAdd(w, h.id, t);
      out.push({ file: r.file, sid: h.id, ok: true, n: r.n, changed: r.changed, title: r.title });
    } catch (e) {
      out.push({ file: h.file, sid: h.id, ok: false, why: e.message || 'Failed' });
    }
  }
  return send(res, 200, { results: out });
}
function svEditor(req, res, parts, j, me) {
  const m = req.method,
    [d, edit] = findDoc(parts[3], req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (!edit)
    return send(res, 403, { error: 'Only people who can edit the project can manage its surveys' });
  const base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const info = (sid) => {
    const t = (d.svTokens || {})[sid],
      s = svState(d.id, sid);
    const c = svConsentOf(d, sid);
    return {
      on: !!t,
      path: t ? '/s/' + t : null,
      n: s.n,
      last: s.last,
      consent: c ? { title: c.title, at: c.at, size: c.size } : null,
    };
  };
  const sid = parts[4] ? String(parts[4]) : '';
  if (sid && !SVLIB.isId(sid)) return send(res, 400, { error: 'Unknown survey' });
  if (m === 'GET' && !sid) {
    const out = {};
    for (const id of svIds(d)) out[id] = info(id);
    return send(res, 200, { base, surveys: out });
  }
  if (m === 'GET' && parts[5] === 'file') {
    // GET /api/sv/<project>/<survey>/file/<response>/<question>: a text file someone sent
    let rid = '',
      qid = '';
    try {
      rid = decodeURIComponent(parts[6] || '');
      qid = decodeURIComponent(parts[7] || '');
    } catch {}
    const r = svRead(d.id, sid).find((x) => x.id === rid),
      hit = r && svFileAnswers(r).find(([q]) => q === qid);
    if (!hit) return send(res, 404, { error: 'That file is not there any more' });
    const v = hit[1];
    // always a download, never shown as a page of this site
    res.setHeader(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" + encodeURIComponent(String(v.f || 'file.txt')),
    );
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return streamPlain(
      req,
      res,
      path.join(svFilesDir(d.id, sid), v.k + '.txt'),
      'text/plain; charset=utf-8',
      'private, no-cache',
    );
  }
  if (m === 'GET') {
    return send(res, 200, {
      base,
      info: info(sid),
      links: svLinksOf(d, sid, me),
      responses: svRead(d.id, sid).map((r) => ({ id: r.id, t: r.t, a: r.a })),
    });
  }
  if (m !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (limited('svmk:' + me.email, 300, 3600e3))
    return send(res, 429, { error: 'Too many changes. Try again later.' });
  const a = String(j.action || ''),
    id = String(j.sid || '');
  if (!SVLIB.isId(id)) return send(res, 400, { error: 'Unknown survey' });
  if (a === 'enable' || a === 'regen') {
    if (!svExists(d, id)) return send(res, 404, { error: 'That survey is not in this project' });
    d.svTokens = d.svTokens || {};
    if (!d.svTokens[id] && Object.keys(d.svTokens).length >= SVLIB.LIM.perProject)
      return send(res, 400, {
        error: 'A project can have at most ' + SVLIB.LIM.perProject + ' public survey links.',
      });
    if (d.svTokens[id] && a === 'regen') {
      svIdx.delete(d.svTokens[id]);
      delete d.svTokens[id];
    }
    if (!d.svTokens[id]) {
      d.svTokens[id] = crypto.randomBytes(18).toString('base64url');
      svIdx.set(d.svTokens[id], { id: d.id, sid: id });
    }
    save();
    return send(res, 200, { base, info: info(id) });
  }
  if (a === 'off') {
    if (d.svTokens && d.svTokens[id]) {
      svIdx.delete(d.svTokens[id]);
      delete d.svTokens[id];
      if (!Object.keys(d.svTokens).length) delete d.svTokens;
      save();
    }
    return send(res, 200, { base, info: info(id) });
  }
  if (a === 'push') {
    const [t, te] = findDoc(String(j.project || ''), req, me);
    if (!t || t.ws) return send(res, 404, { error: 'Project not found' });
    if (!te) return send(res, 403, { error: 'You need edit access to that project' });
    if (!svExists(d, id)) return send(res, 404, { error: 'That survey no longer exists' });
    if (!(
      t.owner === me.email ||
      (t.team && db.teams[t.team] && (db.teams[t.team].members || []).includes(me.email))
    ))
      return send(res, 403, {
        error: "You can only add survey data to your own projects and your teams' projects",
      });
    const r = svWriteInto(t, d, id, svTzOf(j), true);
    svLinkAdd(d, id, t);
    return send(res, 200, {
      base,
      info: info(id),
      result: Object.assign({ project: t.title, code: t.editCode }, r),
      links: svLinksOf(d, id, me),
    });
  }
  if (a === 'consentsrc') {
    // the files of a project, so the editor can make the consent form's PDF from them
    const [t, te] = findDoc(String(j.project || ''), req, me);
    if (!t || t.ws) return send(res, 404, { error: 'Project not found' });
    if (!te || !svMine(t, me))
      return send(res, 403, {
        error: "You can only use your own projects and your teams' projects",
      });
    return withDoc(t, (doc) => {
      const files = {};
      doc.getMap('files').forEach((txt, n) => (files[n] = txt.toString()));
      return send(res, 200, {
        title: t.title || 'Untitled',
        main: doc.getMap('meta').get('main') || '',
        files,
        assets: [...doc.getMap('assets').keys()],
      });
    });
  }
  if (a === 'reloadall') {
    const out = [];
    for (const l of svLinksOf(d, id, me)) {
      const t = db.docs[l.id];
      try {
        const r = svWriteInto(t, d, id, svTzOf(j), false);
        out.push({ project: t.title, file: r.file, n: r.n, changed: r.changed, ok: true });
      } catch (e) {
        out.push({ project: t.title, ok: false, why: e.message });
      }
    }
    return send(res, 200, { base, info: info(id), results: out, links: svLinksOf(d, id, me) });
  }
  if (a === 'unlink') {
    // takes the survey out of a project: its data file goes, and the link with it
    const [t, te] = findDoc(String(j.project || ''), req, me);
    if (!t || t.ws) return send(res, 404, { error: 'Project not found' });
    if (!te || !svMine(t, me))
      return send(res, 403, {
        error: "You can only change your own projects and your teams' projects",
      });
    const r = room(t),
      files = r.doc.getMap('files');
    const gone = svScan(t)
      .filter((h) => h.id === id)
      .map((h) => h.file);
    if (gone.length) {
      r.doc.transact(() => gone.forEach((n) => files.delete(n)), 'svunlink');
      r.dirty = true;
      t.updated = Date.now();
    }
    if (d.svLinks && d.svLinks[id]) {
      d.svLinks[id] = d.svLinks[id].filter((x) => x !== t.id);
      if (!d.svLinks[id].length) delete d.svLinks[id];
    }
    save();
    return send(res, 200, {
      base,
      info: info(id),
      result: { project: t.title, files: gone },
      links: svLinksOf(d, id, me),
    });
  }
  if (a === 'delete') {
    const rid = String(j.rid || '');
    const rs = svRead(d.id, id),
      keep = rs.filter((r) => r.id !== rid);
    if (keep.length !== rs.length) svRewrite(d.id, id, keep);
    return send(res, 200, { base, info: info(id) });
  }
  if (a === 'clear') {
    svRewrite(d.id, id, []);
    return send(res, 200, { base, info: info(id) });
  }
  if (a === 'drop') {
    // the survey itself was deleted in the project: its link and answers go too
    if (d.svTokens && d.svTokens[id]) {
      svIdx.delete(d.svTokens[id]);
      delete d.svTokens[id];
      if (!Object.keys(d.svTokens).length) delete d.svTokens;
      save();
    }
    svRewrite(d.id, id, []);
    svConsentDrop(d, id);
    svDefCache.delete(d.id + '/' + id);
    if (d.svLinks && d.svLinks[id]) {
      delete d.svLinks[id];
      save();
    }
    return send(res, 200, { ok: true });
  }
  return send(res, 400, { error: 'Unknown action' });
}

function svConsentDrop(d, sid) {
  fs.rm(svConsentFile(d.id, sid), { force: true }, () => {});
  if (d.svConsent && d.svConsent[sid]) {
    delete d.svConsent[sid];
    if (!Object.keys(d.svConsent).length) delete d.svConsent;
    save();
  }
}
/* /api/svconsent/<workspace>/<survey>[/<project>]: PUT the consent form's PDF (made in the
   browser from <project>), DELETE to take it away */
async function svConsentRoute({ req, res, raw, parts, m, me }) {
  const [d, edit] = findDoc(parts[3], req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (!edit)
    return send(res, 403, { error: 'Only people who can edit the project can manage its surveys' });
  const sid = String(parts[4] || '');
  if (!SVLIB.isId(sid) || !svExists(d, sid))
    return send(res, 404, { error: 'That survey is not in this project' });
  if (m === 'DELETE') {
    svConsentDrop(d, sid);
    return send(res, 200, { ok: true });
  }
  if (m !== 'PUT') return send(res, 405, { error: 'Method not allowed' });
  if (limited('svmk:' + me.email, 300, 3600e3))
    return send(res, 429, { error: 'Too many changes. Try again later.' });
  const [t, te] = findDoc(String(parts[5] || ''), req, me);
  if (!t || t.ws || !te || !svMine(t, me)) return send(res, 404, { error: 'Project not found' });
  if (!raw || raw.length < 8 || raw.subarray(0, 5).toString('latin1') !== '%PDF-')
    return send(res, 400, { error: 'That is not a PDF' });
  const f = svConsentFile(d.id, sid);
  await fs.promises.mkdir(path.dirname(f), { recursive: true, mode: 0o700 });
  await writeAtomic(f, raw);
  d.svConsent = d.svConsent || {};
  d.svConsent[sid] = {
    title: String(t.title || 'Untitled').slice(0, 200),
    at: Date.now(),
    size: raw.length,
  };
  save();
  return send(res, 200, { ok: true, consent: d.svConsent[sid] });
}

module.exports = { svConsentRoute, svEditor, svSyncRoute };
