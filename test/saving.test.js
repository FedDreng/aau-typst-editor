// Writing together, and that nothing written gets lost: after a restart, a crash, a damaged file,
// working offline, or deleting the project.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const Y = require('../vendor/libs.js').yjs;
const { openProject, startServer, until } = require('./helper.js');

let srv, anna, bo;
before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
});
after(() => srv && srv.stop());

const main = (p) => p.doc.getMap('files').get('main.typ'),
  text = (p) => main(p).toString(),
  has = (p, ...words) => until(() => words.every((w) => text(p).includes(w)));
const file = (d) => path.join(srv.dir, 'docs', d.id + '.ystate');
// what is really on the disk
function onDisk(d) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(fs.readFileSync(file(d))));
  return doc.getMap('files').get('main.typ').toString();
}
const make = (title) => anna('POST', 'doc', { title });
const open = (d, who = anna, doc) => openProject(srv, d.code, who.token, doc);

test('what one writes, the other sees, also at the same time', async () => {
  const d = await make('Together'),
    a = await open(d),
    b = await open(d, bo);
  main(a).insert(0, 'Anna was here. ');
  main(b).insert(main(b).length, ' Bo was here.');
  for (const p of [a, b]) assert.ok(await has(p, 'Anna was here.', 'Bo was here.'));
  assert.equal(text(a), text(b));
  a.close();
  b.close();
});

test('the last words before a restart are kept', async () => {
  const d = await make('Restart'),
    a = await open(d),
    b = await open(d, bo);
  main(a).insert(0, 'Just in time. ');
  assert.ok(await has(b, 'Just in time.')); // (so the server has it)
  await srv.restart();
  const c = await open(d);
  assert.ok(text(c).startsWith('Just in time. '));
  assert.equal((await anna('GET', 'doc/' + d.code)).title, 'Restart');
  c.close();
});

test('written to the disk within seconds, so a crash does not lose it', async () => {
  const d = await make('Crash'),
    a = await open(d);
  // somebody who never stops typing: it may not wait for a pause
  let n = 0;
  const typing = setInterval(() => main(a).insert(0, `word${n++} `), 100);
  const saved = () => {
    const word = `word${n} `; // (the next one)
    return until(() => onDisk(d).includes(word), 7000);
  };
  // twice: the backup, 5 seconds after a start, saves everything too
  const ok = [await saved(), await saved()],
    last = /word\d+ /.exec(onDisk(d))[0];
  clearInterval(typing);
  assert.deepEqual(ok, [true, true]);
  await srv.restart({ crash: true });
  const b = await open(d);
  assert.ok(text(b).includes(last));
  b.close();
});

test('what was written offline comes along, and what others wrote stays', async () => {
  const d = await make('Offline'),
    a = await open(d),
    b = await open(d, bo);
  a.close();
  await a.closed;
  main(a).insert(0, 'On the train. ');
  main(b).insert(0, 'At home. ');
  const again = await open(d, anna, a.doc);
  for (const p of [again, b]) assert.ok(await has(p, 'On the train.', 'At home.'));
  assert.equal(text(again), text(b));
  again.close();
  b.close();
});

test('a damaged project comes back from the backup', async () => {
  const d = await make('Damaged'),
    a = await open(d);
  main(a).insert(0, 'In the backup. ');
  assert.ok(await until(() => onDisk(d).includes('In the backup.')));
  await srv.restart({
    between() {
      const dir = path.join(srv.dir, 'backups', '2026-01-01', 'docs');
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(file(d), path.join(dir, d.id + '.ystate'));
      fs.writeFileSync(file(d), Buffer.alloc(200, 255));
    },
  });
  const b = await open(d);
  assert.ok(text(b).startsWith('In the backup. '));
  b.close();
});

test('damaged accounts and project lists come back from the backup', async () => {
  const d = await make('In the list');
  await srv.restart({
    between() {
      // (as backup.js makes them: without the logins. This one is newer than any it made itself)
      const dir = path.join(srv.dir, 'backups', '9998-12-31'),
        data = path.join(srv.dir, 'data.json'),
        db = JSON.parse(fs.readFileSync(data, 'utf8'));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ ...db, sessions: {} }));
      fs.writeFileSync(data, '{"users":{"anna@ex'); // (cut off, as when the disk was full)
    },
  });
  anna = await srv.login('Anna'); // everybody has to log in again, with the same password
  bo = await srv.login('Bo');
  assert.equal((await anna('GET', 'doc/' + d.code)).title, 'In the list');
});

test('pictures: the same after a restart, and never outside the project', async () => {
  const d = await make('Pictures'),
    pic = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7) % 256)),
    asset = (method, name, body) =>
      fetch(`${srv.base}/api/asset/${d.code}/${encodeURIComponent(name)}`, {
        method,
        body,
        headers: { Authorization: 'Bearer ' + anna.token },
      });
  assert.equal((await asset('POST', 'images/cat.png', pic)).status, 200);
  await srv.restart();
  const got = Buffer.from(await (await asset('GET', 'images/cat.png')).arrayBuffer());
  assert.ok(got.equals(pic));
  for (const bad of ['../cat.png', 'images/../../../cat.png', '/etc/cat.png', 'cat.html'])
    assert.equal((await asset('POST', bad, pic)).status, 400, bad);
});

test('a deleted project comes back from the trash, with the last words', async () => {
  const d = await make('Deleted'),
    a = await open(d),
    b = await open(d, bo);
  main(a).insert(0, 'Last words. ');
  assert.ok(await has(b, 'Last words.'));
  assert.equal((await anna('DELETE', 'doc/' + d.code)).status, 200);
  assert.deepEqual([await a.closed, await b.closed], [4404, 4404]); // (everybody is sent out)
  assert.equal((await anna('GET', 'doc/' + d.code)).status, 404);
  assert.equal((await bo('POST', `trash/${d.id}/restore`)).status, 404, 'not by somebody else');
  assert.equal((await anna('POST', `trash/${d.id}/restore`)).status, 200);
  const c = await open(d);
  assert.ok(text(c).startsWith('Last words. '));
  c.close();
});

test('emptying the trash deletes what was in the list, and nothing of others', async () => {
  const mine = [await make('Old 1'), await make('Old 2'), await make('Thrown away later')],
    his = await bo('POST', 'doc', { title: 'Bo’s' }),
    bin = async (who) => (await who('GET', 'trash')).list.map((d) => d.title).sort(),
    all = [...mine, his].map((d) => d.id);
  for (const d of mine) await anna('DELETE', 'doc/' + d.code);
  await bo('DELETE', 'doc/' + his.code);
  assert.equal((await anna('DELETE', 'trash', {})).deleted, 0);
  const ids = [mine[0].id, mine[1].id, mine[1].id, his.id, 'made-up', '__proto__'];
  assert.equal((await anna('DELETE', 'trash', { ids })).deleted, 2);
  assert.deepEqual([await bin(anna), await bin(bo)], [['Thrown away later'], ['Bo’s']]);
  assert.equal((await anna('POST', `trash/${all[0]}/restore`)).status, 404);
  assert.equal((await srv.nobody('DELETE', 'trash', { ids: all })).status, 401);
  assert.equal(await until(() => !fs.existsSync(file(mine[0]))), true, 'its file is gone too');
  assert.ok(fs.existsSync(file(mine[2])));
});

test('an older version can be put back', async () => {
  const d = await make('Versions'),
    a = await open(d);
  main(a).insert(0, 'The good version. ');
  assert.ok(await until(() => onDisk(d).includes('The good version.')));
  await srv.restart();
  // opening it keeps what is there, before anything is changed (the first version is from
  // when it was new)
  const b = await open(d);
  let list;
  assert.ok(await until(async () => (list = (await anna('GET', 'versions/' + d.code)).list)[1]));
  main(b).delete(0, main(b).length);
  main(b).insert(0, 'Oh no.');
  assert.ok(await until(() => onDisk(d) === 'Oh no.'));
  const r = await anna('POST', `versions/${d.code}/${list[0].t}/restore`, {});
  assert.equal(r.status, 200, r.error);
  assert.ok(await has(b, 'The good version.'));
  assert.ok(!text(b).includes('Oh no.'));
  b.close();
});

test('writing in many projects at once: all of it is on the disk after a restart', async () => {
  const all = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => make('Busy ' + n))),
    open6 = await Promise.all(all.map((d) => open(d)));
  // (more keeps coming while the first is being saved)
  for (let i = 0; i < 40; i++) {
    for (const p of open6) main(p).insert(0, i + ' ');
    await new Promise((r) => setTimeout(r, 40));
  }
  const last = await open(all[5], bo);
  assert.ok(await has(last, '39 38 37 '));
  await srv.restart();
  for (const d of all) assert.ok(onDisk(d).startsWith('39 38 37 36 '), d.title);
  open6.concat(last).forEach((p) => p.close());
});
