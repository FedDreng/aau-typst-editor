/*
 * Accounts: passwords, login sessions, who may sign up (email domain and
 * format), administrators, and the alert when someone uploads a lot.
 */

const crypto = require('crypto');

const { ADMINS, ALLOWED_DOMAIN, ALLOWED_EMAILS, PROD } = require('./config.js');
const { httpErr } = require('./util.js');
const { db, save } = require('./store.js');
const { notify } = require('./updates.js');
const { MAILCFG } = require('./email.js');

const allowedEmail = (e) =>
  ALLOWED_EMAILS.has(e) || ((typeof db !== 'undefined' && db.allowed) || []).includes(e);
const emailHash = (e) => crypto.createHash('sha256').update(String(e)).digest('hex').slice(0, 16);
let ahCache = null;
const usersChanged = () => {
  ahCache = null;
};
const userByAh = (h) => {
  if (!ahCache) {
    ahCache = new Map();
    for (const u of Object.values(db.users)) ahCache.set(emailHash(u.email), u);
  }
  return ahCache.get(h);
};
const pendingReg = new Map(),
  pendingReset = new Map(),
  MAIL_CAP = 200;
setInterval(() => {
  const n = Date.now();
  for (const m of [pendingReg, pendingReset]) for (const [k, v] of m) if (n > v.exp) m.delete(k);
}, 60000).unref();
const pubUser = (u) => ({ ah: emailHash(u.email), av: u.avatar || 0 });
// ---- auth
// passwords: scrypt (kv 2 = N 32768; older accounts have the weaker default and are upgraded when
// they next log in).
// At most two run at the same time so a flood of logins cannot freeze the server.
let kdfActive = 0;
const kdfQ = [];
const kdf = (pw, salt, kv) =>
  new Promise((res, rej) => {
    const run = () => {
      kdfActive++;
      crypto.scrypt(
        pw,
        salt,
        32,
        kv === 2 ? { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 } : {},
        (e, k) => {
          kdfActive--;
          const n = kdfQ.shift();
          if (n) n();
          e ? rej(e) : res(k);
        },
      );
    };
    if (kdfActive < 2) run();
    else if (kdfQ.length > 40) rej(httpErr(503, 'The server is busy. Try again in a moment.'));
    else kdfQ.push(run);
  });
async function setPw(u, pw) {
  u.salt = crypto.randomBytes(16).toString('hex');
  u.kv = 2;
  u.hash = (await kdf(pw, u.salt, 2)).toString('hex');
}
async function newCred(pw) {
  const c = {};
  await setPw(c, pw);
  return { salt: c.salt, hash: c.hash, kv: 2 };
}
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
async function checkPw(u, pw) {
  // same work whether or not the account exists
  const k = await kdf(pw, u ? u.salt : DUMMY_SALT, u ? u.kv : 2);
  if (!u) return false;
  const h = Buffer.from(u.hash, 'hex');
  return h.length === k.length && crypto.timingSafeEqual(h, k);
}
const okDomain = (e) => {
  const m = /^[^@\s]+@([^@\s]+)$/.exec(e);
  if (!m) return false;
  if (!ALLOWED_DOMAIN || allowedEmail(e)) return true;
  const d = m[1];
  return d === ALLOWED_DOMAIN || d.endsWith('.' + ALLOWED_DOMAIN);
};
// Admin alert: someone uploading a lot of large files in a short time (tunable:
// UPLOAD_ALERT_FILE_MB, UPLOAD_ALERT_COUNT, UPLOAD_ALERT_TOTAL_MB, UPLOAD_ALERT_MINUTES)
const UPA = {
  big: Math.max(0.1, Number(process.env.UPLOAD_ALERT_FILE_MB) || 2) * 1e6,
  n: Math.max(2, Number(process.env.UPLOAD_ALERT_COUNT) || 5),
  total: Math.max(5, Number(process.env.UPLOAD_ALERT_TOTAL_MB) || 40) * 1e6,
  win: Math.max(1, Number(process.env.UPLOAD_ALERT_MINUTES) || 10) * 6e4,
};
const upLog = new Map(),
  upAlerted = new Map();
function trackUpload(me, size, project) {
  const now = Date.now(),
    a = (upLog.get(me.email) || []).filter((x) => now - x.t < UPA.win);
  a.push({ t: now, size });
  upLog.set(me.email, a);
  if (upLog.size > 5000) {
    for (const [k, v] of upLog) if (!v.length || now - v[v.length - 1].t > UPA.win) upLog.delete(k);
  }
  const big = a.filter((x) => x.size >= UPA.big).length,
    total = a.reduce((t, x) => t + x.size, 0);
  if (big < UPA.n && total < UPA.total) return;
  if (now - (upAlerted.get(me.email) || 0) < 36e5) return; // one alert per person per hour
  upAlerted.set(me.email, now);
  const mb = (x) => (x / 1e6).toFixed(1),
    mins = Math.max(1, Math.round((now - a[0].t) / 6e4));
  const text =
    me.email +
    ' uploaded ' +
    a.length +
    ' files (' +
    mb(total) +
    ' MB, ' +
    big +
    ' of them over ' +
    mb(UPA.big) +
    ' MB) in ' +
    mins +
    ' minute' +
    (mins === 1 ? '' : 's') +
    '. Latest project: ' +
    project +
    '.';
  let n = 0;
  for (const e of ADMINS) {
    const u = db.users[e];
    if (u && isAdmin(u) && e !== me.email) {
      notify(e, {
        kind: 'alert',
        from: me.email,
        title: 'Suspicious uploads from ' + me.name,
        text,
      });
      n++;
    }
  }
  console.warn('[alert] ' + text);
  if (n) save();
}
// New accounts at student.aau.dk need the public-facing student mail: letters followed by a
// two-digit year (name26@student.aau.dk, abcd25@student.aau.dk).
// Administrators listed in ADMIN_EMAILS are always allowed, and EMAIL_FORMAT=off switches the check
// off.
const okFormat = (e) =>
  process.env.EMAIL_FORMAT === 'off' ||
  ALLOWED_DOMAIN !== 'student.aau.dk' ||
  ADMINS.includes(e) ||
  allowedEmail(e) ||
  /^[a-z]{2,12}\d{2}@student\.aau\.dk$/.test(e);
// Without email verification anybody could register the admin's address first, so on a public
// server the admin tools stay off until verification (SMTP) is set up
const ADMIN_BLOCKED = () =>
  !MAILCFG &&
  process.env.ADMIN_WITHOUT_VERIFY !== '1' &&
  (PROD || /^https:/i.test(String(process.env.PUBLIC_URL || '')));
const isAdmin = (u) => !!u && ADMINS.includes(String(u.email).toLowerCase()) && !ADMIN_BLOCKED();
// sessions: only a hash of the token is stored, tokens expire after 30 days without use
const SESS_TTL = 30 * 864e5,
  sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const userOf = (tok) => {
  if (!tok || typeof tok !== 'string' || tok.length > 200) return null;
  const k = sha(tok),
    s = db.sessions[k];
  if (!s) return null;
  const now = Date.now();
  if (now - s.l > SESS_TTL) {
    delete db.sessions[k];
    save();
    return null;
  }
  const u = db.users[s.e];
  if (!u) return null;
  if (now - s.l > 36e5) {
    s.l = now;
    save();
  }
  return u;
};
const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');
function session(email) {
  const t = crypto.randomBytes(32).toString('hex'),
    mine = Object.entries(db.sessions)
      .filter(([, v]) => v.e === email)
      .sort((a, b) => a[1].l - b[1].l);
  while (mine.length >= 12) {
    delete db.sessions[mine.shift()[0]];
  }
  db.sessions[sha(t)] = { e: email, c: Date.now(), l: Date.now() };
  save();
  return t;
}
// Signs someone out everywhere, except the login session `keep` (its sha) if given.
const killSessions = (email, keep) => {
  for (const [k, v] of Object.entries(db.sessions))
    if (v.e === email && k !== keep) delete db.sessions[k];
};
setInterval(() => {
  const now = Date.now();
  let n = 0;
  for (const [k, v] of Object.entries(db.sessions))
    if (now - v.l > SESS_TTL) {
      delete db.sessions[k];
      n++;
    }
  if (n) save();
}, 36e5).unref();

module.exports = {
  ADMIN_BLOCKED,
  bearer,
  checkPw,
  emailHash,
  isAdmin,
  killSessions,
  MAIL_CAP,
  newCred,
  okDomain,
  okFormat,
  pendingReg,
  pendingReset,
  pubUser,
  session,
  setPw,
  sha,
  trackUpload,
  userByAh,
  userOf,
  usersChanged,
};
