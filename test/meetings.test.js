// The meeting log: the notes of the calendar's meetings as a Typst file in a project.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');

const { FILE, logFile, meetings, toTypst } = require('../server/meeting-log.js');
const { yjs: Y } = require('../vendor/libs.js');
const { openProject, startServer, until } = require('./helper.js');

test('the Markdown of the notes becomes Typst', () => {
  assert.equal(
    toTypst('Hello **you**.\nNext\n- a\n  - b\n- c\n\n1. one\n2) two'),
    'Hello #strong[you];. \\\nNext\n\n- a\n    - b\n- c\n\n1. one\n2. two',
  );
  assert.equal(toTypst('see https://a.dk/x_y.'), 'see #link("https://a.dk/x_y");.');
  assert.equal(toTypst('*i* and _j_ `a"b`'), '#emph[i]; and #emph[j]; #raw("a\\"b");');
  assert.equal(toTypst('# Big'), '#strong[Big]');
});

test('nothing people write can turn into a Typst command', () => {
  assert.equal(toTypst('#eval("x") $a$ @b <c> [d] // e'),
    '\\#eval("x") \\$a\\$ \\@b \\<c\\> \\[d\\] \\/\\/ e');
  assert.equal(toTypst('= no heading\n+ no list'), '\\= no heading \\\n\\+ no list');
  assert.equal(toTypst('**a#b]**'), '#strong[a\\#b\\]];');
  assert.equal(toTypst('2026. was a year'), '2026\\. was a year');
  assert.equal(toTypst('a\u0007b\r\nc'), 'ab \\\nc');
});

const once = { k: 'ev', ek: 'meeting', title: 'Kick-off', start: '2026-01-05T10:00' },
  weekly = {
    ...{ k: 'ev', ek: 'meeting', title: 'Supervision', loc: 'Room 3', desc: 'Standard' },
    ...{ start: '2026-01-06T09:00', end: '2026-01-06T10:00', rr: { f: 'w', d: [1] } },
  };
test('finds the meetings with something written down, each day of a series apart', () => {
  const L = meetings(
    [
      { ...weekly, 'log:2026-01-13': 'Second', 'log:2026-01-06': 'First', 'ag:2026-01-13': 'Own' },
      { ...once, desc: 'Plan', log: 'Said' },
      { ...once, title: 'Later', start: '2026-03-01', desc: 'Only an agenda' },
      { ...once, title: 'Empty', log: '  ' },
      { k: 'ev', ek: 'lecture', title: 'Lecture', start: '2026-01-07', desc: 'Bring a pen' },
      { k: 'task', title: 'Task', log: 'x' },
    ],
    '2026-02-01',
  );
  assert.deepEqual(
    L.map((m) => [m.day, m.title, m.agenda, m.log]),
    [
      ['2026-01-05', 'Kick-off', 'Plan', 'Said'],
      ['2026-01-06', 'Supervision', 'Standard', 'First'],
      ['2026-01-13', 'Supervision', 'Own', 'Second'],
    ],
  );
  const text = logFile([{ ...weekly, 'log:2026-01-06': 'First' }], '2026-02-01');
  assert.match(text, /^== Supervision, #t\[6 January 2026\]\[6\\\. januar 2026\]$/m);
  assert.match(text, /^09:00–10:00, Room 3$/m);
});

let srv, anna, bo, team, ws, w;
before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
  team = (await anna('POST', 'team', { name: 'Group' })).code;
  ws = (await anna('GET', 'ws/' + team)).code;
  w = await openProject(srv, ws, anna.token);
  w.doc.getMap('wsItems').set('m1', new Y.Map(Object.entries({ ...once, log: 'We *agreed*' })));
});
after(async () => {
  if (w) w.close();
  await srv.stop();
});

test('puts the log in a project, and writes it again when it has changed', async () => {
  const { code } = await anna('POST', 'doc', { title: 'Meeting log', team }),
    p = await openProject(srv, code, anna.token),
    files = p.doc.getMap('files'),
    put = () => anna('POST', 'meetings/' + ws, { to: code });
  try {
    // (the note may still be on its way to the server)
    assert.ok(await until(async () => (await put()) && /agreed/.test(files.get(FILE))));
    assert.match(files.get('main.typ').toString(), /#include "meeting-log.typ"/);
    assert.equal((await put()).changed, false);
    const mine = files.get(FILE);
    // (shared text, as the page writes it)
    w.doc.getMap('wsItems').get('m1').set('log', new Y.Text('We decided'));
    assert.ok(await until(async () => (await put()) && /decided/.test(files.get(FILE))));
    assert.equal(files.get(FILE), mine, 'the same text, changed in place');
  } finally {
    p.close();
  }
});

test('leaves a report alone, and a file somebody made', async () => {
  const { code, viewCode } = await anna('POST', 'doc', { title: 'Report', team }),
    p = await openProject(srv, code, anna.token),
    files = p.doc.getMap('files');
  try {
    files.get('main.typ').insert(0, 'Mine\n');
    files.set(FILE, new Y.Text('My own notes'));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await anna('POST', 'meetings/' + ws, { to: code })).status, 409);
    assert.equal(files.get(FILE).toString(), 'My own notes');
    files.delete(FILE);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await anna('POST', 'meetings/' + ws, { to: code })).status, 200);
    assert.match(files.get('main.typ').toString(), /^Mine\n/);
    // others: not the workspace, not with a view code, and no workspace as the target
    assert.equal((await bo('POST', 'meetings/' + ws, { to: code })).status, 404);
    const own = (await bo('GET', 'ws/me')).code;
    assert.equal((await bo('POST', 'meetings/' + own, { to: viewCode })).status, 403);
    assert.equal((await anna('POST', 'meetings/' + ws, { to: ws })).status, 404);
    assert.equal((await anna('POST', 'meetings/' + code, { to: code })).status, 404);
    assert.equal((await srv.nobody('POST', 'meetings/' + ws, { to: code })).status, 401);
  } finally {
    p.close();
  }
});
