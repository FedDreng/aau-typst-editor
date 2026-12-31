// Who can open what: the three codes of a project, new codes, teams, and your own workspace.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');

const WS = require('../vendor/libs.js').ws;
const { openProject, startServer, until } = require('./helper.js');

let srv, anna, bo, stranger, d, all;
before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
  stranger = await srv.person('Stranger');
  d = await anna('POST', 'doc', { title: 'Secret plans' });
  all = [d.code, d.supCode, d.viewCode];
});
after(() => srv && srv.stop());

const main = (p) => p.doc.getMap('files').get('main.typ');
const open = (code, who) => openProject(srv, code, who.token);
const refused = (code, who, status) =>
  assert.rejects(open(code, who), new RegExp('response: ' + status), `${code} should not open`);
const status = async (who, ...a) => (await who(...a)).status;
const team = async (name) => (await anna('POST', 'team', { name })).code;
// writes as `p`, and says whether it reached `other`
let n = 0;
async function reaches(p, other, ms) {
  const word = `word${++n} `;
  main(p).insert(0, word);
  return until(() => main(other).toString().includes(word), ms);
}
const comment = { file: 'main.typ', from: 'a', to: 'b', text: 'Nice' };

test('without a code, nobody else finds the project', async () => {
  assert.equal(new Set(all).size, 3);
  assert.equal(await status(srv.nobody, 'GET', 'doc/' + d.code), 401);
  await refused(d.code, { token: 'made-up' }, 401);
  await refused('AAAABBBB', stranger, 404);
  for (const url of ['dash', 'home', 'mine', 'search?q=Secret', 'activity']) {
    const answer = JSON.stringify(await stranger('GET', url));
    for (const x of ['Secret', d.id, ...all]) assert.ok(!answer.includes(x), url + ' tells ' + x);
  }
});

test('the view-only code: reading, nothing else', async () => {
  const v = await stranger('GET', 'doc/' + d.viewCode);
  assert.deepEqual([v.canEdit, v.canComment, v.role], [false, false, 'view']);
  assert.ok(!JSON.stringify(v).includes(d.code) && !JSON.stringify(v).includes(d.supCode));
  const p = await open(d.viewCode, stranger),
    a = await open(d.code, anna);
  assert.equal(await reaches(a, p), true);
  assert.equal(await reaches(p, a, 500), false);
  p.close();
  a.close();
  const c = d.viewCode;
  for (const [m, url, body] of [
    ['PUT', 'doc/' + c, { title: 'Mine now' }],
    ['DELETE', 'doc/' + c],
    ['POST', `doc/${c}/codes`, {}],
    ['POST', `doc/${c}/move`, {}],
    ['POST', `asset/${c}/cat.png`, {}],
    ['DELETE', `asset/${c}/cat.png`],
    ['GET', 'versions/' + c],
    ['GET', 'comments/' + c],
    ['POST', 'comments/' + c, comment],
  ])
    assert.equal(await status(stranger, m, url, body), 403, m + ' ' + url);
  assert.equal((await anna('GET', 'doc/' + d.code)).title, 'Secret plans');
});

test('the supervisor code: reading and comments', async () => {
  const s = await stranger('GET', 'doc/' + d.supCode);
  assert.deepEqual([s.canEdit, s.canComment, s.role], [false, true, 'comment']);
  assert.ok(!JSON.stringify(s).includes(d.code));
  assert.equal(await status(stranger, 'POST', 'comments/' + d.supCode, comment), 200);
  assert.equal((await anna('GET', 'comments/' + d.code)).list[0].text, 'Nice');
  const p = await open(d.supCode, stranger),
    a = await open(d.code, anna);
  assert.equal(await reaches(p, a, 500), false);
  p.close();
  a.close();
  assert.equal(await status(stranger, 'PUT', 'doc/' + d.supCode, { title: 'Mine now' }), 403);
  assert.equal(await status(stranger, 'DELETE', 'doc/' + d.supCode), 403);
});

test('the edit code: writing, but the project stays its owner’s', async () => {
  const p = await open(d.code, bo),
    a = await open(d.code, anna);
  assert.equal(await reaches(p, a), true);
  p.close();
  a.close();
  assert.equal(await status(bo, 'DELETE', 'doc/' + d.code), 403);
  assert.equal(await status(bo, 'POST', `doc/${d.code}/codes`, {}), 403);
  const t = (await bo('POST', 'team', { name: 'Bo’s' })).code;
  assert.equal(await status(bo, 'POST', `doc/${d.code}/move`, { team: t }), 403);
});

test('new codes: the old links stop working, also for who has it open', async () => {
  const x = await anna('POST', 'doc', { title: 'Shared too widely' }),
    p = await open(x.code, stranger),
    v = await open(x.viewCode, bo),
    a = await open(x.code, anna),
    now = await anna('POST', `doc/${x.code}/codes`, {});
  assert.notEqual(now.code, x.code);
  assert.equal(await p.closed, 4403);
  await refused(x.code, stranger, 404);
  assert.equal(await status(stranger, 'GET', 'doc/' + x.code), 404);
  // only the edit code was changed, and the owner's own old links still work
  assert.equal(now.viewCode, x.viewCode);
  assert.equal(await reaches(a, v), true);
  assert.equal((await anna('GET', 'doc/' + x.code)).code, now.code);
  a.close();
  const last = await anna('POST', `doc/${x.code}/codes`, { all: true });
  assert.equal(await v.closed, 4403);
  for (const c of [x.viewCode, x.supCode, now.code])
    assert.equal(await status(stranger, 'GET', 'doc/' + c), 404);
  assert.equal(await status(stranger, 'GET', 'doc/' + last.viewCode), 200);
});

test('a team: members see and edit its projects, others do not', async () => {
  const t = await team('Group 1'),
    x = await anna('POST', 'doc', { title: 'Team report', team: t });
  assert.equal(await status(bo, 'GET', 'dash?team=' + t), 403);
  assert.equal(await status(bo, 'POST', 'doc', { title: 'Sneaky', team: t }), 403);
  assert.equal(await status(bo, 'GET', 'ws/' + t), 403);
  assert.equal(await status(bo, 'GET', 'trash?team=' + t), 403);
  assert.equal(await status(stranger, 'POST', `team/${t}/invite`, { email: 'x@example.com' }), 403);

  await anna('POST', `team/${t}/invite`, { email: 'bo@example.com' });
  assert.equal((await bo('GET', 'dash')).invites, 1);
  assert.equal(await status(bo, 'POST', `team/${t}/join`), 200);
  assert.deepEqual(
    (await bo('GET', 'dash?team=' + t)).docs.map((e) => e.title),
    ['Team report'],
  );
  // a member can edit, whichever code they were given
  assert.equal((await bo('GET', 'doc/' + x.viewCode)).canEdit, true);
  // but the team is its owner's
  for (const [m, url, body] of [
    ['PUT', 'team/' + t, { name: 'Bo’s' }],
    ['DELETE', 'team/' + t],
    ['POST', `team/${t}/remove`, { email: 'anna@example.com' }],
    ['POST', `team/${t}/owner`, { email: 'bo@example.com' }],
  ])
    assert.equal(await status(bo, m, url, body), 403, m + ' ' + url);

  assert.equal(await status(anna, 'POST', `team/${t}/remove`, { email: 'bo@example.com' }), 200);
  assert.equal(await status(bo, 'GET', 'dash?team=' + t), 403);
  assert.equal((await bo('GET', 'doc/' + x.viewCode)).canEdit, false);
  assert.equal(await status(bo, 'DELETE', 'doc/' + x.code), 403);
});

test('a workspace opens only for its own people, whatever code they have', async () => {
  const t = await team('Group 2'),
    mine = await anna('GET', 'ws/me'),
    ours = await anna('GET', 'ws/' + t);
  for (const w of [mine, ours]) {
    for (const c of [w.code, w.viewCode, w.supCode]) {
      assert.equal(await status(stranger, 'GET', 'doc/' + c), 404);
      await refused(c, stranger, 404);
    }
    (await open(w.code, anna)).close();
  }
});

test('who is removed from a team, or leaves it, is sent out of what they have open', async () => {
  const t = await team('Group 3'),
    w = await anna('GET', 'ws/' + t),
    x = await anna('POST', 'doc', { title: 'Team report', team: t }),
    a = await open(x.code, anna),
    other = await open(x.code, anna);
  for (const go of [
    () => bo('POST', `team/${t}/leave`),
    () => anna('POST', `team/${t}/remove`, { email: 'bo@example.com' }),
  ]) {
    await bo('POST', `team/${t}/join`);
    // the workspace; a project he can edit only as a member; and one he has the edit code of
    const ps = [await open(w.code, bo), await open(x.viewCode, bo), await open(x.code, bo)];
    assert.equal(await reaches(ps[1], a), true);
    await go();
    const ended = ps.map((p) =>
      Promise.race([p.closed, new Promise((r) => setTimeout(r, 1000, 'still open'))]),
    );
    assert.deepEqual(await Promise.all(ended), [4403, 4403, 'still open']);
    ps[2].close();
  }
  assert.equal(await reaches(a, other), true, 'the others stay');
  a.close();
  other.close();
});

test('who is removed from a team cannot join again with its code, only when invited', async () => {
  const t = await team('Group 4'),
    join = () => status(bo, 'POST', `team/${t}/join`),
    remove = () => anna('POST', `team/${t}/remove`, { email: 'bo@example.com' });
  assert.equal(await join(), 200);
  assert.equal(await status(bo, 'POST', `team/${t}/leave`), 200);
  assert.equal(await join(), 200, 'who left can come back');
  await remove();
  assert.equal(await join(), 403);
  assert.equal(await status(bo, 'GET', 'dash?team=' + t), 403);
  // invited again: with the code, or by accepting
  await anna('POST', `team/${t}/invite`, { email: 'bo@example.com' });
  assert.equal(await join(), 200);
  await remove();
  await anna('POST', `team/${t}/invite`, { email: 'bo@example.com' });
  const inv = (await bo('GET', 'home')).invites.find((i) => i.teamName === 'Group 4');
  assert.equal(await status(bo, 'POST', `inbox/${inv.id}/accept`), 200);
  await bo('POST', `team/${t}/leave`);
  assert.equal(await join(), 200, 'and it is forgotten that he was removed');
});

test('a new team code: the old one no longer lets anybody in', async () => {
  const t = await team('Group 5');
  await anna('POST', 'doc', { title: 'Ours', team: t });
  await bo('POST', `team/${t}/join`);
  assert.equal(await status(bo, 'POST', `team/${t}/code`), 403, 'only the owner makes one');
  const { join } = await anna('POST', `team/${t}/code`);
  assert.notEqual(join, t);
  for (const [m, url] of [
    ['GET', 'team/' + t],
    ['POST', `team/${t}/join`],
    ['POST', `team/${join}/code`],
    ['DELETE', 'team/' + join],
  ])
    assert.ok([403, 404].includes(await status(stranger, m, url)), m + ' ' + url);
  // members notice nothing, and see the new one
  const b = await bo('GET', 'dash?team=' + t);
  assert.deepEqual([b.team.join, b.teams.find((x) => x.code === t).join], [join, join]);
  assert.equal(b.docs.length, 1);
  assert.equal(await status(bo, 'GET', 'ws/' + t), 200);
  // the new one works, and not the one before it when there is another
  assert.equal((await stranger('GET', 'team/' + join)).name, 'Group 5');
  assert.equal((await stranger('POST', `team/${join.toLowerCase()}/join`)).code, t);
  await stranger('POST', `team/${t}/leave`);
  await anna('POST', `team/${t}/code`);
  assert.equal(await status(stranger, 'POST', `team/${join}/join`), 404);
});

test('folders for your teams are your own, and only hold teams you are in', async () => {
  const [a, b, c] = [await team('One'), await team('Two'), await team('Three')];
  await bo('POST', `team/${a}/join`, {});
  const folders = async (who) =>
    (await who('GET', 'dash')).teamFolders.map((f) => [f.id, f.name, f.teams]);
  const put = (who, body) => who('PUT', 'teamorder', body);
  await put(anna, {
    order: [b, a, c],
    folders: [
      { id: 'uni', name: ' Uni ', teams: [b, a, a, 'NOTATEAM'] },
      { id: 'uni', name: 'Same id', teams: [c] },
      { id: 'two', name: 'Team twice', teams: [b] },
      { id: 'no name', name: 'Bad id', teams: [c] },
      null,
    ],
  });
  assert.deepEqual(await folders(anna), [['uni', 'Uni', [b, a]]]);
  assert.deepEqual(await folders(bo), []);
  // teams of somebody else cannot be put in one
  await put(bo, { order: [a], folders: [{ id: 'x', name: 'Mine', teams: [b, a] }] });
  assert.deepEqual(await folders(bo), [['x', 'Mine', [a]]]);
  // an older page sends only the order
  await put(anna, { order: [a, b, c] });
  assert.deepEqual(await folders(anna), [['uni', 'Uni', [b, a]]]);
  // a team you left is not in it any more
  await bo('POST', `team/${a}/leave`, {});
  assert.deepEqual(await folders(bo), []);
  await put(anna, { order: [a, b, c], folders: [] });
  assert.deepEqual(await folders(anna), []);
});

test('reading counts in your own Wrapped, and teammates do not see it', async () => {
  const code = await team('Readers'),
    x = await anna('POST', 'doc', { title: 'To review', team: code }),
    cleo = await srv.person('Cleo');
  assert.equal(await status(cleo, 'POST', `team/${code}/join`), 200);
  const total = async (who = cleo) => (await who('GET', 'wrapped')).total;

  // somebody who can only view it: not their project, so not counted
  const dan = await srv.person('Dan'),
    viewer = await open(x.viewCode, dan);
  viewer.reading();
  assert.equal(await until(async () => (await total(dan)).minutes > 0, 500), false);
  viewer.close();

  const p = await open(x.code, cleo);
  p.reading();
  p.reading();
  assert.ok(await until(async () => (await total()).reading > 0));
  let t = await total();
  assert.ok(t.minutes <= 2 && t.minutes === t.reading, 'a minute counts once');
  assert.equal(t.chars, 0);

  const cleoIn = (r) => r.members.find((m) => m.name === 'Cleo');
  assert.deepEqual(cleoIn(await anna('GET', `team/${code}/activity`)).days, {});
  assert.deepEqual(cleoIn(await anna('GET', `stats?team=${code}`)).days, {});

  // typing in the same minute makes it a typed one
  main(p).insert(0, 'Hello');
  assert.ok(await until(async () => (await total()).chars === 5));
  t = await total();
  assert.ok(t.minutes <= 3 && t.minutes - t.reading === 1);
  p.close();
});

test('tabs that are not signed in never use up the connections of others on the network', async () => {
  const d = await anna('POST', 'doc', { title: 'Campus' }),
    // (what an old tab does all day: it keeps trying to connect with a login that has ended)
    tryOld = () =>
      new Promise((res) => {
        const ws = new WS(`ws://127.0.0.1:${srv.port}/ws/${d.code}`, ['aau.v1', 'ended']);
        ws.on('unexpected-response', (_, r) => (r.resume(), ws.terminate(), res(r.statusCode)));
        ws.on('error', () => {});
      });
  const seen = new Set();
  for (let i = 0; i < 31; i++)
    for (const s of await Promise.all(Array.from({ length: 10 }, tryOld))) seen.add(s);
  assert.deepEqual([...seen], [401, 429]); // refused, and in the end without even looking
  const p = await openProject(srv, d.code, anna.token);
  assert.ok(p.doc.getMap('files').has('main.typ'));
  p.close();
});
