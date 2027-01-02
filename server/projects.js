/*
 * Projects: finding a project by its code, safe file names inside a
 * project, templates, and creating a new project.
 */

const fs = require('fs');
const path = require('path');
const Y = require('../vendor/libs.js').yjs;

const { APP_DIR, UPLOADS_DIR } = require('./config.js');
const { bump, cleanText, clientIp, code, count, httpErr } = require('./util.js');
const { db, docFile, save } = require('./store.js');

// ---- file names inside projects: never let a name reach the disk unless it is plainly inside the
// project folder
function safeRel(n) {
  if (typeof n !== 'string' || !n || n.length > 200) return null;
  if (
    /[\u0000-\u001f\u007f\\:*?"<>|]/.test(n) ||
    n.startsWith('/') ||
    n.endsWith('/') ||
    n.includes('//')
  )
    return null;
  const seg = n.split('/');
  if (seg.length > 8) return null;
  for (const x of seg) {
    if (!x || x.length > 100 || /^\.+$/.test(x) || x !== x.trim() || x.toLowerCase() === '.git')
      return null;
  }
  return n;
}
function safeJoin(base, rel) {
  const r = safeRel(rel);
  if (!r) return null;
  const b = path.resolve(base),
    f = path.resolve(b, r);
  return f.startsWith(b + path.sep) ? f : null;
}
// The files of a project together, and those of a version that is put back: that one is read into
// memory, so it can hold less.
const PROJECT_QUOTA = 500e6,
  RESTORE_MAX = 250e6;
function dirSize(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) n += dirSize(f);
    else if (e.isFile()) n += fs.statSync(f).size;
  }
  return n;
}
const SAMPLE = `#set page(paper: "a4", margin: 2.5cm, numbering: "1")
#set text(font: "New Computer Modern", size: 11pt)
#set heading(numbering: "1.")

= Introduction
Welcome to your project. Write *bold*, _italic_ and math like $a^2 + b^2 = c^2$.
Split big reports into several files and pull them in with
#raw("#include \\"chapter.typ\\"", lang: "typ"). Upload images and use #raw("#image(\\"fig.png\\")", lang: "typ").
`;
const probeBlocked = (req) => req && count('probe:' + clientIp(req)) >= 120;
const probeMiss = (req) => {
  if (req) bump('probe:' + clientIp(req), 600000);
};
// project codes -> project, so a lookup does not have to scan every project
const codeIdx = new Map();
let idxBuilt = false;
const idxAdd = (d) => {
  codeIdx.set(d.editCode, [d, 'edit']);
  if (d.supCode) codeIdx.set(d.supCode, [d, 'comment']);
  codeIdx.set(d.viewCode, [d, 'view']);
  for (const c of d.oldCodes || []) codeIdx.set(c, [d, 'old']);
};
// whether the project is this person's own, or their team's
const belongsTo = (d, email) => {
  const t = d.team && db.teams[d.team];
  return d.owner === email || !!(t && (t.members || []).includes(email));
};
/* New codes for a project: the edit code, or all three. The old ones stop working for everyone but
   the owner and the team's members. For them they still open the project, because old codes are
   kept in many places: cards on a canvas, tasks, recent projects, notifications. */
const OLD_CODES = 90; // how many are remembered (older ones stop working for everyone)
function renewCodes(d, all) {
  const fresh = () => {
    let c;
    do c = code(8);
    while (codeIdx.has(c));
    return c;
  };
  const old = d.oldCodes || [];
  for (const k of all ? ['editCode', 'supCode', 'viewCode'] : ['editCode']) {
    if (d[k]) old.push(d[k]);
    d[k] = fresh();
  }
  for (const c of old.splice(0, Math.max(0, old.length - OLD_CODES))) codeIdx.delete(c);
  d.oldCodes = old;
  d.codesAt = Date.now();
  idxAdd(d);
}
// whether `c` is a code of this project that was replaced
const isOldCode = (d, c) => (d.oldCodes || []).includes(String(c).toUpperCase());
const findDoc = (c, req, me) => {
  if (probeBlocked(req)) throw httpErr(429, 'Too many wrong codes. Try again in a few minutes.');
  if (!idxBuilt) {
    for (const d of Object.values(db.docs)) idxAdd(d);
    idxBuilt = true;
  }
  const hit = typeof c === 'string' && c.length <= 16 ? codeIdx.get(c.toUpperCase()) : null;
  if (hit && db.docs[hit[0].id] === hit[0]) {
    const d = hit[0];
    // the hidden workspace of a home page or a team opens only for its owner / the team members,
    // whatever code is used
    if (d.ws) {
      if (
        me &&
        (d.team
          ? !!(db.teams[d.team] && (db.teams[d.team].members || []).includes(me.email))
          : d.owner === me.email)
      )
        return [d, true, 'edit'];
      probeMiss(req);
      return [];
    }
    // the owner (and the members of the project's team) can always edit, even when they open the
    // project through its view-only or comment code, or one that was replaced
    if (me && hit[1] !== 'edit' && belongsTo(d, me.email)) return [d, true, 'edit'];
    // (not counted as a wrong guess: a tab left open keeps trying it, and too many wrong codes
    // block everybody on the same network)
    if (hit[1] === 'old') return [];
    return [d, hit[1] === 'edit', hit[1]];
  }
  probeMiss(req);
  return [];
};
const meta = (d, edit, role) => {
  role = edit ? 'edit' : role || 'view';
  return {
    id: d.id,
    title: d.title,
    canEdit: edit,
    canComment: role !== 'view',
    role,
    code: role === 'edit' ? d.editCode : role === 'comment' ? d.supCode : d.viewCode,
    viewCode: d.viewCode,
    supCode: edit ? d.supCode : undefined,
    old: edit ? d.oldCodes : undefined, // (cards and tasks may still name the project by these)
    supPages: edit || role === 'comment' ? d.supPages || '' : undefined,
    team: d.team,
    ws: d.ws ? 1 : undefined,
  };
};
const TPL = path.join(APP_DIR, 'templates'),
  TEXT_RE = /\.(typ|bib|yml|yaml|csv|json|txt|md|final)$/i,
  ASSET_RE = /\.(png|jpe?g|gif|svg|webp|pdf)$/i;
let tplCache = null,
  tplAt = 0;
function listTemplates() {
  if (tplCache && Date.now() - tplAt < 60000) return tplCache;
  try {
    tplCache = fs
      .readdirSync(TPL)
      .map((id) => {
        try {
          return Object.assign(
            JSON.parse(fs.readFileSync(path.join(TPL, id, 'template.json'), 'utf8')),
            { id },
          );
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    tplCache = [];
  }
  tplAt = Date.now();
  return tplCache;
}
function walk(dir, base = '') {
  let o = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const r = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) o = o.concat(walk(path.join(dir, e.name), r));
    else o.push(r);
  }
  return o;
}
function newDoc(title, team, owner, tplId, src) {
  const y = new Y.Doc(),
    assets = [];
  if (src) {
    for (const [n, t] of src.texts) y.getMap('files').set(n, new Y.Text(t));
    assets.push(...src.assets);
    if (src.main && src.main !== 'main.typ') y.getMap('meta').set('main', src.main);
  } else if (tplId) {
    const root = path.join(TPL, path.basename(tplId), 'files');
    for (const n of walk(root)) {
      if (!safeRel(n)) continue;
      const buf = fs.readFileSync(path.join(root, n));
      if (TEXT_RE.test(n)) y.getMap('files').set(n, new Y.Text(buf.toString('utf8')));
      else assets.push([n, buf]);
    }
  } else y.getMap('files').set('main.typ', new Y.Text(SAMPLE));
  const d = {
    id: code(10),
    title: cleanText(title || 'Untitled', 80) || 'Untitled',
    team,
    owner,
    editCode: code(8),
    viewCode: code(8),
    supCode: code(8),
    comments: [],
    updated: Date.now(),
  };
  if (assets.length) {
    fs.mkdirSync(path.join(UPLOADS_DIR, d.id), { recursive: true, mode: 0o700 });
    for (const [n, buf] of assets) {
      const f = safeJoin(path.join(UPLOADS_DIR, d.id), n);
      if (!f) continue;
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, buf, { mode: 0o600 });
      y.getMap('assets').set(n, { size: buf.length, v: Date.now() });
    }
  }
  fs.writeFileSync(docFile(d.id), Buffer.from(Y.encodeStateAsUpdate(y)), { mode: 0o600 });
  db.docs[d.id] = d;
  idxAdd(d);
  save();
  return d;
}

module.exports = {
  ASSET_RE,
  belongsTo,
  dirSize,
  findDoc,
  idxAdd,
  isOldCode,
  listTemplates,
  meta,
  newDoc,
  probeBlocked,
  probeMiss,
  PROJECT_QUOTA,
  renewCodes,
  RESTORE_MAX,
  SAMPLE,
  safeJoin,
  safeRel,
  TEXT_RE,
  walk,
};
