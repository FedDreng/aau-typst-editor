// Signing up, logging in and out, and passwords. No email is ever sent: with SMTP_URL=json: the
// server writes the code in its log instead.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { startServer } = require('./helper.js');

const PW = 'a good password',
  NEW = 'a better password';
let srv;
before(async () => (srv = await startServer({ REQUIRE_VERIFY: '1', SMTP_URL: 'json:' })));
after(() => srv && srv.stop());

const post = (url, body) => srv.nobody('POST', url, body);
const login = (email, password = PW) => post('login', { email, password });
const works = async (token) => (await srv.as(token)('GET', 'me')).status === 200;
// the last code that was "sent" to this address
const codeFor = (email) =>
  srv
    .log()
    .split('\n')
    .filter((l) => l.startsWith(`[mail json] to ${email} code `))
    .pop()
    .slice(-6);
const wrong = (code) => (code === '000000' ? '111111' : '000000');
async function signUp(name) {
  const email = name + '@example.com';
  await post('register', { email, name, password: PW });
  const r = await post('verify', { email, code: codeFor(email) });
  assert.equal(r.status, 200, r.error);
  return { email, token: r.token };
}

test('signing up needs the code from the email', async () => {
  const email = 'anna@example.com',
    r = await post('register', { email, name: 'Anna', password: PW });
  assert.deepEqual([r.status, r.verify, r.token], [200, true, undefined]);
  assert.equal((await login(email)).status, 401, 'no account before the code');
  const code = codeFor(email);
  assert.equal((await post('verify', { email, code: wrong(code) })).status, 400);
  assert.equal((await login(email)).status, 401, 'a wrong code makes no account');
  const v = await post('verify', { email, code });
  assert.equal(v.status, 200);
  assert.equal((await srv.as(v.token)('GET', 'me')).name, 'Anna');
  assert.equal((await post('verify', { email, code })).status, 400, 'a code works once');
});

test('a code cannot be guessed: five tries', async () => {
  const email = 'guess@example.com';
  await post('register', { email, name: 'Guess', password: PW });
  const code = codeFor(email);
  for (let i = 0; i < 5; i++)
    assert.equal((await post('verify', { email, code: wrong(code) })).status, 400);
  assert.equal((await post('verify', { email, code })).status, 429);
  assert.equal((await post('verify', { email, code })).status, 400);
  assert.equal((await login(email)).status, 401);
});

test('refuses a bad sign-up', async () => {
  const ok = { email: 'new@example.com', name: 'New', password: PW };
  for (const bad of [
    { email: 'not an email' },
    { name: '  ' },
    { password: 'short' },
    { email: 'ANNA@example.com' }, // has an account
  ])
    assert.equal((await post('register', { ...ok, ...bad })).status, 400, JSON.stringify(bad));
});

test('logging in: the right password, and nothing else', async () => {
  const { email } = await signUp('bo');
  assert.equal((await login(email)).status, 200);
  assert.equal((await login(' BO@Example.com ')).status, 200, 'capitals and spaces do not matter');
  const bad = await login(email, PW + '!'),
    none = await login('nobody@example.com');
  assert.deepEqual([bad.status, bad.token], [401, undefined]);
  // the same answer, so nobody can find out who has an account
  assert.deepEqual(none, bad);
});

test('many wrong passwords: that account has to wait', async () => {
  const { email } = await signUp('carl');
  for (let i = 0; i < 8; i++) assert.equal((await login(email, 'wrong ' + i)).status, 401);
  assert.equal((await login(email)).status, 429);
  assert.equal((await login('anna@example.com')).status, 200, 'others can still log in');
});

test('without a login there is nothing to see', async () => {
  const urls = 'me dash home mine search?q=text notes chat trash words'.split(' ');
  for (const url of urls)
    assert.equal((await srv.nobody('GET', url)).status, 401, url);
  assert.equal(await works('made-up-token'), false);
});

test('logging out ends this login, not the one on another device', async () => {
  const a = await signUp('dina'),
    b = await login(a.email);
  await srv.as(a.token)('POST', 'logout');
  assert.deepEqual([await works(a.token), await works(b.token)], [false, true]);
});

test('a new password signs the other devices out', async () => {
  const a = await signUp('emil'),
    b = await login(a.email),
    change = (current, password) => srv.as(a.token)('PUT', 'password', { current, password });
  assert.equal((await change('not it', NEW)).status, 400);
  assert.equal((await change(PW, 'short')).status, 400);
  assert.equal(await works(b.token), true, 'nothing happened yet');
  assert.equal((await change(PW, NEW)).status, 200);
  assert.deepEqual([await works(a.token), await works(b.token)], [true, false]);
  assert.equal((await login(a.email)).status, 401);
  assert.equal((await login(a.email, NEW)).status, 200);
});

test('a forgotten password: a code by email, then every device is signed out', async () => {
  const { email, token } = await signUp('freja');
  const known = await post('reset', { email }),
    unknown = await post('reset', { email: 'nobody@example.com' });
  assert.deepEqual(unknown, known, 'does not tell who has an account');
  const code = codeFor(email),
    confirm = (c, password = NEW) => post('reset/confirm', { email, code: c, password });
  assert.equal((await confirm(wrong(code))).status, 400);
  assert.equal((await login(email)).status, 200, 'the old one works until the code is used');
  const r = await confirm(code);
  assert.equal(r.status, 200);
  assert.deepEqual([await works(r.token), await works(token)], [true, false]);
  assert.equal((await login(email)).status, 401);
  assert.equal((await login(email, NEW)).status, 200);
  assert.equal((await confirm(code, PW)).status, 400, 'a code works once');
});

test('you stay logged in when the server restarts, and no secret is in its files', async () => {
  const { email, token } = await signUp('gry');
  await srv.restart();
  assert.equal(await works(token), true);
  assert.equal((await login(email)).status, 200);
  const data = fs.readFileSync(path.join(srv.dir, 'data.json'), 'utf8');
  assert.ok(data.includes(email));
  assert.ok(!data.includes(token) && !data.includes(PW));
});

test('only student mails, when the server is set up for that', async () => {
  const s = await startServer({ ALLOWED_DOMAIN: 'student.aau.dk' });
  try {
    const status = async (email) =>
      (await s.nobody('POST', 'register', { email, name: 'Test', password: PW })).status;
    assert.equal(await status('test26@student.aau.dk'), 200);
    for (const bad of [
      'test26@example.com',
      'test26@student.aau.dk.example.com',
      'test26@notstudent.aau.dk',
      'test@student.aau.dk',
    ])
      assert.equal(await status(bad), 400, bad);
  } finally {
    await s.stop();
  }
});
