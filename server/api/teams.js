/*
 * /api/team..., teamorder and teamavatar: creating teams, inviting and
 * removing members, and team settings.
 */

const fs = require('fs');
const path = require('path');

const { ALLOWED_DOMAIN, AVATARS_DIR } = require('../config.js');
const { cleanText, code, limited, send } = require('../util.js');
const { db, save, writeAtomic } = require('../store.js');
const { IMG_LONG, IMG_SHORT, imgKind, sendImage } = require('../static.js');
const { dayOf } = require('../activity.js');
const { findDoc, probeBlocked, probeMiss } = require('../projects.js');
const { codesChanged } = require('../rooms.js');
const { actCache, notify } = require('../updates.js');
const { okDomain, pubUser } = require('../accounts.js');
const { removeDoc, trashDoc } = require('../trash.js');

// After somebody left a team or was removed: what they still have open closes, if they may not open
// it any more (the team's workspace), or could only edit it as a member.
function leftTeam(team, email) {
  const ok = (c) => {
    const [d, edit] = findDoc(c.code, null, db.users[email]);
    return !!d && (edit || !c.canEdit);
  };
  for (const d of Object.values(db.docs))
    if (d.team === team) codesChanged(d, (c) => c.email !== email || ok(c));
}

async function teamavatarRoute({ req, res, raw, key, m, me }) {
  const tc = String(key || '').toUpperCase(),
    t = /^[A-Z0-9]{4,12}$/.test(tc) ? db.teams[tc] : null;
  if (!t) return send(res, 404, { error: 'Team not found' });
  const f = path.join(AVATARS_DIR, 'team-' + tc);
  if (m === 'GET') {
    if (!t.avatar) return send(res, 404, { error: 'No picture' });
    return sendImage(req, res, f, req.url.includes('v=') ? IMG_LONG : IMG_SHORT);
  }
  if (t.owner !== me.email)
    return send(res, 403, { error: 'Only the team owner can change the picture' });
  if (m === 'POST') {
    if (limited('av:' + me.email, 30, 3600e3))
      return send(res, 429, { error: 'Too many changes. Try again later.' });
    if (raw.length < 100 || raw.length > 300000 || !imgKind(raw))
      return send(res, 400, { error: 'The picture must be a PNG or JPEG under 300 KB' });
    await writeAtomic(f, raw);
    t.avatar = Date.now();
    save();
    return send(res, 200, { av: t.avatar });
  }
  if (m === 'DELETE') {
    fs.rmSync(f, { force: true });
    delete t.avatar;
    save();
    return send(res, 200, { av: 0 });
  }

  return send(res, 404, { error: 'Not found' });
}
// The order of the teams in somebody's side bar, and their folders there: [{ id, name, teams }].
async function teamorderRoute({ res, j, me, isMember }) {
  const list = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []);
  const myTeams = (x) =>
    [...new Set(list(x, 300).map((c) => String(c).toUpperCase()))].filter(
      (c) => db.teams[c] && isMember(db.teams[c]),
    );
  me.teamOrder = myTeams(j.order);
  // (a page from before there were folders sends none, and then they stay as they are)
  if (Array.isArray(j.folders)) {
    const seen = new Set(), // a team is in one folder, and an id is used once
      first = (x) => !seen.has(x) && !!seen.add(x);
    me.teamFolders = list(j.folders, 100)
      .filter((f) => f && /^[a-z0-9]{1,20}$/.test(f.id) && first(f.id))
      .map((f) => ({
        id: f.id,
        name: cleanText(f.name, 40),
        teams: myTeams(f.teams).filter(first),
      }))
      .filter((f) => f.name && f.teams.length);
  }
  save();
  return send(res, 200, { ok: true, order: me.teamOrder, folders: me.teamFolders || [] });
}

// Somebody who was removed is welcome again.
function letBackIn(t, email) {
  if (t.out) t.out = t.out.filter((e) => e !== email);
}

// ---- /api/team[/<team code>[/<what>]]

/* Each of these gets `ctx`: what the router gives every route, plus the team `t` and its code `c`.
   Most of them only the owner of the team may do.

   `c` is what the team's projects, pictures and so on are kept under, so it never changes. It is
   also the code to join with, until the owner makes a new one: that is `t.join`, and then `c` is no
   use any more to somebody who is not in the team. `t.out`: who was removed, and may only come back
   when somebody invites them. */

function createTeam({ res, j, me }) {
  const name = cleanText(j.name, 60);
  if (!name) return send(res, 400, { error: 'Team name required' });
  if (
    Object.values(db.teams).filter((t) => t.owner === me.email).length >= 40 ||
    limited('mkteam:' + me.email, 20, 3600e3)
  )
    return send(res, 429, {
      error: 'You have created a lot of teams. Delete unused ones or try again later.',
    });
  const c = code(8);
  db.teams[c] = { name, owner: me.email, members: [me.email] };
  save();
  return send(res, 200, { code: c, name });
}

function joinTeam({ res, t, c, me }) {
  if (!t.members.includes(me.email)) {
    const invited = db.invites.some((i) => i.team === c && i.email === me.email);
    if ((t.out || []).includes(me.email) && !invited)
      return send(res, 403, {
        error: 'You were removed from this team. Ask somebody in it to invite you.',
      });
    if (t.members.length >= 300) return send(res, 400, { error: 'This team is full' });
    letBackIn(t, me.email);
    t.members.push(me.email);
  }
  db.invites = db.invites.filter((i) => !(i.team === c && i.email === me.email));
  save();
  return send(res, 200, { code: c, name: t.name });
}

// A new code to join with. The old one stops working; who is in the team notices nothing.
function newTeamCode({ res, t, me }) {
  if (t.owner !== me.email)
    return send(res, 403, { error: 'Only the team owner can make a new code' });
  do t.join = code(8);
  while (db.teams[t.join]);
  save();
  return send(res, 200, { join: t.join });
}

// Contributions: what one member typed in the team's projects (`ids`) since a day.
function memberActivity(email, ids, since, me) {
  const u = db.users[email] || { email },
    days = {};
  let chars = 0,
    minutes = 0;
  for (const [id, perDay] of Object.entries(db.act[email] || {})) {
    if (!ids.has(id)) continue;
    for (const [day, [ch, min]] of Object.entries(perDay)) {
      if (day < since || !ch) continue; // (a day of only reading is nobody else's business)
      const sum = days[day] || (days[day] = [0, 0]);
      sum[0] += ch;
      sum[1] += min;
      chars += ch;
      minutes += min;
    }
  }
  return {
    email,
    name: u.name || email,
    ...pubUser(u),
    days,
    chars,
    minutes,
    me: email === me.email,
  };
}
function teamActivity({ req, res, t, c, me, isMember }) {
  if (!isMember(t)) return send(res, 403, { error: 'Only team members can see this' });
  const asked = +new URL(req.url, 'http://x').searchParams.get('days') || 182,
    n = Math.max(7, Math.min(400, asked)),
    since = dayOf(Date.now() - (n - 1) * 864e5),
    docs = Object.values(db.docs).filter((d) => d.team === c),
    ids = new Set(docs.map((d) => d.id));
  return send(res, 200, {
    since,
    today: dayOf(Date.now()),
    members: t.members.map((e) => memberActivity(e, ids, since, me)),
  });
}

function invitePerson({ res, t, c, me }, who) {
  if (!okDomain(who))
    return send(res, 400, {
      error: ALLOWED_DOMAIN ? `Invite someone with an @${ALLOWED_DOMAIN} email` : 'Invalid email',
    });
  if (t.members.includes(who))
    return send(res, 400, { error: 'That person is already in the team' });
  if (
    limited('inv:' + me.email, 60, 3600e3) ||
    db.invites.filter((i) => i.team === c).length >= 200
  )
    return send(res, 429, { error: 'Too many invitations. Try again later.' });
  if (!db.invites.some((i) => i.team === c && i.email === who)) {
    db.invites.push({ id: code(10), team: c, email: who, by: me.email, time: Date.now() });
    notify(who, {
      kind: 'invite',
      title: me.name + ' invited you to ' + t.name,
      text: 'You can accept it on the Dashboard.',
    });
  }
  save();
  return send(res, 200, { ok: true });
}
// POST invites somebody, DELETE takes the invitation back
function teamInvite(ctx) {
  const { req, res, m, j, t, c, isMember } = ctx;
  if (!isMember(t)) return send(res, 403, { error: 'Only team members can invite people' });
  const who = String(j.email || new URL(req.url, 'http://x').searchParams.get('email') || '')
    .trim()
    .toLowerCase();
  if (m === 'POST') return invitePerson(ctx, who);
  if (m === 'DELETE') {
    db.invites = db.invites.filter((i) => !(i.team === c && i.email === who));
    save();
    return send(res, 200, { ok: true });
  }
  return send(res, 200, { name: t.name });
}

function removeMember({ res, j, t, c, me }) {
  if (t.owner !== me.email)
    return send(res, 403, { error: 'Only the team owner can remove members' });
  const who = String(j.email || '').toLowerCase();
  if (who === t.owner) return send(res, 400, { error: 'The owner cannot be removed' });
  t.members = t.members.filter((e) => e !== who);
  t.out = [...new Set([...(t.out || []), who])].slice(-300);
  // (an invitation that was still waiting would let them back in)
  db.invites = db.invites.filter((i) => !(i.team === c && i.email === who));
  leftTeam(c, who);
  save();
  return send(res, 200, { ok: true });
}

function leaveTeam({ res, t, c, me }) {
  if (t.owner === me.email)
    return send(res, 400, {
      error: 'The owner cannot leave. Make someone else the owner first.',
    });
  t.members = t.members.filter((e) => e !== me.email);
  leftTeam(c, me.email);
  save();
  return send(res, 200, { ok: true });
}

function changeOwner({ res, j, t, me }) {
  if (t.owner !== me.email) return send(res, 403, { error: 'Only the team owner can do that' });
  const who = String(j.email || '').toLowerCase();
  if (!t.members.includes(who))
    return send(res, 400, { error: 'That person is not in the team' });
  t.owner = who;
  save();
  return send(res, 200, { ok: true });
}

// ?projects=delete puts the team's projects in the trash; otherwise they are kept
async function deleteTeam({ req, res, t, c, me }) {
  if (t.owner !== me.email)
    return send(res, 403, { error: 'Only the team owner can delete the team' });
  const wipe = new URL(req.url, 'http://x').searchParams.get('projects') === 'delete',
    docs = Object.values(db.docs).filter((d) => d.team === c && !d.ws);
  if (wipe) for (const d of docs) await trashDoc(d, me.email);
  // what is left goes to the person who made it: to their personal projects, or their trash
  for (const d of [...Object.values(db.docs), ...Object.values(db.trash)]) {
    if (d.team !== c) continue;
    if (d.ws) removeDoc(d);
    else {
      delete d.team;
      delete d.folder;
    }
  }
  for (const [id, f] of Object.entries(db.folders)) if (f.team === c) delete db.folders[id];
  db.invites = db.invites.filter((i) => i.team !== c);
  if (t.avatar) fs.rm(path.join(AVATARS_DIR, 'team-' + c), { force: true }, () => {});
  delete db.teams[c];
  actCache.clear();
  save();
  return send(res, 200, { ok: true, projects: docs.length, deleted: wipe });
}

function renameTeam({ res, j, t, me }) {
  if (t.owner !== me.email)
    return send(res, 403, { error: 'Only the team owner can rename the team' });
  const name = cleanText(j.name, 60);
  if (!name) return send(res, 400, { error: 'Team name required' });
  t.name = name;
  save();
  return send(res, 200, { name });
}

// → [code, team] of a team's own code, or of the one to join with
function teamOf(c) {
  if (!/^[A-Z0-9]{4,12}$/.test(c)) return [];
  if (db.teams[c]) return [c, db.teams[c]];
  return Object.entries(db.teams).find(([, t]) => t.join === c) || [];
}
async function teamRoute(ctx) {
  const { req, res, parts, key, m } = ctx;
  if (m === 'POST' && !key) return createTeam(ctx);
  if (probeBlocked(req))
    return send(res, 429, { error: 'Too many wrong codes. Try again in a few minutes.' });
  const [c, t] = teamOf(String(key).toUpperCase());
  if (!t) {
    probeMiss(req);
    return send(res, 404, { error: 'Team not found' });
  }
  // (a code that was replaced is not counted as a wrong guess, as with projects: see findDoc)
  if (t.join && t.join !== String(key).toUpperCase() && !ctx.isMember(t))
    return send(res, 404, { error: 'Team not found' });
  t.members = t.members || [];
  const what = parts[4],
    more = { ...ctx, t, c };
  if (what === 'invite') return teamInvite(more);
  if (m === 'GET' && what === 'activity') return teamActivity(more);
  if (m === 'POST' && what === 'join') return joinTeam(more);
  if (m === 'POST' && what === 'code') return newTeamCode(more);
  if (m === 'POST' && what === 'remove') return removeMember(more);
  if (m === 'POST' && what === 'leave') return leaveTeam(more);
  if (m === 'POST' && what === 'owner') return changeOwner(more);
  if (m === 'DELETE' && !what) return deleteTeam(more);
  if (m === 'PUT' && !what) return renameTeam(more);
  return send(res, 200, { name: t.name });
}

module.exports = { letBackIn, teamavatarRoute, teamorderRoute, teamRoute };
