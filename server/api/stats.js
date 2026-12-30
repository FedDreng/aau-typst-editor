/*
 * /api/stats?team=CODE (or without a team: your own projects): how far a group has come, for the
 * Stats tab of the workspace.
 *
 * For every project: how long it is (words, and characters counted the way AAU counts a normal
 * page of 2400 characters), its headings, figures, tables, sources in .bib files, open and resolved
 * comments, and the versions saved in its history. Per person and per day: how much was typed and
 * for how many minutes (from activity.js). And how each project grew: its length is written down
 * once a day (db.sizes) whenever somebody looks at the stats.
 */

const fs = require('fs');
const git = require('../../vendor/libs.js').isomorphicGit;

const { send } = require('../util.js');
const { db, save } = require('../store.js');
const { dayOf } = require('../activity.js');
const { withDoc } = require('../rooms.js');
const { repoDir } = require('../git.js');
const { pubUser } = require('../accounts.js');
const WSLIB = require('../../src/wslib.js');

// a project's measurements, kept until it changes
const measured = new Map(); // project id → { at: its `updated` time, v }
function measure(d) {
  const c = measured.get(d.id);
  if (c && c.at === d.updated) return c.v;
  const v = withDoc(d, (doc) => {
    let typ = '',
      bib = '',
      files = 0;
    doc.getMap('files').forEach((t, n) => {
      files++;
      if (/\.typ$/i.test(n)) typ += String(t) + '\n';
      else if (/\.bib$/i.test(n)) bib += String(t) + '\n';
    });
    const n = WSLIB.countText(typ),
      count = (re) => (typ.match(re) || []).length;
    return {
      words: n.words,
      chars: n.chars,
      headings: count(/^[ \t]*=+[ \t]+\S/gm),
      figures: count(/#figure\s*\(/g),
      tables: count(/#table\s*\(/g),
      sources: (bib.match(/^\s*@(?!comment|string|preamble)\w+\s*\{/gim) || []).length,
      files,
      pictures: doc.getMap('assets').size,
    };
  });
  measured.set(d.id, { at: d.updated, v });
  return v;
}
// the days versions were saved on (newest 300)
async function versions(d) {
  const dir = repoDir(d.id);
  if (!fs.existsSync(dir)) return [];
  try {
    const log = await git.log({ fs, dir, depth: 300 });
    return log.map((c) => dayOf(c.commit.author.timestamp * 1000));
  } catch {
    return [];
  }
}

async function statsRoute({ res, req, me, isMember }) {
  const team = new URL(req.url, 'http://x').searchParams.get('team') || '';
  const t = team ? db.teams[team] : null;
  if (team && !isMember(t)) return send(res, 403, { error: 'Only team members can see this' });
  const docs = Object.values(db.docs).filter(
    (d) => !d.ws && (team ? d.team === team : !d.team && d.owner === me.email),
  );
  const today = dayOf(Date.now()),
    since = dayOf(Date.now() - 399 * 864e5);
  let wrote = false;
  const projects = [];
  for (const d of docs) {
    let m;
    try {
      m = measure(d);
    } catch {
      continue;
    }
    // today's length, for the chart of how the project grew
    const sz = db.sizes[d.id] || (db.sizes[d.id] = {});
    const was = sz[today];
    if (!was || was[0] !== m.chars || was[1] !== m.words) {
      sz[today] = [m.chars, m.words];
      wrote = true;
    }
    for (const day of Object.keys(sz))
      if (day < since) {
        delete sz[day];
        wrote = true;
      }
    const cm = d.comments || [];
    projects.push({
      code: d.editCode,
      old: d.oldCodes,
      title: d.title,
      updated: d.updated,
      ...m,
      comments: cm.filter((c) => !c.resolved).length,
      resolved: cm.filter((c) => c.resolved).length,
      versions: await versions(d),
      sizes: sz,
    });
  }
  if (wrote) save();
  // what each person typed in these projects, per day
  const ids = new Set(docs.map((d) => d.id)),
    people = team ? t.members : [me.email];
  const members = people.map((e) => {
    const u = db.users[e] || { email: e },
      days = {};
    for (const [id, dd] of Object.entries(db.act[e] || {})) {
      if (!ids.has(id)) continue;
      for (const [day, v] of Object.entries(dd)) {
        if (day < since || !v[0]) continue; // (only read that day: not shown to the team)
        const x = days[day] || (days[day] = [0, 0]);
        x[0] += v[0];
        x[1] += v[1];
      }
    }
    return { email: e, name: u.name || e, ...pubUser(u), days, me: e === me.email };
  });
  return send(res, 200, { today, projects, members });
}

module.exports = { statsRoute };
