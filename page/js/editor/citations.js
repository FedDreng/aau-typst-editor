/*
 * Citations: putting in @key from the project's .bib file or from the team's
 * Sources (js/workspace/sources.js), and adding a new source.
 */

function bibEntries(text) {
  return BIBLIB.parse(text).map(({ key, type, f }) => ({
    key,
    type,
    author: BIBLIB.plain(f.author || f.editor),
    year: BIBLIB.yearOf(f),
    title: BIBLIB.plain(f.title),
    f,
  }));
}
function allCites() {
  const out = [];
  if (!files) return out;
  files.forEach((t, n) => {
    if (/\.bib$/i.test(n)) {
      for (const e of bibEntries(t.toString())) out.push(Object.assign(e, { file: n }));
    } else if (/\.ya?ml$/i.test(n)) {
      for (const m of t.toString().matchAll(/^([A-Za-z][\w:.-]*):\s*$/gm))
        out.push({ key: m[1], type: '', author: '', year: '', title: '', file: n });
    }
  });
  return out;
}
const shortAuthor = (a) => {
  if (!a) return '';
  const l = a.split(/\s+and\s+/i),
    f = l[0].trim(),
    last = f.includes(',') ? f.split(',')[0].trim() : f.split(/\s+/).pop();
  return last + (l.length > 1 ? ' et al.' : '');
};
const citeDetail = (c) =>
  [shortAuthor(c.author), c.year].filter(Boolean).join(' ') +
    (c.title
      ? (c.author || c.year ? ' - ' : '') +
        (c.title.length > 42 ? c.title.slice(0, 40) + '...' : c.title)
      : '') || 'citation';
const BIB_SKELETON = `@article{key2024,
  author  = {Last, First and Last, First},
  title   = {Title of the work},
  journal = {Journal name},
  year    = {2024},
  volume  = {1},
  pages   = {1--10},
}`;
// The team's Sources (or your own, for a project without a team). Empty when you are not in the
// team, or the workspace does not answer.
async function teamSources() {
  try {
    const L = lkOpen(await lkWsCode());
    if (!(await lkReady(L))) return [];
    return [...L.doc.getMap('wsSrc').entries()].map(([id, m]) => ({ ...m.toJSON(), id }));
  } catch {
    return [];
  }
}
// Puts a source of the team in the open project's .bib file, if it is not there yet. → its key
function useSource(s) {
  const texts = Object.fromEntries([...files.entries()].map(([n, t]) => [n, t.toString()])),
    { file, listed } = BIBLIB.target(texts, (n) => assets.has(n)),
    { text, keys } = BIBLIB.merge(texts[file] || '', [s]);
  if (text) {
    ydoc.transact(() => {
      const t = files.get(file);
      if (t) t.insert(t.length, text);
      else files.set(file, new Y.Text(text));
    });
    toast(`Added to ${file}` + (listed ? '' : `. Print it with #bibliography("${file}")`));
  }
  return keys[0].key;
}
// text of a note, with the letters that mean something in Typst made plain
const typstPlain = (s) =>
  s.replace(/\s+/g, ' ').replace(/[\\#$*_`<>@~[\]]/g, (c) => '\\' + c);

/* ---------- the "Cite a source" window ---------- */

function canCite() {
  const ok = view && /\.typ$/i.test(active || '');
  if (!ok) toast('Open a .typ file to insert a citation');
  return ok;
}
// puts text at the cursor, in place of what is selected
function insertCite(text) {
  const sel = view.state.selection.main;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: text },
    selection: { anchor: sel.from + text.length },
    scrollIntoView: true,
  });
  view.focus();
}
// What matches the search: `list` are the project's own references, `team` the team's sources.
// → { own, more: sources that are not in the project yet, notes: [{ s: source, n: note }] }
function findCites(search, list, team) {
  const q = search.toLowerCase(),
    has = (text) => text.toLowerCase().includes(q),
    found = (s) => has(WSSRC.title(s) + ' ' + WSSRC.byline(s)),
    inProject = (s) => list.some((x) => x.f && BIBLIB.same(x.f, s.f));
  return {
    own: list.filter((x) => has(x.key + ' ' + x.author + ' ' + x.title + ' ' + x.year)),
    more: team.filter((s) => found(s) && !inProject(s)),
    // notes only once you search: they are long
    notes: !q
      ? []
      : team.flatMap((s) =>
          WSSRC.notes(s)
            .filter((n) => found(s) || has(n.t))
            .map((n) => ({ s, n })),
        ),
  };
}
function citeListHtml(search, list, team) {
  const { own, more, notes } = findCites(search, list, team),
    printed = [...files.values()].some(printsBib);
  const row = (data, name, detail) =>
    `<button class="cit" ${data}><span>${name} <small>${esc(detail)}</small></span></button>`;
  const none = list.length
    ? 'Nothing matches your search.'
    : 'No references yet. Add one to get started.';
  return (
    `<b>Cite a source</b><input type="text" id="cq" value="${esc(search)}" ` +
    `placeholder="Search by author, title, year or key" autocomplete="off" spellcheck="false">` +
    `<div class="ppl">` +
    (own
      .map((x) => row(`data-k="${esc(x.key)}"`, `<b>${esc(x.key)}</b>`, citeDetail(x)))
      .join('') || `<p class="mm">${none}</p>`) +
    (more.length ? `<div class="cit-h">From Sources</div>` : '') +
    more
      .slice(0, 50)
      .map((s) =>
        row(`data-s="${esc(s.id)}"`, `<b>${esc(WSSRC.title(s))}</b>`, WSSRC.byline(s)),
      )
      .join('') +
    (notes.length ? `<div class="cit-h">Notes, put in with their citation</div>` : '') +
    notes
      .slice(0, 30)
      .map(({ s, n }) =>
        row(
          `data-s="${esc(s.id)}" data-n="${esc(n.id)}"`,
          esc(n.t.slice(0, 300)),
          [WSSRC.byline(s), WSSRC.pageOf(n)].filter(Boolean).join(', '),
        ),
      )
      .join('') +
    `</div>` +
    (printed
      ? ''
      : `<p class="mm">Your document does not print a reference list yet. ` +
        `<button class="link" data-r="addbib">Add one to main.typ</button></p>`) +
    `<div class="row"><button data-r="new">+ Add a reference</button>` +
    `<button data-r="x">Close</button></div>`
  );
}
const citeAddHtml = (draft, err) =>
  `<b>Add a reference</b>` +
  `<p class="mm">Paste a BibTeX entry (most library sites, Google Scholar and ` +
  `DOI pages offer one under "Cite" or "Export"). It is saved to your bibliography ` +
  `file.</p>` +
  `<textarea id="bibin" rows="9" spellcheck="false" placeholder="@article{key2024, ...}">` +
  `${esc(draft)}</textarea>` +
  (err ? `<p class="mm" style="color:var(--err)">${esc(err)}</p>` : '') +
  `<div class="row"><button data-r="skel">Insert example</button>` +
  `<button data-r="back">Back</button>` +
  `<button class="primary" data-r="add">Add reference</button></div>`;
// Saves pasted BibTeX in the project. → { key: of the first entry }, or { err: what is wrong }
function saveBibtex(draft) {
  const entries = bibEntries(draft),
    known = allCites();
  if (!entries.length)
    return { err: 'No BibTeX entry found. It should start with something like @article{key, ...' };
  const twice = entries.find((e) => known.some((x) => x.key === e.key));
  if (twice)
    return {
      err: `A reference with the key "${twice.key}" already exists. Change the key in your entry.`,
    };
  const bibs = [...files.keys()].filter((n) => /\.bib$/i.test(n)),
    file =
      bibs.find((n) => /^(sources|refs|references|bibliography)\.bib$/i.test(n)) ||
      bibs[0] ||
      'sources.bib';
  ydoc.transact(() => appendBib(file, draft.trim()));
  toast(`Added ${entries.map((e) => e.key).join(', ')} to ${file}`);
  return { key: entries[0].key };
}
// prints the reference list at the end of the main document
function addBibliography() {
  const file = [...files.keys()].find((n) => /\.(bib|ya?ml)$/i.test(n)) || 'sources.bib',
    main = files.get(mainName());
  if (main) main.insert(main.length, `\n#bibliography("${file}")\n`);
  toast(`Added #bibliography("${file}") to main.typ`);
}

function openCite() {
  if (!proj || !files) return Promise.resolve();
  if (!proj.canEdit) {
    toast('This project is view-only');
    return Promise.resolve();
  }
  return modal((c, done) => {
    c.classList.add('wide');
    let search = '',
      adding = false, // the page where you paste BibTeX, instead of the list
      draft = '',
      team = []; // the team's sources
    const on = (name, fn) => {
      const b = c.querySelector(`[data-r=${name}]`);
      if (b) b.onclick = fn;
    };

    const showAdd = (err = '') => {
      adding = true;
      c.innerHTML = citeAddHtml(draft, err);
      const ta = c.querySelector('#bibin');
      ta.focus();
      ta.oninput = () => (draft = ta.value);
      on('skel', () => {
        draft = BIB_SKELETON;
        showAdd();
      });
      on('back', () => showList());
      on('add', () => {
        const { key, err } = saveBibtex(draft);
        if (err) return showAdd(err);
        draft = '';
        search = key;
        showList();
      });
    };

    // `at`: where the cursor goes in the search field (its end, if not given)
    const showList = (at = search.length) => {
      adding = false;
      c.innerHTML = citeListHtml(search, allCites(), team);
      const input = c.querySelector('#cq');
      input.focus();
      input.setSelectionRange(at, at);
      input.oninput = () => {
        search = input.value;
        showList(input.selectionStart);
      };
      input.onkeydown = (e) => {
        const first = c.querySelector('.cit');
        if (e.key !== 'Enter' || !first) return;
        e.preventDefault();
        first.click();
      };
      c.querySelectorAll('.cit').forEach((b) => {
        b.onclick = () => {
          if (canCite()) cite(b.dataset);
          done(true);
        };
      });
      on('new', () => showAdd());
      on('x', () => done(null));
      on('addbib', () => {
        addBibliography();
        showList();
      });
    };

    // k: the key of one of the project's references; or s: a source of the team, with n: a note
    const cite = ({ k, s, n }) => {
      const source = team.find((x) => x.id === s),
        note = source && source[n];
      if (!source) return insertCite('@' + k);
      const page = note ? WSSRC.pageOf(note) : '';
      insertCite(
        (note ? typstPlain(note.t) + ' ' : '') +
          ('@' + useSource(source)) +
          (page ? `[${typstPlain(page)}]` : ''),
      );
    };

    showList();
    teamSources().then((l) => {
      if (!l.length || !c.isConnected) return;
      team = l;
      if (!adding) showList();
    });
  });
}
document.addEventListener('keydown', (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.shiftKey &&
    e.key.toLowerCase() === 'k' &&
    mode === 'editor' &&
    !document.querySelector('.modal')
  ) {
    e.preventDefault();
    openCite().catch((x) => toast(x.message));
  }
});
const projectNames = () => {
  const lab = new Set();
  files.forEach((t) => {
    for (const m of t.toString().matchAll(/<([A-Za-z][\w:.-]*)>/g)) lab.add(m[1]);
  });
  return {
    files: [...files.keys()],
    assets: [...assets.keys()],
    labels: [...lab],
    cites: allCites().map((c) => ({ key: c.key, detail: citeDetail(c) })),
  };
};
