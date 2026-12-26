// Suggested edits: run with `node --test test/*.test.js` in the top folder.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const Y = require('../vendor/libs.js').yjs;
const { openProject, startServer } = require('./helper.js');

// ---- the page: which part of the text a suggestion is about

const page = fs.readFileSync(path.join(__dirname, '../page/js/editor/suggestions.js'), 'utf8');
const start = page.indexOf('function sugPart'),
  sugPart = vm.runInNewContext(`(${page.slice(start, page.indexOf('\n}\n', start) + 2)})`);

test('a suggestion takes whole words, and as few as it can', () => {
  const cases = [
    ['The cat sat here.', 'The dog sat here.', 'cat', 'dog'],
    ['The cat sat here.', 'The cats sat here.', 'cat', 'cats'],
    ['The cat sat here.', 'The black cat sat here.', 'The ', 'The black '],
    ['The cat sat here.', 'The cat sat.', 'sat here.', 'sat.'],
    ['One two', 'One two three', 'two', 'two three'],
    ['One two', 'Zero One two', 'One', 'Zero One'],
    ['', 'New text', '', 'New text'],
    ['Old text', '', 'Old text', ''],
  ];
  for (const [was, now, a, b] of cases) {
    const p = sugPart(was, now);
    assert.deepEqual([p.was, p.to], [a, b], `${was} → ${now}`);
  }
  assert.equal(sugPart('same', 'same'), null);
});

test('putting the part back in always gives the new text', () => {
  const words = ['a', 'bb', ' ', '\n', '  ', '#x[', ']', 'æø', '😀', '.'];
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n,
    text = () => Array.from({ length: rnd(9) }, () => words[rnd(words.length)]).join('');
  for (let i = 0; i < 5000; i++) {
    const was = text(),
      now = text(),
      p = sugPart(was, now);
    if (was === now) continue;
    assert.equal(was.slice(p.skip, p.skip + p.was.length), p.was);
    assert.equal(was.slice(0, p.skip) + p.to + was.slice(p.skip + p.was.length), now);
  }
});

// ---- the server: real requests, and a real connection to the project

let srv, anna, bo, code, sup, doc, p;
const files = () => doc.getMap('files'),
  main = () => files().get('main.typ'),
  body = () => main().toString();
const until = async (ok, what) => {
  for (let i = 0; i < 100; i++) {
    if (ok()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.fail('waited for: ' + what + '\nthe text is now:\n' + body());
};
// what the page sends for "change `was` (the first one in the text) to `to`"
const suggestion = (was, to, i = body().indexOf(was)) => {
  const pos = (n, side) =>
    Buffer.from(
      Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(main(), n, side)),
    ).toString('base64');
  return {
    file: 'main.typ',
    from: pos(i),
    to: pos(i + was.length, -1),
    text: '',
    sug: { was, to },
  };
};
const act = (who, c, what, by = code) => who('POST', `comments/${by}/${c.id}/${what}`, {});

before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
  const d = await anna('POST', 'doc', { title: 'Test' });
  ({ code, supCode: sup } = d);
  p = await openProject(srv, code, anna.token);
  doc = p.doc;
  doc.transact(() => {
    main().delete(0, main().length);
    main().insert(0, 'The cat sat on the mat.\n\nA second paragraph.\n');
  });
  await new Promise((r) => setTimeout(r, 200));
});
after(async () => {
  if (p) p.close();
  if (srv) await srv.stop();
});

test('accepting changes the text once, and Undo brings it back', async () => {
  const c = await anna('POST', 'comments/' + code, suggestion('cat', 'dog'));
  assert.equal(c.status, 200);
  assert.match(body(), /The cat sat/);
  // two people press Accept at the same time
  const both = await Promise.all([act(anna, c, 'accept'), act(anna, c, 'accept')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  await until(() => body().startsWith('The dog sat on the mat.'), 'the new text');
  const now = (await anna('GET', 'comments/' + code)).list.find((x) => x.id === c.id);
  assert.equal(now.resolved, true);
  assert.equal(now.sug.done, 'yes');
  assert.equal(now.sug.by, 'Anna');
  // text in front of it moves it along
  main().insert(0, 'Hello. ');
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await act(anna, c, 'reopen')).status, 200);
  await until(() => body().startsWith('Hello. The cat sat on the mat.'), 'the old text');
  assert.equal((await act(anna, c, 'accept')).status, 200);
  await until(() => body().startsWith('Hello. The dog sat'), 'the new text again');
});

test('rejecting leaves the text alone', async () => {
  const was = body(),
    c = await anna('POST', 'comments/' + code, suggestion('mat', 'sofa'));
  assert.equal((await act(anna, c, 'reject')).sug.done, 'no');
  assert.equal(body(), was);
  assert.equal((await act(anna, c, 'accept')).status, 409);
  assert.equal((await act(anna, c, 'reopen')).resolved, false);
  assert.equal(body(), was);
});

test('new text, removed text, and text that changed since', async () => {
  const add = await anna('POST', 'comments/' + code, suggestion('', 'At the end.', body().length));
  assert.equal((await act(anna, add, 'accept')).status, 200);
  await until(() => body().endsWith('At the end.'), 'text at the end');
  const cut = await anna('POST', 'comments/' + code, suggestion(' second', ''));
  assert.equal((await act(anna, cut, 'accept')).status, 200);
  await until(() => body().includes('A paragraph.'), 'the word to go');
  assert.equal((await act(anna, cut, 'reopen')).status, 200);
  await until(() => body().includes('A second paragraph.'), 'the word to come back');

  const old = await anna('POST', 'comments/' + code, suggestion('paragraph', 'section'));
  main().delete(body().indexOf('paragraph'), 4);
  await new Promise((r) => setTimeout(r, 200));
  const was = body(),
    r = await act(anna, old, 'accept');
  assert.equal(r.status, 409);
  assert.match(r.error, /changed since/);
  assert.equal(body(), was);
});

test('a supervisor can suggest but not decide; a view-only link can do neither', async () => {
  const c = await bo('POST', 'comments/' + sup, suggestion('sofa', 'x', 0));
  assert.equal(c.status, 200);
  for (const what of ['accept', 'reject', 'reopen'])
    assert.equal((await act(bo, c, what, sup)).status, 403);
  assert.equal((await bo('PUT', `comments/${sup}/${c.id}`, { resolved: true })).status, 400);
  const { viewCode } = await anna('GET', 'doc/' + code);
  assert.ok(viewCode);
  assert.equal((await bo('POST', 'comments/' + viewCode, suggestion('Hello', 'Hi'))).status, 403);
  // whoever suggested it hears what happened
  assert.equal((await act(anna, c, 'reject')).status, 200);
  const notes = (await bo('GET', 'notes')).list;
  assert.ok(notes.some((n) => n.title === 'Anna rejected your suggestion in Test'));
});

test('nonsense is refused, and ordinary comments still work', async () => {
  const send = (sug) => anna('POST', 'comments/' + code, { ...suggestion('Hello', 'Hi'), sug });
  assert.equal((await send({ was: 'same', to: 'same' })).status, 400);
  assert.equal((await send({ was: 'x', to: 'y'.repeat(4001) })).status, 400);
  assert.equal((await send('text')).status, 400);
  assert.equal((await send(undefined)).status, 400); // no suggestion, and no comment either
  const c = await anna('POST', 'comments/' + code, {
    ...suggestion('Hello', 'Hi'),
    sug: undefined,
    text: 'Nice',
  });
  assert.equal(c.status, 200);
  assert.equal(c.sug, undefined);
  assert.equal((await act(anna, c, 'accept')).status, 400);
  assert.equal((await anna('PUT', `comments/${code}/${c.id}`, { resolved: true })).resolved, true);
});
