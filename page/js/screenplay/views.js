/*
 * The panel's views: scenes, characters, places, notes, the outline, the title
 * page and exporting, and the details of the scene you are in.
 */

function spPanelSoon() {
  clearTimeout(spPanelT);
  spPanelT = setTimeout(() => {
    if (!spOn || spView === 'write' || spErr) return;
    const a = document.activeElement;
    if (a && spEl('sppanel').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    spPanelPaint();
  }, 250);
}
const spChip = (n) => `<span class="spchip">${esc(n)}</span>`;
const spField = (l, h) => `<label class="spfield"><span>${l}</span>${h}</label>`;
function spPanelPaint() {
  const p = spEl('sppanel');
  if (!p || !spDoc) return;
  const keep = p.scrollTop;
  p.innerHTML = {
    scenes: spScenesHtml,
    characters: spCharsHtml,
    locations: spPlacesHtml,
    notes: spNotesHtml,
    outline: spOutlineHtml,
    title: spTitleHtml,
    export: spExportHtml,
  }[spView]();
  p.scrollTop = keep;
  if (spEntQ && p.querySelector('.spent')) spEntFilter(spEntQ);
  p.querySelectorAll('img[data-pic]').forEach((im) =>
    lkPicUrl(lkOpen(proj.code), im.dataset.pic)
      .then((u) => {
        if (u) {
          im.src = u;
          im.hidden = false;
        }
      })
      .catch(() => {}),
  );
}
const spRo = (can) => (can ? '' : 'readonly'); // for fields of a script you can only read
// where and when a scene is: "KITCHEN · DAY"
const spWhere = (s) => (s.place ? esc(s.place) + (s.time ? ' · ' + esc(s.time) : '') : '');
// the status and the number of a scene, next to each other
const spSceneFields = (s, can) =>
  `<div class="sprow">` +
  spField('Status', spSelHtml(`data-b="${s.i}" data-f="st"`, spStatusOpts, s.st, !can)) +
  spField(
    'Number',
    `<input data-b="${s.i}" data-f="n" value="${esc(s.n)}" placeholder="${s.num}" ${spRo(can)}>`,
  ) +
  `</div>`;
function spSceneCard(s, page, can) {
  const move = (dir, title, label, icon) =>
    `<button class="spibx" data-a="mv" data-d="${dir}" data-b="${s.i}" title="${title}" ` +
    `aria-label="${label}">${wsIc(icon, 16)}</button>`;
  return (
    `<article class="spcard"><header><b>${esc(s.n || s.num)}. ${esc(s.title)}</b>` +
    `<span class="spdim">page ${page}</span></header>` +
    `<textarea data-b="${s.i}" data-f="syn" placeholder="What changes in this scene?" ` +
    `${spRo(can)}>${esc(s.syn)}</textarea>` +
    spSceneFields(s, can) +
    `<div class="spdim">${spWhere(s)}` +
    `${s.chars.length ? '<br>' + s.chars.map(spChip).join('') : ''}</div>` +
    `<div class="sprow"><button data-a="open" data-b="${s.i}">Open in script</button>` +
    (can
      ? move('up', 'Move up', 'Move scene up', 'moveup') +
        move('dn', 'Move down', 'Move scene down', 'movedn')
      : '') +
    `<span class="spdim">${s.words} words</span></div></article>`
  );
}
function spScenesHtml() {
  const est = FL.estimate(spDoc),
    can = spCan(),
    cards = FL.scenes(spDoc).map((s) => spSceneCard(s, est.pageOf(s.i), can));
  return (
    `<h2>Scenes</h2>` +
    `<p class="spdim">Every scene heading in the script is a scene. Add a summary ` +
    `and a status here; both stay with the scene when you move it.</p>` +
    `<div class="spcards">` +
    (cards.join('') ||
      `<p class="spdim">No scenes yet. ` +
        `Start with a scene heading such as INT. KITCHEN - DAY.</p>`) +
    `</div>`
  );
}
/* characters and locations: one roomy list, the name first, then the facts, then the notes */
let spEntQ = '',
  spEntSort = { characters: 'lines', locations: 'scenes' };
const spHue = (n) => {
  let h = 0;
  for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
function spRanges(a) {
  const v = [...a].filter((x) => x > 0).sort((x, y) => x - y),
    o = [];
  for (let i = 0; i < v.length;) {
    let j = i;
    while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    o.push(j > i + 1 ? v[i] + '–' + v[j] : v.slice(i, j + 1).join(', '));
    i = j + 1;
  }
  return o.join(', ');
}
const spPl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
function spEntTools(kind, sorts) {
  const cur = spEntSort[kind];
  return (
    `<div class="sptools"><label class="spsearch">${wsIc('search', 15)}` +
    `<input type="search" data-q="1" ` +
    `value="${esc(spEntQ)}" placeholder="Filter by name" aria-label="Filter by name" ` +
    `autocomplete="off">` +
    `</label><div class="spseg" role="group" aria-label="Sort">` +
    sorts
      .map(
        ([v, l]) =>
          `<button type="button" data-a="esort" data-k="${kind}" data-s="${v}" ` +
          `class="${cur === v ? 'on' : ''}">${l}</button>`,
      )
      .join('') +
    `</div></div>`
  );
}
function spEntFilter(q) {
  spEntQ = q;
  const t = q.trim().toUpperCase();
  let n = 0;
  document.querySelectorAll('#sppanel .spent').forEach((c) => {
    const h = !!t && !c.dataset.name.includes(t);
    c.hidden = h;
    if (!h) n++;
  });
  const e = document.getElementById('spentnone');
  if (e) e.hidden = n > 0 || !t;
}
// The round picture of a character (or their first letter), which you click to choose one; a place
// has a pin.
function spEntPicture(isPerson, name, rec, can) {
  const hue = `style="--h:${spHue(name)}"`;
  if (!isPerson) return `<span class="spav loc" ${hue}>${wsIc('pin', 17)}</span>`;
  const letter = esc((name.match(/[A-Z0-9]/i) || ['?'])[0].toUpperCase()),
    pic = rec && rec.img ? `<img alt="" data-pic="${esc(rec.img)}" hidden>` : '';
  if (!can) return `<span class="spav" ${hue}>${letter}${pic}</span>`;
  return (
    `<button type="button" class="spav" ${hue} data-a="pic" data-name="${esc(name)}" ` +
    `title="Choose a picture" aria-label="Choose a picture">${letter}${pic}</button>`
  );
}
// the small buttons on the card of a character or place
function spEntButtons(kind, name, rec) {
  const isPerson = kind === 'characters',
    button = (act, data, title, label, icon, cls = '') =>
      `<button type="button" class="spibx${cls}" data-a="${act}" ${data} ` +
      `title="${title}" aria-label="${label}">${wsIc(icon, 15)}</button>`;
  const named = `data-name="${esc(name)}"`,
    canvas = 'Put on the canvas',
    rename = isPerson ? 'Rename (changes every cue)' : 'Rename',
    remove = 'Remove the notes';
  return (
    `<span class="spacts">` +
    (isPerson ? button('tocanvas', named, canvas, canvas, 'board') : '') +
    button('rename', `data-k="${kind}" ${named}`, rename, 'Rename', 'pencil') +
    (rec
      ? button(
          'delrec',
          `data-k="${kind}" data-id="${esc(rec.id)}"`,
          remove,
          remove,
          'trash',
          ' danger',
        )
      : '') +
    `</span>`
  );
}
// what you wrote about a character or place, or a button to start
function spEntNotes(kind, name, rec, can) {
  if (!rec)
    return can
      ? `<div class="spadd"><button type="button" data-a="addrec" data-k="${kind}" ` +
          `data-name="${esc(name)}">${wsIc('plus', 14)}<span>Add details</span></button></div>`
      : '';
  const [label, hint] =
    kind === 'characters'
      ? ['Who they are', 'Age, look, what they want, how they speak…']
      : ['What it is like', 'Look, mood, sounds, practical notes…'];
  const field = (key, name, hint) =>
    spField(
      name,
      `<textarea data-k="${kind}" data-id="${esc(rec.id)}" data-f="${key}" ` +
        `placeholder="${hint}" ${spRo(can)}>${esc(rec[key] || '')}</textarea>`,
    );
  return (
    `<div class="spgrid">${field('desc', label, hint)}` +
    `${field('notes', 'Notes', 'Anything to remember')}</div>`
  );
}
// The card of a character or place. `meta`: the facts under the name; `share`: how much there is of
// it compared to the busiest one (0 to 1, or null); `rec`: what was written about it, if anything.
function spEntCard(kind, name, meta, share, rec, can, more) {
  const isPerson = kind === 'characters';
  return (
    `<article class="spcard spent" data-name="${esc(name)}" style="--h:${spHue(name)}">` +
    `<header>${spEntPicture(isPerson, name, rec, can)}` +
    `<div class="spwho"><b>${esc(name)}</b><span class="spmeta">${meta}</span></div>` +
    `${can ? spEntButtons(kind, name, rec) : ''}</header>` +
    (share != null
      ? `<div class="spshare" title="Share of the busiest ${isPerson ? 'character' : 'place'}">` +
        `<i style="width:${Math.max(3, Math.round(share * 100))}%"></i></div>`
      : '') +
    (more ? `<div class="spmore">${more}</div>` : '') +
    spEntNotes(kind, name, rec, can) +
    `</article>`
  );
}
function spCharsHtml() {
  const cast = FL.cast(spDoc),
    db = spDoc.characters,
    can = spCan(),
    seen = new Set(),
    sort = spEntSort.characters;
  const rows = cast.map((c) => ({
    n: c.name,
    c,
    rec: db.find(
      (r) =>
        String(r.name || '')
          .trim()
          .toUpperCase() === c.name,
    ),
  }));
  for (const c of cast) seen.add(c.name);
  for (const r of db) {
    const nm = String(r.name || '')
      .trim()
      .toUpperCase();
    if (!seen.has(nm)) rows.push({ n: nm || '(unnamed)', c: null, rec: r });
  }
  if (sort === 'az') rows.sort((a, b) => a.n.localeCompare(b.n));
  const mx = Math.max(1, ...cast.map((c) => c.words));
  const cards = rows
    .map(({ n, c, rec }) =>
      spEntCard(
        'characters',
        n,
        c
          ? `<span>` +
              spPl(c.speeches, 'speech').replace('speechs', 'speeches') +
              `</span><span>${c.words.toLocaleString()} words</span><span>` +
              (spRanges(c.scenes)
                ? (c.scenes.size > 1 ? 'Scenes ' : 'Scene ') + spRanges(c.scenes)
                : 'Before the first scene') +
              `</span>`
          : '<span>Not in the script yet</span>',
        c ? c.words / mx : null,
        rec,
        can,
        '',
      ),
    )
    .join('');
  return (
    `<div class="spent-wrap"><div class="sphead"><div><h2>Characters</h2>` +
    `<p class="spdim">` +
    (cast.length ? spPl(cast.length, 'character') + ' in the script. ' : '') +
    `Names come from the character cues. Rename one here to change every cue ` +
    `at once.</p></div>` +
    (can
      ? `<button class="primary spnew" data-a="newrec" data-k="characters">` +
        `${wsIc('plus', 15)}<span>New character</span></button>`
      : '') +
    `</div>` +
    (rows.length > 1
      ? spEntTools('characters', [
          ['lines', 'Most lines'],
          ['az', 'A to Z'],
        ])
      : '') +
    `<div class="spents">` +
    (cards ||
      `<div class="spempty">${wsIc('cast', 28)}<b>No characters yet</b>` +
        `<span>Write a character cue in the script (a name in capitals before some ` +
        `dialogue) and they appear here.</span></div>`) +
    `</div>` +
    `<p id="spentnone" class="spdim" hidden>Nobody matches that name.</p>` +
    `</div>`
  );
}
function spPlacesHtml() {
  const pl = FL.places(spDoc).slice(),
    db = spDoc.locations,
    can = spCan(),
    sort = spEntSort.locations;
  if (sort === 'az') pl.sort((a, b) => a.name.localeCompare(b.name));
  else pl.sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name));
  const mx = Math.max(1, ...pl.map((p) => p.scenes));
  const cards = pl
    .map((p) =>
      spEntCard(
        'locations',
        p.name,
        p.scenes ? `<span>${spPl(p.scenes, 'scene')}</span>` : '<span>Not in the script yet</span>',
        p.scenes ? p.scenes / mx : null,
        db.find(
          (r) =>
            String(r.name || '')
              .trim()
              .toUpperCase() === p.name,
        ),
        can,
        '',
      ),
    )
    .join('');
  return (
    `<div class="spent-wrap"><div class="sphead"><div><h2>Locations</h2>` +
    `<p class="spdim">Places come from the scene headings (INT. KITCHEN - DAY ` +
    `gives KITCHEN).</p></div>` +
    (can
      ? `<button class="primary spnew" data-a="newrec" data-k="locations">` +
        `${wsIc('plus', 15)}<span>New location</span></button>`
      : '') +
    `</div>` +
    (pl.length > 1
      ? spEntTools('locations', [
          ['scenes', 'Most scenes'],
          ['az', 'A to Z'],
        ])
      : '') +
    `<div class="spents">` +
    (cards ||
      `<div class="spempty">${wsIc('pin', 28)}<b>No locations yet</b>` +
        `<span>Start a scene heading such as INT. KITCHEN - DAY and the place appears ` +
        `here.</span></div>`) +
    `</div>` +
    `<p id="spentnone" class="spdim" hidden>Nothing matches that name.</p>` +
    `</div>`
  );
}
function spNoteCard(n, can) {
  const at = (key) => `data-k="notes" data-id="${esc(n.id)}" data-f="${key}"`;
  return (
    `<article class="spcard">` +
    `<input class="spname" ${at('title')} value="${esc(n.title || '')}" ` +
    `placeholder="Title" ${spRo(can)}>` +
    `<input ${at('cat')} value="${esc(n.cat || '')}" ` +
    `placeholder="Category (research, theme, to-do…)" ${spRo(can)}>` +
    `<textarea class="tall" ${at('body')} placeholder="Write here" ${spRo(can)}>` +
    `${esc(n.body || '')}</textarea>` +
    (can
      ? `<div class="sprow"><button class="danger" data-a="delrec" data-k="notes" ` +
        `data-id="${esc(n.id)}">Delete</button></div>`
      : '') +
    `</article>`
  );
}
function spNotesHtml() {
  const can = spCan();
  if (spDoc.settings.notesBoard) return spLinkedNotesHtml();
  return (
    `<h2>Notes</h2>` +
    `<p class="spdim">Research, ideas, themes, to-dos: anything that should stay ` +
    `next to the script.</p>` +
    (can
      ? '<p class="sprow">' +
        '<button class="primary" data-a="newrec" data-k="notes">+ New note</button>' +
        `<button data-a="lklink">${wsIc('board', 15)} Link to the canvas…</button>` +
        '</p>'
      : '') +
    `<div class="spcards">${spDoc.notes.map((n) => spNoteCard(n, can)).join('')}</div>`
  );
}
function spOutlineHtml() {
  const sc = FL.scenes(spDoc),
    est = FL.estimate(spDoc);
  return (
    `<h2>Outline</h2><p class="spdim">Your story at a glance. Click a scene to open it.</p>` +
    `<ol class="spoutline">` +
    sc
      .map(
        (s) =>
          `<li><button data-a="open" data-b="${s.i}"><b>${esc(s.title)}</b>` +
          `<span class="spdim">page ${est.pageOf(s.i)}` +
          `${s.st ? ' · ' + esc(s.st) : ''}</span><span class="spsyn">` +
          esc(s.syn || s.firstAction.slice(0, 160) || '') +
          `</span></button></li>`,
      )
      .join('') +
    `</ol>`
  );
}
function spTitleHtml() {
  const m = spDoc.meta,
    can = spCan(),
    ro = spRo(can);
  const field = (key, label, hint = '') =>
    spField(
      label,
      `<input data-top="meta" data-f="${key}" value="${esc(m[key] || '')}" ` +
        `placeholder="${hint}" ${ro}>`,
    );
  return (
    `<h2>Title page</h2><div class="spcard wide">` +
    spField(
      'Title',
      `<input data-top="title" data-f="title" value="${esc(spDoc.title || '')}" ${ro}>`,
    ) +
    field('credit', 'Credit', 'Written by') +
    field('author', 'Author') +
    field('source', 'Based on', 'Based on the novel…') +
    spField(
      'Contact (bottom left)',
      `<textarea data-top="meta" data-f="contact" placeholder="Name&#10;email&#10;phone" ${ro}>` +
        `${esc(m.contact || '')}</textarea>`,
    ) +
    field('draft', 'Draft (bottom right)', 'First draft') +
    field('date', 'Date') +
    field('copyright', 'Copyright', '© 2026 …') +
    spSettingBox('titlePage', 'Print a title page', spDoc.settings.titlePage !== false, can) +
    `</div>`
  );
}
// a tick box for one of the script's settings
const spSettingBox = (key, label, on, can) =>
  `<label class="spchk"><input type="checkbox" data-top="settings" data-f="${key}" ` +
  `${on ? 'checked' : ''} ${can ? '' : 'disabled'}> ${label}</label>`;
const spSnip = () => `#import "screenplay.typ": screenplay\n#screenplay(json("${spName}"))`;
function spExportHtml() {
  const card = (title, html) =>
    `<article class="spcard"><header><b>${title}</b></header>${html}</article>`;
  return (
    `<h2>Export</h2><div class="spcards">` +
    card('PDF', spExportPdf()) +
    card('Printing', spExportPrinting()) +
    card('Files', spExportFiles()) +
    card('Use it in a Typst report', spExportTypst()) +
    `</div>`
  );
}
const spExportPdf = () =>
  `<p class="spdim">The pages come from Typst: Courier Prime 12 pt, ` +
  `${spDoc.settings.paper === 'a4' ? 'A4' : 'US Letter'}, standard screenplay margins. ` +
  `The preview on the right is the real thing.</p>` +
  `<div class="sprow"><button class="primary" data-a="pdf">Download PDF</button></div>`;
function spExportPrinting() {
  const s = spDoc.settings,
    can = spCan(),
    box = (key, label, on = s[key]) => spSettingBox(key, label, on, can);
  const choice = (key, label, options, value) =>
    spField(label, spSelHtml(`data-top="settings" data-f="${key}"`, options, value, !can));
  const spacing = [
      { v: '2', t: 'Two blank lines' },
      { v: '1', t: 'One blank line' },
    ],
    papers = [
      { v: 'us-letter', t: 'US Letter' },
      { v: 'a4', t: 'A4' },
    ];
  return (
    box('sceneNumbers', 'Scene numbers in both margins') +
    box('boldScenes', 'Bold scene headings') +
    box('more', '(MORE) and (CONT’D) when dialogue continues on the next page') +
    box('contd', '(CONT’D) when the same character speaks again after an action') +
    box('pageNumbers', 'Page numbers') +
    box(
      'highlights',
      'Print highlights (they always show while you write)',
      s.highlights !== false,
    ) +
    `<div class="sprow">` +
    choice(
      'sceneSpacing',
      'Space before a scene heading',
      spacing,
      +s.sceneSpacing === 1 ? '1' : '2',
    ) +
    choice('paper', 'Paper', papers, s.paper === 'a4' ? 'a4' : 'us-letter') +
    `</div>`
  );
}
const spExportFiles = () =>
  `<p class="spdim">The .final file is plain JSON that Typst reads directly. ` +
  `Fountain is the plain-text format many other screenwriting programs use.</p>` +
  `<div class="sprow">` +
  `<button data-a="dlfinal">Download .final</button> ` +
  `<button data-a="dlfountain">Download Fountain</button></div>`;
function spExportTypst() {
  const can = spCan(),
    layout = files.has('screenplay.typ')
      ? 'The layout file <b>screenplay.typ</b> is in this project. ' +
        'You can edit it to change the look.'
      : '<b>screenplay.typ</b> is missing from this project, so the PDF cannot be built.' +
        (can ? ' <button data-a="addlib">Add it</button>' : '');
  return (
    `<p class="spdim">Add these two lines to any Typst file in this project. ` +
    `The pages of the screenplay are inserted right there.</p>` +
    `<textarea class="mono" readonly rows="2" data-sel>${esc(spSnip())}</textarea>` +
    `<div class="sprow"><button data-a="copysnip">Copy</button>` +
    `${can ? '<button data-a="addmain">Add to main.typ</button>' : ''}</div>` +
    `<p class="spdim">In a report (for example its appendix), ` +
    `<code>heading: [Manuscript]</code> puts a chapter heading on the title page (or, with ` +
    `<code>title-page: false</code>, on the first page of the script), numbered and in the ` +
    `table of contents: <code>#screenplay(json("/script.final"), title-page: false, ` +
    `heading: [Manuscript])</code></p>` +
    `<p class="spdim">${layout}</p>`
  );
}
// Next to the script: the document you are in (when the binder has any), and the scene.
function spInspPaint() {
  const p = spEl('spinsp');
  if (!p || !spDoc || spView !== 'write') return;
  const at = spCurScene(spCur),
    s = FL.scenes(spDoc).find((x) => x.i === at),
    can = spCan(),
    dc = spCurDoc(),
    inDoc = dc && !dc.virtual;
  const docHtml = inDoc ? spInspDoc(dc, spDoc.blocks[dc.i], can) : '';
  if (!s) {
    p.innerHTML =
      docHtml +
      `<h3>Scene info</h3><p class="spdim">Put the cursor in a scene to see its summary, ` +
      `status and number.</p>`;
    return;
  }
  // not while you type in it, unless it has become about something else
  const about = s.i + '|' + (inDoc ? dc.i : -1),
    field = document.activeElement,
    typing = field && p.contains(field) && field.dataset.f;
  if (typing && p.dataset.b === about) return;
  p.dataset.b = about;
  p.innerHTML =
    docHtml +
    `<h3>Scene ${esc(s.n || s.num)}</h3><b class="spit">${esc(s.title)}</b>` +
    `<textarea data-b="${s.i}" data-f="syn" placeholder="Summary: what changes in this scene?" ` +
    `${spRo(can)}>${esc(s.syn)}</textarea>` +
    spSceneFields(s, can) +
    `<div class="spdim">${s.place ? spWhere(s) + '<br>' : ''}${s.words} words</div>` +
    `<div>${s.chars.map(spChip).join('')}</div>`;
}
function spInspDoc(dc, block, can) {
  const kind = dc.folder ? 'Folder' : 'Document';
  return (
    `<h3>${kind}</h3>` +
    `<input data-b="${dc.i}" data-f="ti" value="${esc(block.ti || '')}" ` +
    `placeholder="Title" ${spRo(can)}>` +
    `<textarea data-b="${dc.i}" data-f="syn" ` +
    `placeholder="Synopsis: what is in this ${kind.toLowerCase()}?" ` +
    `${spRo(can)}>${esc(block.syn || '')}</textarea>` +
    `<div class="spdim">${dc.words.toLocaleString()} words</div>`
  );
}
/* ---- notes linked to a canvas board: the board's notes are the script's notes, so a note
   added in either place shows in both. The link is the script's settings.notesBoard: { ws: the
   workspace's code, b: the board's id }. ---- */
let spCnT = 0;
const spNotesWatch = () => {
  if (spOn && spView === 'notes') spPanelSoon();
};
function spLinkedNotesHtml() {
  const lk = spDoc.settings.notesBoard,
    can = spCan(),
    L = lkOpen(lk.ws);
  L.subs.add(spNotesWatch);
  const head = (t) =>
    `<h2>Notes</h2><p class="spdim">${t}</p>` +
    `<p class="sprow">` +
    (can && t.startsWith('Linked')
      ? `<button class="primary" data-a="lknew">+ New note</button>`
      : '') +
    `<button data-a="lkopen">${wsIc('board', 15)} Open on the canvas</button>` +
    (can ? `<button data-a="lkunlink">Unlink</button>` : '') +
    `</p>`;
  if (!L.synced) {
    L.ready.then(spNotesWatch);
    return head('Loading the notes from the canvas…');
  }
  const t = lkCard(L, lk.b);
  if (!t) return head('The linked board is no longer on the canvas.');
  const kind = lkKind(t),
    notes = lkNotesIn(L, lk.b);
  return (
    head(
      `Linked to the canvas ${kind} <b>${esc(t.label || kind[0].toUpperCase() + kind.slice(1))}` +
        `</b>: a note added here or in the ${kind} shows in both places.`,
    ) +
    `<div class="spcards">` +
    (notes
      .map(
        (n) =>
          `<article class="spcard"><textarea class="tall" data-cn="${esc(n.id)}" ` +
          `placeholder="Write here" ${can ? '' : 'readonly'}>${esc(n.text || '')}</textarea>` +
          (can
            ? `<div class="sprow"><button class="danger" data-a="lkdel" data-id="${esc(n.id)}">` +
              `Delete</button></div>`
            : '') +
          `</article>`,
      )
      .join('') || `<p class="spdim">No notes on the board yet.</p>`) +
    `</div>`
  );
}
// Links the notes to a board of the canvas (a new one, or one that is there). Notes already in the
// script move onto the board.
async function spLinkBoard(anchor) {
  let L;
  try {
    L = lkOpen(await lkWsCode());
  } catch (x) {
    toast(x.message || 'The canvas could not be reached');
    return;
  }
  if (!(await lkReady(L))) {
    toast('The canvas could not be reached');
    return;
  }
  const boards = [...lkCards(L).entries()]
    .filter(([, m]) => m.get('type') === 'board')
    .map(([id, m]) => ({ id, label: m.get('label') || 'Board' }))
    .sort((a, b) => a.label.localeCompare(b.label));
  // groups and columns, with the board they are on
  const all = lkAll(L),
    where = (c) =>
      c.bd ? 'On ' + ((all.find((b) => b.id === c.bd) || {}).label || 'a board') : '',
    groups = all
      .filter((c) => c.type === 'group')
      .map((c) => ({ id: c.id, label: c.label || (c.col ? 'Column' : 'Group'), c }))
      .sort((a, b) => a.label.localeCompare(b.label));
  const title = 'Notes: ' + (spDoc.title || spName.replace(/\.final$/i, ''));
  const v = await wsMenu(
    anchor,
    [
      { v: '__new', t: 'A new board', sub: title, ic: 'plus' },
      ...(boards.length ? [{ sep: 1 }, { hdr: 1, t: 'Boards on the canvas' }] : []),
      ...boards.map((b) => ({ v: b.id, t: b.label, ic: 'board' })),
      ...(groups.length ? [{ sep: 1 }, { hdr: 1, t: 'Groups and columns' }] : []),
      ...groups.map((g) => ({
        v: g.id,
        t: g.label,
        sub: [g.c.col ? 'Column' : 'Group', where(g.c)].filter(Boolean).join(' · '),
        ic: 'group',
      })),
    ],
    { w: 300, search: boards.length + groups.length > 8 },
  );
  if (!v) return;
  const n = spDoc.notes.length;
  if (
    n &&
    !(await askConfirm(
      'Link the notes to the canvas?',
      `The script's ${n === 1 ? 'note moves' : n + ' notes move'} onto the canvas, and from ` +
        `then on the notes are the ones there.`,
      { ok: 'Move and link' },
    ))
  )
    return;
  const bid =
    v === '__new'
      ? lkCardAdd(
          L,
          Object.assign(lkTopSpot(L), {
            type: 'board',
            label: title.slice(0, 80),
            color: '6',
            width: 84,
            height: 96,
            z: Date.now() % 1e9,
          }),
        )
      : v;
  spDoc.notes.forEach((nt, i) =>
    lkPutNote(
      L,
      bid,
      (nt.title ? '# ' + nt.title + '\n' : '') +
        (nt.cat ? '_' + nt.cat + '_\n' : '') +
        (nt.body || ''),
      i,
    ),
  );
  spTx(() => {
    for (let i = spDoc.notes.length - 1; i >= 0; i--) spRDel('notes', i);
    spTopSet('settings', Object.assign({}, spDoc.settings, { notesBoard: { ws: L.code, b: bid } }));
  });
  spPanelPaint();
  toast('The notes are linked to the canvas');
}
async function spLinkAct(a, b) {
  const lk = spDoc.settings.notesBoard;
  if (a === 'lklink') return spLinkBoard(b);
  if (!lk) return;
  const L = lkOpen(lk.ws);
  if (a === 'lkopen') {
    cvWantBoard = lk.b;
    wsWant = 'canvas';
    openProject(lk.ws).catch((x) => toast(x.message || 'The canvas could not be opened'));
  } else if (a === 'lknew') {
    const id = lkPutNote(L, lk.b, '');
    spPanelPaint();
    const ta = spEl('sppanel').querySelector(`[data-cn="${id}"]`);
    if (ta) ta.focus();
  } else if (a === 'lkdel') {
    if (
      await askConfirm('Delete this note?', 'It is taken off the canvas too.', {
        ok: 'Delete',
        danger: true,
      })
    ) {
      lkCardDel(L, b.dataset.id);
      spPanelPaint();
    }
  } else if (a === 'lkunlink') {
    if (
      !(await askConfirm(
        'Unlink the notes?',
        'The notes stay on the canvas. The script starts with no notes of its own.',
        { ok: 'Unlink' },
      ))
    )
      return;
    const s = Object.assign({}, spDoc.settings);
    delete s.notesBoard;
    spTx(() => spTopSet('settings', s));
    spPanelPaint();
  }
}
function spPanelInput(t, commit) {
  if (t.dataset && t.dataset.q != null) {
    spEntFilter(t.value);
    return;
  }
  if (!spCan() || !spDoc) return;
  if (t.dataset && t.dataset.cn && spDoc.settings.notesBoard) {
    // a linked note: saved on the board shortly after typing stops
    const L = lkOpen(spDoc.settings.notesBoard.ws),
      id = t.dataset.cn,
      val = t.value;
    clearTimeout(spCnT);
    if (commit) lkCardSet(L, id, { text: val });
    else spCnT = setTimeout(() => lkCardSet(L, id, { text: val }), 400);
    return;
  }
  const f = t.dataset.f;
  if (!f) return;
  const val = t.type === 'checkbox' ? t.checked : t.value;
  if (t.dataset.b != null) {
    const i = +t.dataset.b,
      b = spDoc.blocks[i];
    if (!b || (b.t !== 'scene' && b.t !== 'doc')) return;
    const o = Object.assign({}, b);
    if (val) o[f] = val;
    else delete o[f];
    spTx(() => spBSet(i, o));
    const el = spDom.children[i];
    if (el && b.t === 'doc') {
      spPaint(el, o, i);
      spBinderPaint();
    } else if (el) {
      el._s = FL.blockLine(o);
      if (f === 'n') {
        if (o.n) el.dataset.n = o.n;
        else delete el.dataset.n;
      }
    }
    spSoon(false, true);
    return;
  }
  if (t.dataset.k) {
    const k = t.dataset.k,
      i = spDoc[k].findIndex((r) => r.id === t.dataset.id);
    if (i < 0) return;
    spTx(() => spRSet(k, i, Object.assign({}, spDoc[k][i], { [f]: val })));
    return;
  }
  const top = t.dataset.top;
  if (top === 'title') {
    spTx(() => spTopSet('title', val));
    return;
  }
  if (top === 'meta') {
    spTx(() => spTopSet('meta', Object.assign({}, spDoc.meta, { [f]: val })));
    return;
  }
  if (top === 'settings') {
    if (!commit && t.type !== 'checkbox') return;
    const v = f === 'sceneSpacing' ? +val : val;
    spTx(() => spTopSet('settings', Object.assign({}, spDoc.settings, { [f]: v })));
    spSheetClasses();
    if (spView === 'export') spPanelSoon();
  }
}
function spDownload(name, text, type) {
  const a = document.createElement('a'),
    u = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
const spBase = () =>
  (spName || 'script')
    .split('/')
    .pop()
    .replace(/\.final$/i, '');
function spEnsureLib() {
  if (!spCan() || !files) return false;
  if (files.has('screenplay.typ')) {
    const cur = files.get('screenplay.typ').toString(),
      m = /final-lib (\d+)/.exec(cur),
      nv = +(/final-lib (\d+)/.exec(SP_LIB) || [0, 0])[1];
    if (m && +m[1] < nv) {
      ydoc.transact(() => {
        if (!files.has('screenplay-old.typ')) files.set('screenplay-old.typ', new Y.Text(cur));
        const t = files.get('screenplay.typ');
        t.delete(0, t.length);
        t.insert(0, SP_LIB);
      });
      toast(
        'Updated screenplay.typ to the newest layout. Your previous copy is kept as screenplay-old.typ',
      );
      return true;
    }
    return false;
  }
  files.set('screenplay.typ', new Y.Text(SP_LIB));
  toast('Added screenplay.typ: the layout that turns this script into pages');
  return true;
}
/* What the buttons in the panel do, by their data-a. `b`: the button, with in its data-:
   b: a block of the script, k: a kind of record (characters, locations or notes), id: a record,
   name: a character or location. */
const SP_ACTS = {
  open: (b) => spGoto(+b.dataset.b, 0),
  mv: (b) => spMoveScene(+b.dataset.b, b.dataset.d),
  esort(b) {
    spEntSort[b.dataset.k] = b.dataset.s;
    spPanelPaint();
  },
  pdf() {
    const x = document.querySelector('#dlmenu [data-dl=pdf]');
    if (x) x.click();
  },
  dlfinal: () => spDownload(spBase() + '.final', spYT.toString(), 'application/json'),
  dlfountain: () => spDownload(spBase() + '.fountain', FL.toFountain(spDoc), 'text/plain'),
  async copysnip() {
    try {
      await navigator.clipboard.writeText(spSnip());
      toast('Copied');
    } catch {
      toast('Select the text and copy it');
    }
  },
  addlib() {
    spEnsureLib();
    spPanelPaint();
  },
  // prints the screenplay in the main file
  addmain() {
    const m = files.get(mainName());
    if (!m) return toast('There is no main file');
    if (/screenplay\s*\(/.test(m.toString()))
      return toast('main.typ already uses the screenplay');
    spEnsureLib();
    m.insert(m.length, '\n' + spSnip() + '\n');
    toast('Added to ' + mainName());
  },
};
// the same, only for who can edit
const SP_EDIT_ACTS = {
  pic: (b) => spCharPic(b),
  tocanvas: (b) => spToCanvas(b.dataset.name),
  async newrec({ dataset: { k } }) {
    const note = k === 'notes',
      what = note ? 'note' : k === 'characters' ? 'character' : 'location';
    const nm = await askText('New ' + what, { placeholder: note ? 'Title' : 'Name', ok: 'Add' });
    if (!nm) return;
    spAddRec(
      k,
      note
        ? { id: FL.uid(), title: nm, cat: '', body: '' }
        : { id: FL.uid(), name: nm.trim().toUpperCase(), desc: '', notes: '' },
    );
  },
  addrec: (b) =>
    spAddRec(b.dataset.k, { id: FL.uid(), name: b.dataset.name, desc: '', notes: '' }),
  async delrec({ dataset: { k, id } }) {
    const i = spDoc[k].findIndex((r) => r.id === id),
      note = k === 'notes';
    if (i < 0) return;
    const sure = await askConfirm(
      note ? 'Delete this note?' : 'Remove these notes?',
      note
        ? 'It is deleted for everyone.'
        : 'The notes are removed. The name stays in the script.',
      { ok: note ? 'Delete' : 'Remove', danger: true },
    );
    if (!sure) return;
    spTx(() => spRDel(k, i));
    spPanelPaint();
  },
  async rename({ dataset: { k, name: old } }) {
    const who = k === 'characters',
      nm = await askText(who ? 'Rename character' : 'Rename location', {
        value: old,
        ok: 'Rename',
        label: `Every ${who ? 'character cue' : 'scene heading'} that uses “${old}” is changed.`,
      });
    if (!nm || nm.trim().toUpperCase() === old) return;
    spRename(k, old, nm.trim().toUpperCase());
    spPanelPaint();
  },
};
function spAddRec(k, rec) {
  spTx(() => spRIns(k, spDoc[k].length, rec));
  spPanelPaint();
}
// a .final file that cannot be read: puts back what could be saved of it
function spRepair() {
  if (!spFix || !spCan()) return;
  spYT.doc.transact(() => {
    spYT.delete(0, spYT.length);
    spYT.insert(0, FL.stringify(spFix));
  }, SP_ORI);
  spRemote();
}
async function spPanelAct(b) {
  const a = b.dataset.a;
  if (a === 'raw') return spSetRaw(true);
  if (a === 'repair') return spRepair();
  if (!spDoc) return;
  if (a.startsWith('lk')) {
    if (a === 'lkopen' || spCan()) spLinkAct(a, b);
  } else if (SP_ACTS[a]) await SP_ACTS[a](b);
  else if (SP_EDIT_ACTS[a] && spCan()) await SP_EDIT_ACTS[a](b);
}
// The record of character `name`, made when it has none yet (a character only in the script).
function spCharRec(name) {
  const nm = String(name).trim().toUpperCase();
  let rec = spDoc.characters.find(
    (r) =>
      String(r.name || '')
        .trim()
        .toUpperCase() === nm,
  );
  if (!rec) {
    rec = { id: FL.uid(), name: nm, desc: '', notes: '' };
    spTx(() => spRIns('characters', spDoc.characters.length, rec));
  }
  return rec;
}
// the menu on a character's picture: choose one, or take it away
async function spCharPic(b) {
  const name = b.dataset.name,
    has = spDoc.characters.find(
      (r) =>
        String(r.name || '')
          .trim()
          .toUpperCase() === name,
    );
  const v = await wsMenu(b, [
    { v: 'pick', t: has && has.img ? 'Change the picture…' : 'Choose a picture…', ic: 'image' },
    ...(has && has.img ? [{ v: 'rm', t: 'Remove the picture', ic: 'trash', danger: true }] : []),
  ]);
  if (!v) return;
  const img = v === 'rm' ? null : await lkPickPic(lkOpen(proj.code));
  if (v === 'pick' && !img) return;
  const rec = spCharRec(name),
    i = spDoc.characters.findIndex((r) => r.id === rec.id),
    nu = Object.assign({}, spDoc.characters[i]);
  if (img) nu.img = img;
  else delete nu.img;
  spTx(() => spRSet('characters', i, nu));
  spPanelPaint();
}
// Puts character `name` on the canvas of this project's team (or your own), to the right of what
// is there. The card shows the character live from this script.
async function spToCanvas(name) {
  const file = spName,
    rec = spCharRec(name);
  let L;
  try {
    L = lkOpen(await lkWsCode());
  } catch (x) {
    toast(x.message || 'The canvas could not be reached');
    return;
  }
  if (!(await lkReady(L))) {
    toast('The canvas could not be reached');
    return;
  }
  const cards = L.doc.getMap('wsCards'),
    all = [...cards.values()].map((m) => m.toJSON());
  if (
    all.some(
      (c) => c.type === 'char' && codeIs(proj, c.proj) && c.file === file && c.rid === rec.id,
    )
  ) {
    toast(name + ' is already on the canvas');
    return;
  }
  const top = all.filter((c) => !c.bd),
    x = top.length ? Math.max(...top.map((c) => (c.x || 0) + (c.width || 240))) + 48 : 0,
    y = top.length ? Math.min(...top.map((c) => c.y || 0)) : 0,
    m = new Y.Map();
  const f = { type: 'char', proj: proj.code, file, rid: rec.id, name, x: Math.round(x / 8) * 8, y };
  Object.assign(f, { width: 320, height: 176, z: Date.now() % 1e9 });
  L.doc.transact(() => {
    for (const k in f) m.set(k, f[k]);
    cards.set(wsId(), m);
  });
  toast(name + ' is on the canvas');
}
function spRename(k, old, nu) {
  const re = new RegExp(spReEsc(old), 'gi'),
    bl = spDoc.blocks,
    recs = [];
  spTx(() => {
    bl.forEach((b, i) => {
      if (k === 'characters' && b.t === 'character' && FL.baseName(b.x) === old)
        spBSet(i, Object.assign({}, b, { x: b.x.replace(re, nu) }));
      if (k === 'locations' && b.t === 'scene' && FL.parseHeading(b.x).place === old)
        spBSet(i, Object.assign({}, b, { x: b.x.replace(re, nu) }));
    });
    const di = spDoc[k].findIndex(
      (r) =>
        String(r.name || '')
          .trim()
          .toUpperCase() === old,
    );
    if (di >= 0) spRSet(k, di, Object.assign({}, spDoc[k][di], { name: nu }));
  });
  spRenderAll();
  spSoon();
}
