// The words somebody added to the spell checker: on the account, and the same in every browser.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { startServer } = require('./helper.js');

const CODE = fs.readFileSync(path.join(__dirname, '../page/js/app/own-words.js'), 'utf8');

let srv;
before(async () => (srv = await startServer()));
after(() => srv.stop());

// A browser with the page's own code. `kept`: its localStorage.
function browser(kept = {}) {
  const store = { get: (k) => kept[k] ?? null, set: (k, v) => (kept[k] = v) },
    page = new Function(
      ...['store', 'net', 'addEventListener'],
      `let me = null, view = null, C;
       const api = (...a) => net.ask(...a);
       ${CODE}
       return {
         add: addPersonal, clear: clearPersonal, remove: removePersonal,
         words: () => [...personalDict()],
         start: (email) => { me = { email }; return syncWords(); },
         idle: async () => { while (wordsBusy) await new Promise((r) => setTimeout(r, 5)); },
       };`,
    ),
    net = {},
    b = page(store, net, () => {});
  return {
    ...b,
    kept,
    async open(person, email) {
      net.ask = async (...a) => {
        const r = await person(...a);
        if (r.status !== 200) throw new Error(r.error);
        return r;
      };
      await b.start(email);
      await b.idle();
    },
    offline() {
      net.ask = async () => {
        throw new Error('no internet');
      };
    },
  };
}

test('the account keeps the words, and only words', async () => {
  const anna = await srv.person('Anna'),
    bo = await srv.person('Bo');
  assert.deepEqual((await anna('GET', 'words')).words, []);
  const add = ['Foucault', 'læringsmål', 'two words', '', 7, null, 'x'.repeat(61), 'a\u0000b'];
  assert.deepEqual((await anna('POST', 'words', { add })).words, ['Foucault', 'læringsmål']);
  const r = await anna('POST', 'words', { add: ['Kvale'], del: ['Foucault', 'not there'] });
  assert.deepEqual(r.words, ['læringsmål', 'Kvale']);
  assert.deepEqual((await anna('POST', 'words', { add: 'x', del: {} })).words, r.words);
  assert.deepEqual((await bo('GET', 'words')).words, []);
  const many = Array.from({ length: 2000 }, (_, i) => 'w' + i);
  assert.equal((await anna('POST', 'words', { add: many })).words.length, 2000);
  await srv.restart();
  assert.equal((await anna('GET', 'words')).words.length, 2000);
});

test('the same words in every browser', async () => {
  const carl = await srv.person('Carl'),
    // words from before they were on the account, in two browsers
    home = browser({ 'aau:dict': '["Kvale","Lave"]' }),
    school = browser({ 'aau:dict': '["Wenger"]' });
  await home.open(carl, 'carl');
  await school.open(carl, 'carl');
  assert.deepEqual(school.words(), ['Kvale', 'Lave', 'Wenger']);
  // removed in one: it does not come back from the other
  school.remove('Lave');
  await school.idle();
  await home.open(carl, 'carl');
  assert.deepEqual(home.words(), ['Kvale', 'Wenger']);
  // without internet it works as well, and is sent later
  home.offline();
  home.add('Goffman');
  home.remove('Kvale');
  await home.idle();
  assert.deepEqual(home.words(), ['Wenger', 'Goffman']);
  const again = browser(home.kept);
  await again.open(carl, 'carl');
  // several at once, while the first is on its way
  for (const w of ['one', 'two', 'three']) again.add(w);
  await again.idle();
  await school.open(carl, 'carl');
  assert.deepEqual(school.words(), ['Wenger', 'Goffman', 'one', 'two', 'three']);
  school.clear();
  await school.idle();
  await again.open(carl, 'carl');
  assert.deepEqual(again.words(), []);
});

test('somebody else on the same computer does not get them', async () => {
  const dina = await srv.person('Dina'),
    emil = await srv.person('Emil'),
    pc = browser();
  await pc.open(dina, 'dina');
  pc.add('Dinas');
  await pc.idle();
  await pc.open(emil, 'emil');
  assert.deepEqual(pc.words(), []);
  assert.deepEqual((await emil('GET', 'words')).words, []);
  await pc.open(dina, 'dina');
  assert.deepEqual(pc.words(), ['Dinas']);
});
