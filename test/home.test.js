// The dashboard: which projects, teams and plans it shows, and to whom.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');

const Y = require('../vendor/libs.js').yjs;
const { openProject, startServer } = require('./helper.js');

let srv, anna, bo, team, p;
const DAY = '2026-03-10';

before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
  team = (await anna('POST', 'team', { name: 'Group 1' })).code;
});
after(async () => {
  if (p) p.close();
  if (srv) await srv.stop();
});

const plan = (id, o) => {
  const m = new Y.Map();
  for (const [k, v] of Object.entries({ id, title: id, ...o })) m.set(k, v);
  p.doc.getMap('wsItems').set(id, m);
};
const titles = (r) => r.soon.map((x) => x.title);

test('needs a login', async () => {
  assert.equal((await srv.nobody('GET', 'home')).status, 401);
});

test('shows your projects and teams, and nobody else’s', async () => {
  await anna('POST', 'doc', { title: 'Mine' });
  await anna('POST', 'doc', { title: 'Ours', team });
  const a = await anna('GET', 'home?day=' + DAY);
  assert.deepEqual(a.docs.map((d) => d.title).sort(), ['Mine', 'Ours']);
  assert.deepEqual([a.teams[0].code, a.teams[0].docs, a.teams[0].members], [team, 1, 1]);
  const b = await bo('GET', 'home?day=' + DAY);
  assert.deepEqual([b.docs, b.teams, b.soon], [[], [], []]);
});

test('the project you opened last comes first', async () => {
  const mine = (await anna('GET', 'home')).docs.find((d) => d.title === 'Mine');
  p = await openProject(srv, mine.code, anna.token);
  assert.equal((await anna('GET', 'home')).docs[0].title, 'Mine');
  p.close();
});

test('lists what is coming up: late first, then by date', async () => {
  await bo('POST', `team/${team}/join`, {});
  const ws = await anna('GET', 'ws/' + team);
  p = await openProject(srv, ws.code, anna.token);
  plan('late', { k: 'task', due: '2026-03-08' });
  plan('today', { k: 'ev', start: DAY + 'T10:15', end: DAY + 'T12:00' });
  plan('hand in', { k: 'ms', due: '2026-03-12' });
  plan('for Bo', { k: 'task', start: '2026-03-01', due: '2026-03-11', who: ['bo@example.com'] });
  plan('done', { k: 'task', due: DAY, done: true });
  plan('too far away', { k: 'ev', start: '2026-05-01', allday: true });
  plan('past', { k: 'ev', start: '2026-03-01', allday: true });
  let a;
  for (let i = 0; i < 50; i++) {
    a = await anna('GET', 'home?day=' + DAY);
    if (a.soon.length === 3) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  assert.deepEqual(titles(a), ['late', 'today', 'hand in']);
  assert.deepEqual([a.soon[0].late, a.soon[1].at, a.soon[1].team], [true, DAY + 'T10:15', team]);
  assert.deepEqual(titles(await bo('GET', 'home?day=' + DAY)), [
    'late',
    'today',
    'for Bo',
    'hand in',
  ]);
});

test('the calendar has everything planned, and the numbers count your own tasks', async () => {
  plan('just done', { k: 'task', due: DAY, done: Date.now() });
  plan('trip', { k: 'ev', start: '2026-03-20', end: '2026-03-22', allday: true });
  plan('until midnight', { k: 'ev', start: '2026-03-24T23:00', end: '2026-03-25T00:00' });
  let a;
  for (let i = 0; i < 50; i++) {
    a = await anna('GET', 'home?day=' + DAY);
    if (a.n.done && a.plan.some((x) => x.title === 'until midnight')) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  assert.deepEqual(
    a.plan.map((x) => x.title),
    ['past', 'late', 'today', 'hand in', 'trip', 'until midnight', 'too far away'],
  );
  assert.deepEqual([a.plan[4].end, a.plan[5].end], ['2026-03-22', '2026-03-24']);
  assert.deepEqual(a.n, { open: 1, late: 1, week: 0, done: 1, comments: 0 });
  const b = await bo('GET', 'home?day=' + DAY);
  assert.deepEqual([b.n.open, b.n.late, b.n.week], [2, 1, 1]);
});

test('tells what is new: invitations, notes to you, and what others did', async () => {
  const mine = await anna('POST', 'doc', { title: 'Commented' }),
    t = (await bo('POST', 'team', { name: 'Bo’s team' })).code,
    words = { file: 'main.typ', from: 'a', to: 'b', text: 'Nice work' };
  await bo('POST', 'comments/' + mine.code, words);
  await bo('POST', `team/${t}/invite`, { email: 'anna@example.com' });
  let a = await anna('GET', 'home');
  // (a comment on her own project is a note to her: not listed a second time)
  const about = a.news.filter((x) => x.code === mine.code);
  assert.deepEqual(
    about.map((x) => [x.text, x.title]),
    [['Bo commented on Commented', 'Nice work']],
  );
  assert.deepEqual([a.invites.length, a.invites[0].teamName], [1, 'Bo’s team']);
  const d = await anna('GET', 'dash');
  assert.deepEqual([d.updates, d.invites], [a.news.length, 1]);
  await anna('POST', 'activity', {});
  a = await anna('GET', 'home');
  assert.deepEqual([a.news.length, a.invites.length], [0, 1], 'an invitation waits for an answer');
  await anna('POST', `inbox/${a.invites[0].id}/accept`, {});
  a = await anna('GET', 'home');
  assert.deepEqual([a.invites.length, a.teams.some((x) => x.code === t)], [0, true]);
});

test('open comments are not counted after the team’s deadline', async () => {
  const doc = async (title, o) => (await anna('POST', 'doc', { title, ...o })).code;
  const count = async (day) => (await anna('GET', 'home?day=' + day)).n.comments;
  // waits until the server has what was just written in the workspace
  const becomes = async (day, n) => {
    for (let i = 0; i < 50 && (await count(day)) !== n; i++)
      await new Promise((r) => setTimeout(r, 40));
    assert.equal(await count(day), n);
  };
  const before = await count(DAY);
  const words = { file: 'main.typ', from: 'x', to: 'y', quote: 'q', text: 'Look at this' };
  for (const code of [await doc('Report', { team }), await doc('Diary')])
    await anna('POST', 'comments/' + code, words);
  await becomes(DAY, before + 2);
  const cfg = p.doc.getMap('wsCfg');
  cfg.set('stats', { deadline: DAY });
  await becomes('2026-03-11', before + 1); // the one in her own project is left
  assert.equal(await count(DAY), before + 2); // the day itself still counts
  cfg.set('stats', { dlMs: 'hand in' }); // a milestone, on 12 March
  await becomes('2026-03-12', before + 2);
  assert.equal(await count('2026-03-13'), before + 1);
});

test('a day that makes no sense is today', async () => {
  assert.equal((await anna('GET', 'home?day=nonsense')).status, 200);
});
