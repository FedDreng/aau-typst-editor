// The Sources tab: reading .bib files, and putting sources into a project.

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');

const { find, readQuery } = require('../server/lookup.js');
const B = require('../src/biblib.js');
const { openProject, startServer } = require('./helper.js');

const ZOTERO = String.raw`
@string{jpe = "Journal of Problem Education"}
@article{noergaard_group_2021,
	title = {Group {Work} in {PBL}: a {Study}},
	volume = {12},
	url = {https://doi.org/10.1000/ABC.1},
	doi = {10.1000/abc.1},
	journal = jpe,
	author = {N{\o}rgaard, S{\o}ren and M{\"u}ller, Anna and Garc{\'i}a, Jos\'e},
	month = jan,
	year = {2021},
	pages = {12--34},
	file = {Full Text:/Users/somebody/Zotero/storage/X/paper.pdf:application/pdf},
	abstract = {Long, with a brace \{ or two \}},
}

@comment{ignored, title = {no}}
@book(plan1999, title = "Planning {"}quoted{"} work", year = 1999, publisher = "A" # " and " # "B")
@online{unfinished, title = {Still being typed
`;

test('reads what Zotero and people write', () => {
  const [a, b, c, ...rest] = B.parse(ZOTERO);
  assert.equal(rest.length, 0);
  assert.equal(a.key, 'noergaard_group_2021');
  assert.equal(a.f.journal, 'Journal of Problem Education');
  assert.equal(B.plain(a.f.author), 'Nørgaard, Søren and Müller, Anna and García, José');
  assert.equal(B.plain(a.f.title), 'Group Work in PBL: a Study');
  assert.equal(b.f.year, '1999');
  assert.equal(b.f.publisher, 'A and B');
  assert.equal(B.plain(b.f.title), 'Planning "quoted" work');
  assert.equal(c.key, 'unfinished');
});

test('keeps no paths of somebody’s computer, and writes what it reads', () => {
  const s = B.clean(B.parse(ZOTERO)[0]),
    text = B.entry(s);
  assert.doesNotMatch(text, /Users|abstract/);
  assert.match(text, /month = jan,/);
  assert.match(text, /\{Group \{Work\} in \{PBL\}: a \{Study\}\}/);
  assert.deepEqual(B.clean(B.parse(text)[0]), s);
});

test('text that would break out of its field cannot', () => {
  const evil = { type: 'x}y', key: 'a,b}', f: { title: 'A } @book{z, title={B', year: '20\\' } },
    back = B.parse(B.entry(B.clean(evil)));
  assert.equal(back.length, 1);
  assert.equal(back[0].type, 'misc');
  assert.equal(back[0].f.year, '20');
});

test('knows the same source again', () => {
  const s = (title, year, doi) => ({ title, year, doi });
  assert.ok(B.same(s('A', '1', '10.1/X'), s('B', '2', 'https://doi.org/10.1/x')));
  assert.ok(!B.same(s('Same', '2020', '10.1/x'), s('Same', '2020', '10.1/y')));
  assert.ok(B.same(s('The {Title}!', '2020'), s('the title', '2020', '10.1/x')));
  assert.ok(!B.same(s('Annual report', '2020'), s('Annual report', '2021')));
  assert.ok(!B.same(s('', ''), s('', '')));
});

test('two sources never get the same key', () => {
  const src = (t) => ({ type: 'book', key: 'smith2020', f: { title: t } }),
    r = B.merge('@book{Smith2020, title = {One}}', [src('Two'), src('Three'), src('one')]);
  assert.deepEqual(
    r.keys.map((k) => k.key),
    ['smith2020a', 'smith2020b', 'Smith2020'],
  );
  assert.deepEqual(
    r.keys.map((k) => k.had),
    [false, false, true],
  );
});

test('picks the .bib file that the report prints', () => {
  const typ = '#bibliography("lists/used.bib", style: "apa")';
  const at = (o, taken) => B.target(o, taken);
  assert.deepEqual(at({ 'main.typ': typ, 'sources.bib': '', 'lists/used.bib': '' }), {
    file: 'lists/used.bib',
    listed: true,
  });
  assert.deepEqual(at({ 'main.typ': '', 'old.bib': '' }), { file: 'old.bib', listed: false });
  assert.deepEqual(at({ 'main.typ': '#bibliography("sources.bib")' }), {
    file: 'sources.bib',
    listed: true,
  });
  assert.equal(at({ 'main.typ': '' }, (n) => n === 'sources.bib').file, 'sources-2.bib');
});

/* ---- the server ---- */
let srv, anna, bo, team, code, p;
before(async () => {
  srv = await startServer();
  anna = await srv.person('Anna');
  bo = await srv.person('Bo');
  team = (await anna('POST', 'team', { name: 'Group' })).code;
  code = (await anna('POST', 'doc', { title: 'Report', team })).code;
  p = await openProject(srv, code, anna.token);
});
after(async () => {
  if (p) p.close();
  await srv.stop();
});

const paper = B.clean(B.parse(ZOTERO)[0]);

test('adds a source once, and says where it is used', async () => {
  const files = p.doc.getMap('files'),
    main = files.get('main.typ');
  main.insert(0, 'As @noergaard_group_2021 say. See #cite(<noergaard_group_2021>).\n');
  await new Promise((r) => setTimeout(r, 200));
  const r = await anna('POST', 'sources/' + code, { list: [paper] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.keys, [{ key: 'noergaard_group_2021', had: false }]);
  const again = await anna('POST', 'sources/' + code, { list: [paper] });
  assert.equal(again.keys[0].had, true);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(B.parse(files.get(r.file).toString()).filter((e) => B.same(e.f, paper.f)).length, 1);
  const o = await anna('GET', 'sources?team=' + team),
    ref = o.projects[0].refs.find((e) => e.key === 'noergaard_group_2021');
  assert.equal(ref.cites, 2);
  assert.equal(ref.f.doi, '10.1000/abc.1');
  assert.match((await anna('GET', 'sources/' + code)).text, /noergaard_group_2021/);
});

test('only the people of the project', async () => {
  assert.equal((await bo('GET', 'sources?team=' + team)).status, 403);
  assert.equal((await bo('GET', 'sources')).projects.length, 0);
  const { viewCode } = await anna('GET', 'doc/' + code);
  assert.ok(viewCode);
  assert.equal((await bo('POST', 'sources/' + viewCode, { list: [paper] })).status, 403);
  assert.equal((await srv.nobody('GET', 'sources/' + code)).status, 401);
  for (const list of [undefined, [], 'x', Array(301).fill(paper)])
    assert.equal((await anna('POST', 'sources/' + code, { list })).status, 400);
  assert.equal((await anna('POST', 'sources/' + code, { list: [null, 3, {}] })).status, 200);
});

/* ---- finding a source (the services are played by `get`) ---- */
const MODS = `<modsCollection>
<mods version="3.0"><titleInfo><title>Kvalitative metoder</title><subTitle>en grundbog</subTitle>
</titleInfo><name type="personal"><namePart>Brinkmann, Svend</namePart><namePart type="date">1975-
</namePart><role><roleTerm type="code">edt</roleTerm></role></name>
<name type="personal"><namePart>Tangg@ård, Lene.</namePart><role><roleTerm>creator</roleTerm></role>
<role><roleTerm>edt</roleTerm></role></name><name type="personal"><namePart>Oversen, Ole</namePart>
<role><roleTerm>trl</roleTerm></role></name><typeOfResource>text</typeOfResource>
<originInfo><publisher>Hans Reitzel</publisher><dateIssued>c2010</dateIssued>
<edition>2. udg.</edition></originInfo><relatedItem><titleInfo><title>A chapter</title></titleInfo>
<name><namePart>Somebody Else</namePart></name></relatedItem></mods>
<mods><titleInfo><title>Kvalitative metoder</title></titleInfo>
<typeOfResource>moving image</typeOfResource></mods></modsCollection>`;
const crossref = (...items) => JSON.stringify({ message: { items } });
// answers by what is in the address; anything else is a service that is down
const fake = (answers) => async (url) => {
  const k = Object.keys(answers).find((x) => url.includes(x));
  if (!k) throw new Error('down');
  return answers[k];
};

test('sees whether somebody typed a title, a DOI, an ISBN or a link', () => {
  const doi = '10.1191/1478088706qp063oa';
  for (const s of [
    doi,
    'doi: ' + doi,
    'https://doi.org/' + doi,
    `https://www.tandfonline.com/doi/full/${doi}?src=recsys`,
    `https://example.org/${encodeURIComponent(doi)}/pdf`,
  ])
    assert.deepEqual(readQuery(s), { doi }, s);
  assert.deepEqual(readQuery('ISBN 978-0-465-05065-9'), { isbn: '9780465050659' });
  assert.deepEqual(readQuery('0-8044-2957-x'), { isbn: '080442957X' });
  assert.deepEqual(readQuery('1984 by Orwell'), { title: '1984 by Orwell' });
  for (const s of ['9780465050658', 'isbn 123', 'https://dr.dk/news', 'ab', '', null])
    assert.ok(readQuery(s).error, String(s));
});

test('finds a book by its ISBN', async () => {
  const q = { isbn: '9788741252551' },
    { list } = await find(q, fake({ libris: MODS, openlibrary: '{"docs":[]}' }));
  assert.deepEqual(list, [
    {
      type: 'book',
      title: 'Kvalitative metoder: en grundbog',
      editor: 'Brinkmann, Svend and Tanggård, Lene',
      year: '2010',
      publisher: 'Hans Reitzel',
      edition: '2',
      isbn: q.isbn,
    },
  ]);
  const none = fake({ libris: '', openlibrary: '{}', crossref: crossref() });
  assert.deepEqual((await find({ isbn: '9780465050659' }, none)).list, []);
});

test('puts the work itself above its reviews, and shows it once', async () => {
  const jenkins = { title: ['Convergence <i>Culture</i>'], author: [{ family: 'Jenkins' }] },
    item = (type, year, more) => ({
      type,
      issued: { 'date-parts': [[year]] },
      ...jenkins,
      ...more,
    }),
    answers = {
      crossref: crossref(
        item('journal-article', 2007, { title: ['Book Review: Convergence Culture'] }),
        item('journal-article', 2001, { title: ['Something &amp; else'] }),
        item('journal', 2006),
        item('book', 2006),
      ),
      openlibrary: JSON.stringify({
        docs: [
          {
            title: 'Convergence Culture',
            author_name: ['Henry Jenkins'],
            first_publish_year: 2006,
          },
        ],
      }),
    }, // (and LIBRIS is down)
    { list } = await find({ title: 'convergence culture jenkins' }, fake(answers));
  assert.deepEqual(
    list.map((x) => [x.type, x.title, x.year]),
    [
      ['book', 'Convergence Culture', '2006'],
      ['article', 'Book Review: Convergence Culture', '2007'],
    ],
  );
  await assert.rejects(find({ title: 'when all are down' }, fake({})));
});

test('searching is only for who is signed in', async () => {
  assert.equal((await srv.nobody('GET', 'cite?q=convergence')).status, 401);
  assert.match((await anna('GET', 'cite?q=ab')).error, /a bit more/);
  assert.match((await anna('GET', 'cite?doi=some+title')).error, /DOI/);
});
