/*
 * /api/register, reset, verify, login, me, words, password, avatar, notes,
 * inbox and activity: your own account.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { ALLOWED_DOMAIN, AVATARS_DIR } = require('../config.js');
const {
  buckets,
  bump,
  cleanPw,
  cleanText,
  clientIp,
  count,
  limited,
  sameCode,
  send,
} = require('../util.js');
const { db, save, writeAtomic } = require('../store.js');
const { IMG_LONG, IMG_SHORT, imgKind, sendImage } = require('../static.js');
const { actCache, activityFor } = require('../updates.js');
const { letBackIn } = require('./teams.js');
const { MAILCFG, sendCode } = require('../email.js');
const {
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
  userByAh,
  usersChanged,
} = require('../accounts.js');

async function registerRoute({ res, j }) {
  const email = String(j.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 120),
    name = String(j.name || '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 40),
    pw = cleanPw(j.password);
  if (!okDomain(email))
    return send(res, 400, {
      error: ALLOWED_DOMAIN ? `Use your @${ALLOWED_DOMAIN} school email` : 'Invalid email',
    });
  if (!okFormat(email))
    return send(res, 400, {
      error:
        'Use your public-facing student mail, in the format name + year, for example name26@student.aau.dk',
    });
  if (!name) return send(res, 400, { error: 'Name required' });
  if (pw.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters' });
  if (db.users[email]) return send(res, 400, { error: 'Account already exists' });
  if (Object.keys(db.users).length >= 5000) return send(res, 400, { error: 'This server is full' });
  const cred = await newCred(pw);
  if (!MAILCFG) {
    if (db.users[email]) return send(res, 400, { error: 'Account already exists' });
    db.users[email] = { email, name, ...cred };
    usersChanged();
    return send(res, 200, { token: session(email), email, name });
  }
  if (pendingReg.size >= 2000)
    return send(res, 429, {
      error: 'Many sign-ups are waiting right now. Try again in a few minutes.',
    });
  const prev = pendingReg.get(email);
  if (prev && Date.now() - prev.sent < 60000)
    return send(res, 429, {
      error: 'A code was just sent. Wait a minute before asking for a new one.',
    });
  // one ceiling for all codes the server sends: protects the email account's daily quota (and its
  // reputation) from being used up
  if (limited('mail:all', MAIL_CAP, 36e5))
    return send(res, 429, {
      error: 'A lot of codes were sent in the last hour. Please try again a little later.',
    });
  const c = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  try {
    await sendCode(email, name, c);
  } catch (e) {
    console.error('Mail error:', e.message);
    return send(res, 500, {
      error: 'Could not send the email. Tell the server owner to check the email settings.',
    });
  }
  pendingReg.set(email, {
    name,
    ...cred,
    code: c,
    sent: Date.now(),
    exp: Date.now() + 600000,
    tries: 0,
  });
  return send(res, 200, { verify: true, email });
}
async function resetRoute({ res, p, key, j }) {
  const email = String(j.email || '')
    .trim()
    .toLowerCase();
  if (!MAILCFG)
    return send(res, 400, {
      error:
        'Password reset by email is not set up on this server. Ask the server admin to reset your password.',
    });
  if (key === 'confirm') {
    const p = pendingReset.get(email);
    if (!p || Date.now() > p.exp) {
      pendingReset.delete(email);
      return send(res, 400, { error: 'The code has expired. Ask for a new one.' });
    }
    if (++p.tries > 5) {
      pendingReset.delete(email);
      return send(res, 429, { error: 'Too many wrong codes. Ask for a new one.' });
    }
    if (!sameCode(String(j.code || '').replace(/\s/g, ''), p.code))
      return send(res, 400, { error: 'That code is not right (' + (6 - p.tries) + ' tries left)' });
    const pw = cleanPw(j.password);
    if (pw.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters' });
    const u = db.users[email];
    if (!u) return send(res, 400, { error: 'Account not found' });
    pendingReset.delete(email);
    await setPw(u, pw);
    killSessions(email);
    save();
    return send(res, 200, { token: session(email), email, name: u.name });
  }
  // always answer the same way so the form does not reveal which emails have accounts
  const u = db.users[email],
    prev = pendingReset.get(email);
  if (
    u &&
    !(prev && Date.now() - prev.sent < 60000) &&
    pendingReset.size < 2000 &&
    !limited('mail:all', MAIL_CAP, 36e5)
  ) {
    const c = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    try {
      await sendCode(email, u.name, c);
      pendingReset.set(email, { code: c, sent: Date.now(), exp: Date.now() + 600000, tries: 0 });
    } catch (e) {
      console.error('Mail error:', e.message);
    }
  }
  return send(res, 200, { sent: true });
}
async function verifyRoute({ res, j }) {
  const email = String(j.email || '')
      .trim()
      .toLowerCase(),
    p = pendingReg.get(email);
  if (!p || Date.now() > p.exp) {
    pendingReg.delete(email);
    return send(res, 400, { error: 'The code has expired. Go back and create the account again.' });
  }
  if (++p.tries > 5) {
    pendingReg.delete(email);
    return send(res, 429, {
      error: 'Too many wrong codes. Create the account again to get a new one.',
    });
  }
  if (!sameCode(String(j.code || '').replace(/\s/g, ''), p.code))
    return send(res, 400, { error: 'That code is not right (' + (6 - p.tries) + ' tries left)' });
  pendingReg.delete(email);
  if (db.users[email]) return send(res, 400, { error: 'Account already exists' });
  db.users[email] = { email, name: p.name, salt: p.salt, hash: p.hash, kv: p.kv };
  usersChanged();
  return send(res, 200, { token: session(email), email, name: p.name });
}
async function loginRoute({ req, res, j }) {
  const ip = clientIp(req),
    email = String(j.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 120),
    fk = 'lf:' + email + '|' + ip;
  if (
    limited('lip:' + ip, 600, 600000) ||
    count('lipf:' + ip) >= 120 ||
    count(fk) >= 8 ||
    count('lfe:' + email) >= 80
  )
    return send(res, 429, { error: 'Too many attempts. Wait a few minutes and try again.' });
  const u = db.users[email];
  let good = false;
  try {
    good = await checkPw(u, cleanPw(j.password));
  } catch (e) {
    return send(res, e.http || 500, { error: e.http ? e.message : 'Server error' });
  }
  if (!good) {
    bump(fk, 900000);
    bump('lfe:' + email, 3600000);
    bump('lipf:' + ip, 600000);
    return send(res, 401, { error: 'Wrong email or password' });
  }
  if (u.kv !== 2) {
    try {
      await setPw(u, cleanPw(j.password));
      save();
    } catch {}
  }
  buckets.delete(fk);
  return send(res, 200, { token: session(email), email, name: u.name });
}
async function meRoute({ res, m, j, me }) {
  if (m === 'PUT' && j.name) {
    me.name = cleanText(j.name, 40) || me.name;
    save();
  }
  if (m === 'PUT' && typeof j.noPoke === 'boolean') {
    if (j.noPoke) me.noPoke = 1;
    else delete me.noPoke;
    save();
  }
  return send(res, 200, {
    noPoke: !!me.noPoke,
    email: me.email,
    name: me.name,
    admin: isAdmin(me),
    unread: (me.notes || []).filter((n) => !n.read).length,
    hasGithub: !!(me.gh && typeof me.gh === 'object'),
    ...pubUser(me),
  });
}
// The words somebody added to the spell checker's dictionary: GET, or POST { add, del } with what
// changed (not the whole list, so that two computers do not undo each other). → { words }
const WORDS_MAX = 2000;
async function wordsRoute({ res, m, j, me }) {
  if (m === 'POST') {
    if (limited('words:' + me.email, 600, 3600e3))
      return send(res, 429, { error: 'Too many changes. Try again later.' });
    const wordsIn = (l) =>
        (Array.isArray(l) ? l : [])
          .slice(0, WORDS_MAX)
          .filter((w) => typeof w === 'string' && /^[^\s\p{C}]{1,60}$/u.test(w)),
      words = new Set(me.words || []);
    for (const w of wordsIn(j.del)) words.delete(w);
    for (const w of wordsIn(j.add)) words.add(w);
    if (words.size) me.words = [...words].slice(-WORDS_MAX);
    else delete me.words;
    save();
  } else if (m !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  return send(res, 200, { words: me.words || [] });
}
// Changing your password while logged in: PUT /api/password { current, password }.
// The other devices you are logged in on are signed out; this one stays logged in.
async function passwordRoute({ req, res, j, me }) {
  const fails = 'pwf:' + me.email;
  if (count(fails) >= 8)
    return send(res, 429, { error: 'Too many wrong passwords. Wait 15 minutes and try again.' });
  const pw = cleanPw(j.password);
  if (pw.length < 8)
    return send(res, 400, { error: 'The new password must be at least 8 characters' });
  let good = false;
  try {
    good = await checkPw(me, cleanPw(j.current));
  } catch (e) {
    return send(res, e.http || 500, { error: e.http ? e.message : 'Server error' });
  }
  // 400, not 401: the page signs you out when it gets a 401
  if (!good) {
    bump(fails, 900000);
    return send(res, 400, { error: 'Your current password is not right' });
  }
  buckets.delete(fails);
  await setPw(me, pw);
  pendingReset.delete(me.email); // a reset code asked for earlier no longer works
  killSessions(me.email, sha(bearer(req)));
  save();
  return send(res, 200, { ok: true });
}
async function avatarRoute({ req, res, raw, key, m, me }) {
  if (m === 'GET') {
    const u = /^[0-9a-f]{16}$/.test(String(key)) ? userByAh(String(key)) : null;
    if (!u || !u.avatar) return send(res, 404, { error: 'No picture' });
    return sendImage(
      req,
      res,
      path.join(AVATARS_DIR, emailHash(u.email)),
      req.url.includes('v=') ? IMG_LONG : IMG_SHORT,
    );
  }
  if (m === 'POST') {
    if (limited('av:' + me.email, 30, 3600e3))
      return send(res, 429, { error: 'Too many changes. Try again later.' });
    if (raw.length < 100 || raw.length > 300000 || !imgKind(raw))
      return send(res, 400, { error: 'The picture must be a PNG or JPEG under 300 KB' });
    await writeAtomic(path.join(AVATARS_DIR, emailHash(me.email)), raw);
    me.avatar = Date.now();
    save();
    return send(res, 200, pubUser(me));
  }
  if (m === 'DELETE') {
    fs.rmSync(path.join(AVATARS_DIR, emailHash(me.email)), { force: true });
    delete me.avatar;
    save();
    return send(res, 200, pubUser(me));
  }

  return send(res, 404, { error: 'Not found' });
}
async function activityRoute({ res, m, me }) {
  if (m === 'POST') {
    me.seen = Date.now();
    (me.notes || []).forEach((n) => (n.read = true));
    actCache.delete(me.email);
    save();
    return send(res, 200, { ok: true });
  }
  return send(res, 200, activityFor(me));
}
async function notesRoute({ res, key, m, me }) {
  me.notes = me.notes || [];
  if (m === 'GET') return send(res, 200, me.notes);
  if (m === 'POST' && key === 'read') {
    me.notes.forEach((n) => (n.read = true));
    save();
    return send(res, 200, me.notes);
  }
  if (m === 'DELETE') {
    me.notes = [];
    save();
    return send(res, 200, []);
  }

  return send(res, 404, { error: 'Not found' });
}
// the teams somebody is invited to
const invitesOf = (email) =>
  db.invites
    .filter((i) => i.email === email)
    .map((i) => ({
      id: i.id,
      team: i.team,
      teamName: (db.teams[i.team] || {}).name || '(deleted team)',
      by: (db.users[i.by] || {}).name || i.by,
      time: i.time,
    }));
async function inboxRoute({ res, parts, key, m, me }) {
  const mine = db.invites.filter((i) => i.email === me.email);
  if (m === 'GET') return send(res, 200, invitesOf(me.email));
  const inv = mine.find((i) => i.id === key);
  if (!inv) return send(res, 404, { error: 'Invitation not found' });
  const t = db.teams[inv.team];
  db.invites = db.invites.filter((i) => i !== inv);
  if (m === 'POST' && parts[4] === 'accept') {
    if (!t) {
      save();
      return send(res, 404, { error: 'That team no longer exists' });
    }
    t.members = t.members || [];
    if (!t.members.includes(me.email)) t.members.push(me.email);
    letBackIn(t, me.email);
    save();
    return send(res, 200, { code: inv.team, name: t.name });
  }
  if (m === 'POST' && parts[4] === 'decline') {
    save();
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

module.exports = {
  activityRoute,
  avatarRoute,
  inboxRoute,
  invitesOf,
  loginRoute,
  meRoute,
  notesRoute,
  passwordRoute,
  registerRoute,
  resetRoute,
  verifyRoute,
  wordsRoute,
};
