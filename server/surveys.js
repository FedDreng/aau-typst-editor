/*
 * Surveys: the questions live inside the project (so the team edits them
 * together); the answers are kept by the server in DATA_DIR/surveys. Also the
 * public survey page (/s/<token>) that anybody can answer.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const SVLIB = require('../src/svlib.js');

const { SURVEYS_DIR } = require('./config.js');
const { clientIp, httpErr, limited, logErr, send } = require('./util.js');
const { db } = require('./store.js');
const { svDefCache, withDoc } = require('./rooms.js');
const { probeBlocked, probeMiss } = require('./projects.js');
const { bearer, userOf } = require('./accounts.js');
const { streamPlain } = require('./static.js');

// ---- surveys: the questions live inside the project (so the team edits them together); the
// answers of respondents are kept here, one file per survey.
// A survey has a secret public address (/s/<token>) that anybody can open without an account. The
// token only allows answering; reading the answers needs the project's edit code.
let SVKEY = null;
try {
  const kf = path.join(SURVEYS_DIR, '.key');
  try {
    SVKEY = fs.readFileSync(kf);
  } catch {
    SVKEY = crypto.randomBytes(32);
    fs.writeFileSync(kf, SVKEY, { mode: 0o600 });
  }
} catch (e) {
  SVKEY = crypto.randomBytes(32);
}
const svIdx = new Map(),
  svCounts = new Map();
let svIdxAt = 0;
const SV_MAX_BYTES = 50e6;
// Text files sent with answers (the "Text file" question) are kept apart from the answers, one
// file each, in <survey>.files/. All the files of one survey together can be at most this big.
const SV_FILES_MAX = 300e6;
const svFilesDir = (pid, sid) => path.join(SURVEYS_DIR, pid, sid + '.files');
const svFileKey = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(k);
/* the file answers of one response: [[qid, {f, n, k}]] */
const svFileAnswers = (r) =>
  Object.entries((r && r.a) || {}).filter(([, v]) => v && typeof v === 'object' && svFileKey(v.k));
const svReindex = () => {
  svIdx.clear();
  for (const d of Object.values(db.docs))
    for (const [sid, t] of Object.entries(d.svTokens || {})) svIdx.set(t, { id: d.id, sid });
  svIdxAt = Date.now();
};
function svForget(d) {
  for (const t of Object.values(d.svTokens || {})) svIdx.delete(t);
  for (const k of [...svCounts.keys()]) if (k.startsWith(d.id + '/')) svCounts.delete(k);
  for (const k of [...svDefCache.keys()]) if (k.startsWith(d.id + '/')) svDefCache.delete(k);
  fs.rm(path.join(SURVEYS_DIR, d.id), { recursive: true, force: true }, () => {});
}
const svFile = (pid, sid) => path.join(SURVEYS_DIR, pid, sid + '.jsonl');
// a survey's consent form: a PDF made from one of the owner's projects (see survey-data.js)
const svConsentFile = (pid, sid) => path.join(SURVEYS_DIR, pid, sid + '.consent.pdf');
const svConsentOf = (d, sid) => (d.svConsent && d.svConsent[sid]) || null;
function svRead(pid, sid) {
  let txt = '';
  try {
    txt = fs.readFileSync(svFile(pid, sid), 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const ln of txt.split('\n')) {
    if (!ln) continue;
    try {
      const r = JSON.parse(ln);
      if (r && typeof r === 'object' && typeof r.id === 'string' && r.a && typeof r.a === 'object')
        out.push(r);
    } catch {}
  }
  return out;
}
function svState(pid, sid) {
  const k = pid + '/' + sid;
  let s = svCounts.get(k);
  if (!s) {
    const rs = svRead(pid, sid);
    let bytes = 0;
    try {
      bytes = fs.statSync(svFile(pid, sid)).size;
    } catch {}
    let fbytes = 0;
    for (const r of rs) for (const [, v] of svFileAnswers(r)) fbytes += +v.n || 0;
    s = {
      n: rs.length,
      bytes,
      fbytes,
      users: new Set(rs.map((r) => r.u).filter(Boolean)),
      last: rs.length ? rs[rs.length - 1].t : 0,
    };
    svCounts.set(k, s);
    if (svCounts.size > 2000) svCounts.delete(svCounts.keys().next().value);
  }
  return s;
}
function svAppend(pid, sid, rec) {
  const s = svState(pid, sid),
    f = svFile(pid, sid),
    line = JSON.stringify(rec) + '\n';
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.appendFileSync(f, line, { mode: 0o600 });
  s.n++;
  s.last = rec.t;
  s.bytes += Buffer.byteLength(line);
  for (const [, v] of svFileAnswers(rec)) s.fbytes += +v.n || 0;
  if (rec.u) s.users.add(rec.u);
}
function svRewrite(pid, sid, rs) {
  const f = svFile(pid, sid);
  if (!rs.length) {
    try {
      fs.rmSync(f, { force: true });
    } catch {}
  } else {
    const tmp = f + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, rs.map((r) => JSON.stringify(r)).join('\n') + '\n', { mode: 0o600 });
    fs.renameSync(tmp, f);
  }
  // the files of answers that are gone are deleted too
  const keep = new Set();
  for (const r of rs) for (const [, v] of svFileAnswers(r)) keep.add(v.k + '.txt');
  const dir = svFilesDir(pid, sid);
  if (!keep.size) fs.rmSync(dir, { recursive: true, force: true });
  else
    try {
      for (const n of fs.readdirSync(dir)) if (!keep.has(n)) fs.rmSync(path.join(dir, n));
    } catch {}
  svCounts.delete(pid + '/' + sid);
}
const svExists = (d, sid) =>
  withDoc(d, (doc) => {
    const m = doc.getMap('wsSv').get(sid);
    return !!(m && typeof m.toJSON === 'function');
  });
const svIds = (d) => withDoc(d, (doc) => [...doc.getMap('wsSv').keys()].filter(SVLIB.isId));
/* the survey as it is in the project right now: settings and clean questions (kept for a few
   seconds so a busy survey does not read the project file for every visitor) */
function svDefinition(d, sid) {
  const key = d.id + '/' + sid,
    hit = svDefCache.get(key);
  if (hit && Date.now() - hit.at < 15000) return hit.v;
  let v = null;
  try {
    v = withDoc(d, (doc) => {
      const m = doc.getMap('wsSv').get(sid);
      if (!m || typeof m.toJSON !== 'function') return null;
      const recs = [];
      doc.getMap('wsQs').forEach((q, id) => {
        try {
          const o = q.toJSON();
          o.id = String(id);
          if (o.sv === sid) recs.push(o);
        } catch {}
      });
      return { sv: SVLIB.cleanSv(m.toJSON(), sid), qs: SVLIB.questionsOf(sid, recs) };
    });
  } catch (e) {
    logErr('reading survey', e);
  }
  svDefCache.set(key, { at: Date.now(), v });
  if (svDefCache.size > 500) svDefCache.delete(svDefCache.keys().next().value);
  return v;
}
function svFind(req, token) {
  if (probeBlocked(req)) throw httpErr(429, 'Too many requests. Try again in a few minutes.');
  let e = svIdx.get(token),
    d = e && db.docs[e.id];
  if (!d || (d.svTokens || {})[e.sid] !== token) {
    if (Date.now() - svIdxAt > 30000) {
      svReindex();
      e = svIdx.get(token);
      d = e && db.docs[e.id];
    }
  }
  if (!d || !e || (d.svTokens || {})[e.sid] !== token) {
    probeMiss(req);
    return null;
  }
  return { d, sid: e.sid };
}
const svWho = (sid, email) =>
  crypto
    .createHmac('sha256', SVKEY)
    .update(sid + ':' + email)
    .digest('base64url')
    .slice(0, 22);
const svPubQ = (q) => {
  const o = { id: q.id, type: q.type, title: q.title, desc: q.desc, req: q.req };
  for (const k of [
    'opts',
    'other',
    'shuffle',
    'maxsel',
    'lo',
    'hi',
    'lmin',
    'lmax',
    'nmin',
    'nmax',
    'int',
  ])
    if (q[k] !== undefined && q[k] !== null) o[k] = q[k];
  return o;
};
function svPublic(req, res, token, j) {
  try {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token))
      return send(res, 404, { error: 'This survey does not exist, or its link was switched off.' });
    const ip = clientIp(req);
    const ent = svFind(req, token);
    if (!ent)
      return send(res, 404, { error: 'This survey does not exist, or its link was switched off.' });
    const def = svDefinition(ent.d, ent.sid);
    if (!def)
      return send(res, 404, { error: 'This survey does not exist, or its link was switched off.' });
    const st = svState(ent.d.id, ent.sid);
    let os = SVLIB.openState(def.sv, st.n);
    if (os.open && st.bytes >= SV_MAX_BYTES)
      os = { open: false, why: 'This survey cannot take more answers.' };
    const me = def.sv.login ? userOf(bearer(req)) : null;
    const who = me ? svWho(ent.sid, me.email) : null;
    if (req.method === 'GET') {
      if (limited('svget:' + ip, 3000, 3600e3))
        return send(res, 429, { error: 'Too many requests. Try again in a little while.' });
      const sv = def.sv;
      return send(res, 200, {
        title: sv.title,
        desc: sv.desc,
        thanks: sv.thanks,
        mins: sv.mins,
        consent: !!svConsentOf(ent.d, ent.sid),
        hue: sv.hue,
        again: sv.again && !sv.once,
        once: sv.once,
        login: sv.login,
        signedIn: !!me,
        done: !!(who && st.users.has(who)),
        open: os.open,
        why: os.why || '',
        questions: def.qs.map(svPubQ),
      });
    }
    // an answer
    if (limited('svpost:' + ip, 300, 3600e3) || limited('svtok:' + token, 3000, 3600e3))
      return send(res, 429, {
        error: 'Too many answers were sent just now. Try again in a little while.',
      });
    // hidden field that only a bot fills in: act as if it worked
    if (j.w) return send(res, 200, { ok: true });
    if (!os.open) return send(res, 403, { error: os.why, closed: true });
    if (def.sv.login) {
      if (!me)
        return send(res, 401, {
          error: 'Sign in with your AAU account to answer this survey.',
          login: true,
        });
      if (st.users.has(who))
        return send(res, 409, { error: 'You have already answered this survey.', done: true });
    }
    if (svConsentOf(ent.d, ent.sid) && j.consent !== true)
      return send(res, 400, {
        error: 'Please tick that you have read the consent form and agree.',
        consent: true,
      });
    const chk = SVLIB.checkAnswers(def.qs, j.a);
    if (!chk.ok) return send(res, 400, { error: chk.error, qid: chk.qid });
    if (!Object.keys(chk.a).length)
      return send(res, 400, { error: 'Please answer at least one question.' });
    const rec = { id: 'r' + crypto.randomBytes(6).toString('base64url'), t: Date.now(), a: chk.a };
    if (who) rec.u = who;
    // text files: the text goes into a file of its own, the answer keeps its name, size and key
    const sent = Object.values(chk.a).filter((v) => v && typeof v.text === 'string');
    if (sent.length) {
      const total = sent.reduce((x, v) => x + v.n, 0);
      if (st.fbytes + total > SV_FILES_MAX)
        return send(res, 403, { error: 'This survey cannot take more files.' });
      const dir = svFilesDir(ent.d.id, ent.sid);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      sent.forEach((v, i) => {
        v.k = rec.id + '-' + i;
        fs.writeFileSync(path.join(dir, v.k + '.txt'), v.text, { mode: 0o600 });
        delete v.text;
      });
    }
    svAppend(ent.d.id, ent.sid, rec);
    return send(res, 200, { ok: true });
  } catch (e) {
    if (e && e.http) return send(res, e.http, { error: e.message });
    logErr('survey', e);
    return send(res, 500, { error: 'Something went wrong. Try again in a moment.' });
  }
}
/* GET /api/s/<token>/consent: the consent form, for anyone with the survey's link */
function svConsentPublic(req, res, token) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token) || limited('svget:' + clientIp(req), 3000, 3600e3))
    return send(res, 404, { error: 'No consent form here.' });
  let ent;
  try {
    ent = svFind(req, token);
  } catch (e) {
    return send(res, (e && e.http) || 500, { error: (e && e.message) || 'Something went wrong' });
  }
  if (!ent || !svConsentOf(ent.d, ent.sid))
    return send(res, 404, { error: 'No consent form here.' });
  // shown by the browser's own PDF viewer; sandboxed, so it can never act as part of this site
  res.setHeader('Content-Disposition', 'inline; filename="consent-form.pdf"');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  streamPlain(req, res, svConsentFile(ent.d.id, ent.sid), 'application/pdf', 'private, no-cache');
}
const SV_PAGE = Buffer.from(
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow">' +
    '<meta name="color-scheme" content="light dark"><title>Survey</title>' +
    '<link rel="stylesheet" href="/survey.css"></head><body>' +
    '<main id="app" aria-live="polite"><p class="load">Loading…</p></main>' +
    '<script src="/survey.js"></script></body></html>',
);
const SV_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' " +
  "data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors " +
  "'none'; frame-src https://itch.io"; // itch.io embeds in the author's text
function serveSurveyPage(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': SV_PAGE.length,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': SV_CSP,
    'Referrer-Policy': 'no-referrer',
  });
  res.end(req.method === 'HEAD' ? undefined : SV_PAGE);
}

module.exports = {
  serveSurveyPage,
  SV_CSP,
  svConsentFile,
  svConsentOf,
  svConsentPublic,
  svDefinition,
  svFileAnswers,
  svFileKey,
  svFilesDir,
  svExists,
  svForget,
  svIds,
  svIdx,
  svPublic,
  svRead,
  svRewrite,
  svState,
};
