/*
 * Sources: the books, articles and websites a team has found, in one list that
 * every project can take from. The one you choose is beside the list
 * (source-pane.js), with its tags and notes; source-form.js adds new ones.
 * "Add to project" puts a source in that project's .bib file, and each row says
 * whether it is cited there.
 *
 * The list lives in the workspace's document (WSD.srcs), so it is live and can
 * be undone. What other projects have comes from the server (/api/sources).
 * Reading and writing BibTeX is in src/biblib.js.
 */

const WSSRC = (function () {
  const MAX = WSSF.MAX;
  const SORT = [
    ['new', 'Newest first'],
    ['title', 'Title'],
    ['author', 'Author'],
    ['year', 'Year'],
    ['tag', 'By tag'],
  ];
  const SHOW = [
    ['', 'All sources'],
    ['todo', 'Not read yet'],
    ['now', 'Reading now'],
    ['done', 'Read'],
    ['unused', 'Not in a project'],
    ['uncited', 'Not cited yet'],
  ];
  let q = '',
    show = '',
    tag = '',
    inProj = '', // only the sources of this project (its code)
    used = null, // the server's answer: [{ code, title, refs }]
    usedFor = null, // for which team
    usedAt = 0,
    busy = false,
    chosen = '', // the id of the source beside the list
    chosenAt = 0, // its place in the list
    opened = false; // on a phone: whether it is shown in place of the list
  const picked = new Set(); // ids of the ticked sources

  /* ---- the sources, and the projects that have them ---- */
  const { authors, by, link, notes, stateOf, tagsOf, title, venue } = SRCI;
  const cmp = new Intl.Collator(undefined, { numeric: true }).compare;
  const allTags = () => [...new Set(WSD.srcs().flatMap(tagsOf))].sort(cmp);
  // the projects that have it: [{ p, ref }]. Looked up once: a changed source is a new object.
  let inP = new WeakMap();
  const inProjects = (s) => {
    let l = inP.get(s);
    if (!l) {
      l = (used || [])
        .map((p) => ({ p, ref: p.refs.find((r) => BIBLIB.same(r.f, s.f)) }))
        .filter((x) => x.ref);
      inP.set(s, l);
    }
    return l;
  };
  const citesOf = (s) => inProjects(s).reduce((n, x) => n + x.ref.cites, 0);

  async function loadUsed(force) {
    const team = (proj && proj.team) || '';
    if (busy || (!force && used && usedFor === team && Date.now() - usedAt < 30e3)) return;
    if (usedFor !== team) {
      used = null;
      inP = new WeakMap();
    }
    busy = true;
    try {
      const r = await api('GET', 'sources' + (team ? '?team=' + encodeURIComponent(team) : ''));
      used = r.projects.sort((a, b) => a.title.localeCompare(b.title));
    } catch {
      // the list works without it
    }
    inP = new WeakMap();
    usedFor = team;
    usedAt = Date.now();
    busy = false;
    if (WS.on && WS.tab === 'sources') WS.changed({ srcs: 1 });
  }

  /* ---- the list ---- */
  const sortBy = () => {
    const v = store.get('aau:srcsort');
    return SORT.some((x) => x[0] === v) ? v : 'new';
  };
  // whether a source belongs to one of SHOW
  const isShown = (s, which) => {
    if (!which) return true;
    if (which === 'unused') return !inProjects(s).length;
    if (which === 'uncited') return !!inProjects(s).length && !citesOf(s);
    return stateOf(s, me.email) === { todo: 0, now: 1, done: 2 }[which];
  };
  function shown() {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean),
      by1 = {
        new: (a, b) => b.s.at - a.s.at || cmp(a.t, b.t),
        title: (a, b) => cmp(a.t, b.t),
        author: (a, b) => !a.a - !b.a || cmp(a.a, b.a) || cmp(a.t, b.t),
        year: (a, b) => cmp(b.y, a.y) || cmp(a.t, b.t),
        // (as in the groups: by the first of its tags, and those without one last)
        tag: (a, b) => !a.g - !b.g || cmp(a.g, b.g) || cmp(a.t, b.t),
      }[sortBy()];
    return WSD.srcs()
      .filter((s) => {
        if (tag && !tagsOf(s).includes(tag)) return false;
        if (!isShown(s, show)) return false;
        if (inProj && !inProjects(s).some((x) => x.p.code === inProj)) return false;
        if (!words.length) return true;
        const text = [
          title(s),
          authors(s),
          venue(s),
          BIBLIB.yearOf(s.f),
          s.key,
          BIBLIB.doiOf(s.f),
          ...tagsOf(s),
          ...notes(s).map((n) => n.t),
        ]
          .join(' ')
          .toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .map((s) => ({
        s,
        t: title(s),
        a: authors(s),
        y: BIBLIB.yearOf(s.f),
        g: tag || [...tagsOf(s)].sort(cmp)[0] || '',
      }))
      .sort(by1)
      .map((x) => x.s);
  }
  // how far a source has come: in a project or not, and cited there or not
  function statusHtml(s) {
    if (!used) return ''; // not known yet
    const n = citesOf(s),
      [hue, text] = n
        ? [150, `cited ${n}×`]
        : inProjects(s).length
          ? [38, 'not cited']
          : [-1, 'not added'];
    return `<span class="ws-chip ws-tone sr-s" style="${wsTone(hue)}">${text}</span>`;
  }
  function rowHtml(s) {
    const n = notes(s).length,
      name = esc(title(s));
    return (
      `<div class="sr-row${picked.has(s.id) ? ' on' : ''}" data-id="${esc(s.id)}" ` +
      `data-sr="show">` +
      `<input type="checkbox" data-sr="pick" aria-label="Pick ${name}"` +
      `${picked.has(s.id) ? ' checked' : ''}>` +
      `<div class="sr-main">` +
      `<button type="button" class="sr-t" data-sr="show" title="${name}">${name}</button>` +
      `<div class="sr-m"><span>` +
      esc([by(s), BIBLIB.yearOf(s.f)].filter(Boolean).join(' · ')) +
      `</span>` +
      tagsOf(s)
        .map((t) => `<span class="sr-tg">${esc(t)}</span>`)
        .join('') +
      `</div></div>` +
      (n ? `<span class="sr-n" title="Notes">${wsIc('note', 13)}${n}</span>` : '') +
      `<span class="sr-r">${WSSP.readersHtml(s, 20)}</span>` +
      statusHtml(s) +
      `</div>`
    );
  }
  // (`L`: the sources to show)
  function listHtml(L) {
    if (!WSD.srcs().length)
      return (
        `<div class="ws-empty"><b>Collect your sources here</b><p>Search for a title, paste a ` +
        `DOI or an ISBN, or import a .bib file from Zotero. Everyone here sees the same list, ` +
        `can write notes, and can add a source to a report with one click.</p>` +
        (WS.canEdit()
          ? `<button type="button" class="wsbtn pri" data-sr="new">${wsIc('plus', 15)}Add a ` +
            `source</button> <button type="button" class="wsbtn" data-sr="import">Import</button>`
          : '') +
        `</div>`
      );
    if (!L.length)
      return (
        `<div class="ws-empty"><b>Nothing matches</b><p>Try another word, or ` +
        `<button type="button" class="link" data-sr="clear">show all sources</button>.</p></div>`
      );
    return sortBy() === 'tag' ? groupsHtml(L) : L.map(rowHtml).join('');
  }
  // the list under a heading for each tag; a source with two tags is under both
  function groupsHtml(L) {
    const groups = (tag ? [tag] : allTags()).map((t) => [
      t,
      L.filter((s) => tagsOf(s).includes(t)),
    ]);
    groups.push(['No tag', L.filter((s) => !tagsOf(s).length)]);
    const byTitle = (a, b) => cmp(title(a), title(b));
    return groups
      .filter(([, l]) => l.length)
      .map(
        ([name, l]) =>
          `<h3 class="sr-g">${esc(name)}<span>${l.length}</span></h3>` +
          l.sort(byTitle).map(rowHtml).join(''),
      )
      .join('');
  }
  const pickBar = () => {
    const n = picked.size;
    return n
      ? `<b>${n} picked</b><button type="button" class="wsbtn pri" data-sr="addall">Add to ` +
          `project</button><button type="button" class="wsbtn" data-sr="export">Save as .bib` +
          `</button><button type="button" class="wsbtn dg" data-sr="delall">Delete</button>` +
          `<button type="button" class="wsbtn gh" data-sr="none">Cancel</button>`
      : '';
  };
  function render(host) {
    const can = WS.canEdit();
    host.innerHTML =
      `<div class="ws-bar">` +
      `<h2>Sources</h2>` +
      `<span class="ws-search">${wsIc('search', 15)}<input type="search" class="sr-q" ` +
      `placeholder="Search sources" value="${esc(q)}" aria-label="Search sources">` +
      `</span><button type="button" class="wsbtn" data-sr="filter">${wsIc('filter', 15)}` +
      `<span class="sr-f"></span></button><button type="button" class="wsbtn" data-sr="sort">` +
      `</button><span class="sp"></span>` +
      (can
        ? `<button type="button" class="wsbtn" data-sr="import">Import</button>` +
          `<button type="button" class="wsbtn pri" data-sr="new">${wsIc('plus', 15)}Add source` +
          `</button>`
        : '') +
      `</div><div class="sr-body"><div class="sr-left"><div class="sr-list"></div>` +
      `<div class="sr-pick" hidden></div></div>` +
      `<section class="sr-pane" aria-label="The chosen source" hidden></section></div>`;
    update(null, host);
  }
  function update(ch, host) {
    const list = host.querySelector('.sr-list');
    if (!list) return render(host);
    for (const id of picked) if (!WSD.src(id)) picked.delete(id);
    if (tag && !allTags().includes(tag)) tag = '';
    const from = inProj && (used || []).find((p) => p.code === inProj);
    if (used && !from) inProj = '';
    const which = SHOW.find((x) => x[0] === show)[1],
      on = [tag, from && from.title, show && which].filter(Boolean);
    host.querySelector('.sr-f').textContent =
      (on[0] || SHOW[0][1]) + (on.length > 1 ? ` +${on.length - 1}` : '');
    host.querySelector('[data-sr=filter]').classList.toggle('on', !!on.length);
    host.querySelector('[data-sr=sort]').textContent = SORT.find((x) => x[0] === sortBy())[1];
    const bar = host.querySelector('.sr-pick'),
      L = shown(),
      h = listHtml(L);
    bar.hidden = !picked.size;
    bar.innerHTML = pickBar();
    if (list.dataset.h !== h) {
      // (keeps the keyboard where it was)
      const a = document.activeElement,
        row = list.contains(a) && a.closest('.sr-row'),
        was = row && [row.dataset.id, a.dataset.sr];
      list.innerHTML = h;
      list.dataset.h = h;
      fillAvatars(list);
      const back =
        was &&
        list.querySelector(
          `.sr-row[data-id="${was[0]}"] :is(button, input)[data-sr="${was[1] || 'show'}"]`,
        );
      if (back) back.focus({ preventScroll: true });
    }
    drawChosen(
      host,
      L.map((s) => s.id),
    );
  }
  // the source beside the list, and its row. `ids`: of the sources in the list
  function drawChosen(host, ids) {
    if (!WSD.src(chosen)) {
      // (deleted, or nothing chosen yet: the one that took its place in the list)
      chosen = ids[Math.min(chosenAt, ids.length - 1)] || '';
      opened = false;
    }
    chosenAt = Math.max(0, ids.indexOf(chosen));
    const s = WSD.src(chosen);
    host.querySelector('.sr-body').classList.toggle('open', opened);
    WSSP.draw(host.querySelector('.sr-pane'), s, used && s ? inProjects(s) : null, allTags());
    for (const row of host.querySelectorAll('.sr-row')) {
      const on = row.dataset.id === chosen;
      row.classList.toggle('cur', on);
      if (on) row.querySelector('.sr-t').setAttribute('aria-current', 'true');
      else row.querySelector('.sr-t').removeAttribute('aria-current');
    }
  }
  function choose(id, open) {
    chosen = id;
    if (open) opened = true;
    redraw();
  }
  // the arrow keys go through the list
  function step(d) {
    const ids = shown().map((s) => s.id),
      id = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(chosen) + d))];
    if (!id) return false;
    choose(id);
    const row = document.querySelector(`.sr-row[data-id="${id}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
    return true;
  }
  const redraw = () => WS.changed({ srcs: 1 });

  /* ---- adding to a project ---- */
  async function addTo(anchor, ids) {
    const list = ids.map((id) => WSD.src(id)).filter(Boolean);
    if (!list.length) return;
    if (list.length > 300) return toast('Pick at most 300 at a time');
    await loadUsed();
    if (!used) return toast('Your projects could not be loaded. Try again.');
    const v = await wsMenu(
      anchor,
      [
        { hdr: 1, t: 'Add to the bibliography of' },
        ...used.map((p) => {
          const n = list.filter((s) => p.refs.some((r) => BIBLIB.same(r.f, s.f))).length;
          return {
            v: p.code,
            t: p.title,
            ic: 'docs',
            on: n === list.length,
            sub: !n ? '' : n < list.length ? `Has ${n} of them` : 'Already there',
          };
        }),
        ...(used.length ? [] : [{ t: 'No projects here yet', disabled: true }]),
      ],
      { w: 260, search: used.length > 6 },
    );
    if (!v) return;
    try {
      const r = await api('POST', 'sources/' + v, {
          list: list.map(({ type, key, f }) => ({ type, key, f })),
        }),
        p = used.find((x) => x.code === v),
        nu = r.keys.filter((k) => !k.had);
      toast(
        (list.length === 1
          ? `${nu.length ? 'Added to' : 'Already in'} ${p.title}. Cite it with @${r.keys[0].key}`
          : `${nu.length} added to ${p.title}` +
            (nu.length < list.length ? `, ${list.length - nu.length} were there already` : '')) +
          (r.listed ? '' : `. To print the list, put #bibliography("${r.file}") in the report`),
      );
      picked.clear();
      await loadUsed(true);
      redraw();
    } catch (x) {
      toast(x.message);
    }
  }

  // the window to change a source, or to add one
  async function edit(id) {
    const nu = await WSSF.open(id, tag);
    if (!nu || id) return;
    chosen = nu;
    redraw();
  }

  /* ---- deleting ---- */
  async function remove(ids) {
    const n = ids.length,
      one = n === 1 && WSD.src(ids[0]);
    const ok = await askConfirm(
      n === 1 ? 'Delete this source?' : `Delete ${n} sources?`,
      (one ? `“${title(one)}” goes` : 'They go') +
        ' from the list for everybody, with all notes. Projects that have it keep it.',
      { ok: 'Delete', danger: true },
    );
    if (!ok) return false;
    WSD.stop();
    WSD.delSrcs(ids);
    picked.clear();
    toast(`Deleted. ${wsKbd('Ctrl')}+Z brings it back`);
    return true;
  }

  /* ---- importing and saving .bib files ---- */
  function take(text) {
    const found = BIBLIB.parse(text)
      .map(BIBLIB.clean)
      .filter((s) => s.f.title);
    if (!found.length) return toast('No sources found. It should be a BibTeX (.bib) file.');
    const nu = [],
      room = MAX - WSD.srcs().length;
    for (const s of found)
      if (nu.length < room && !WSSF.have(s.f) && !nu.some((x) => BIBLIB.same(x.f, s.f))) nu.push(s);
    WSD.stop();
    if (nu.length) WSD.addSrcs(nu);
    const twice = found.length - nu.length;
    toast(
      `${nu.length} source${nu.length === 1 ? '' : 's'} added` +
        (twice ? `, ${twice} skipped (${nu.length < room ? 'already here' : 'list full'})` : ''),
    );
    return true;
  }
  const importDlg = () =>
    modal((c, done) => {
      c.classList.add('wide');
      c.innerHTML =
        `<b>Import sources</b><p class="mm">In Zotero, right-click a collection, choose ` +
        `<i>Export Collection</i> and the format <i>BibTeX</i>. Sources that are here already ` +
        `are skipped, so you can import the same file again later.</p>` +
        `<div class="sr-imp"><button data-r="file">Choose a .bib file</button>` +
        `<button data-r="proj">From a project</button></div>` +
        `<textarea rows="7" spellcheck="false" placeholder="…or paste BibTeX here"></textarea>` +
        `<div class="row"><button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok">Import</button></div>`;
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.bib,.bibtex,.txt';
      inp.onchange = async () => {
        const file = inp.files[0];
        if (!file) return;
        if (file.size > 5e6) return toast('That file is too big (5 MB at most)');
        if (take(await file.text())) done(true);
      };
      c.querySelector('[data-r=file]').onclick = () => inp.click();
      c.querySelector('[data-r=proj]').onclick = async (e) => {
        const b = e.currentTarget;
        await loadUsed();
        const L = (used || []).filter((p) => p.refs.length),
          v = await wsMenu(
            b,
            L.length
              ? L.map((p) => ({ v: p.code, t: p.title, sub: `${p.refs.length} sources` }))
              : [{ t: 'No project here has sources yet', disabled: true }],
            { w: 260, search: L.length > 6 },
          );
        if (!v) return;
        try {
          if (take((await api('GET', 'sources/' + v)).text)) done(true);
        } catch (x) {
          toast(x.message);
        }
      };
      c.querySelector('[data-r=ok]').onclick = () => {
        if (take(c.querySelector('textarea').value)) done(true);
      };
      c.querySelector('[data-r=x]').onclick = () => done(null);
      c.querySelector('[data-r=file]').focus();
    });
  function exportBib(ids) {
    const list = ids.map((id) => WSD.src(id)).filter(Boolean);
    dl('sources.bib', new Blob([BIBLIB.merge('', list).text], { type: 'text/plain' }));
  }

  /* ---- clicks and keys ---- */
  // the menu of one source, from its ⋯ button or a right-click
  async function rowMenu(at, id) {
    const s = WSD.src(id),
      u = link(s);
    const v = await wsMenu(at, [
      { v: 'edit', t: 'Edit the details…', ic: 'text' },
      ...(u ? [{ v: 'link', t: 'Go to the source', ic: 'link' }] : []),
      { v: 'add', t: 'Add to project…', ic: 'plus' },
      { v: 'bib', t: 'Save as .bib', ic: 'docs' },
      { sep: 1 },
      { v: 'del', t: 'Delete…', ic: 'trash', danger: true },
    ]);
    if (!v || !WSD.src(id)) return; // (somebody else can have deleted it)
    if (v === 'edit') edit(id);
    else if (v === 'link') window.open(u, '_blank', 'noopener');
    else if (v === 'add') addTo(at, [id]);
    else if (v === 'bib') exportBib([id]);
    else remove([id]);
  }
  async function filterMenu(anchor) {
    const tags = allTags();
    const v = await wsMenu(anchor, [
      ...SHOW.map(([k, t]) => ({ v: 's' + k, t, on: show === k })),
      ...(tags.length ? [{ sep: 1 }, { hdr: 1, t: 'Tags' }] : []),
      ...tags.map((t) => ({ v: 't' + t, t, ic: 'tag', on: tag === t })),
    ]);
    if (!v) return;
    if (v[0] === 's') {
      show = v.slice(1);
      if (!show) tag = inProj = '';
    } else tag = tag === v.slice(1) ? '' : v.slice(1);
    redraw();
  }
  async function click(e) {
    const b = e.target.closest('[data-sr]');
    if (!b) return;
    const a = b.dataset.sr,
      row = b.closest('.sr-row'),
      id = row ? row.dataset.id : chosen;
    if (a === 'pick') {
      if (b.checked) picked.add(id);
      else picked.delete(id);
      redraw();
    } else if (a === 'show') choose(id, true);
    else if (a === 'back') {
      opened = false;
      redraw();
    } else if (a === 'more') rowMenu(b, id);
    else if (WSSP.click(a, b)) return;
    else if (a === 'add') addTo(b, [id]);
    else if (a === 'addall') addTo(b, [...picked]);
    else if (a === 'delall') remove([...picked]);
    else if (a === 'export') exportBib([...picked]);
    else if (a === 'none') {
      picked.clear();
      redraw();
    } else if (a === 'open') openProject(b.dataset.c).catch((x) => toast(x.message));
    else if (a === 'clear') {
      q = show = tag = inProj = '';
      WSB.draw();
      WS.show('sources', { quiet: true });
      render(b.closest('.wsv'));
    } else if (a === 'filter') filterMenu(b);
    else if (a === 'sort') {
      const v = await wsMenu(
        b,
        SORT.map(([k, t]) => ({ v: k, t, on: k === sortBy() })),
      );
      if (v) {
        store.set('aau:srcsort', v);
        redraw();
      }
    } else if (!WS.canEdit()) toast('You can only look at this workspace');
    else if (a === 'new') edit();
    else if (a === 'import') importDlg();
  }
  return {
    render,
    update,
    click,
    rowMenu,
    onShow: () => loadUsed(),
    reset() {
      q = show = tag = inProj = chosen = '';
      chosenAt = 0;
      opened = false;
      picked.clear();
      WSSP.reset();
    },
    // for the side bar: what is chosen, and how many sources each choice has
    forSide() {
      const all = WSD.srcs(),
        count = (test) => all.filter(test).length;
      return {
        show,
        tag,
        inProj,
        shows: SHOW.map(([k, t]) => [k, t, count((s) => isShown(s, k))]),
        tags: allTags().map((t) => [t, count((s) => tagsOf(s).includes(t))]),
        projects: (used || [])
          .map((p) => [p.code, p.title, count((s) => inProjects(s).some((x) => x.p === p))])
          .filter((p) => p[2]),
      };
    },
    // one of those rows was clicked: the same one again shows everything
    choose(o) {
      if ('show' in o) show = o.show === show ? '' : o.show;
      if ('tag' in o) tag = o.tag === tag ? '' : o.tag;
      if ('inProj' in o) inProj = o.inProj === inProj ? '' : o.inProj;
      if (o.show === '') tag = inProj = '';
      redraw();
    },
    search(v) {
      q = v;
      redraw();
    },
    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key === 'n' && WS.canEdit()) {
        edit();
        return true;
      }
      if (e.key === 'ArrowDown') return step(1);
      if (e.key === 'ArrowUp') return step(-1);
      if (e.key === 'Escape' && opened) {
        opened = false;
        redraw();
        return true;
      }
      const i = e.key === '/' && document.querySelector('.sr-q');
      if (i) i.focus();
      return !!i;
    },
  };
})();
WS.register({
  id: 'sources',
  render: WSSRC.render,
  update: WSSRC.update,
  onShow: WSSRC.onShow,
  onKey: WSSRC.onKey,
  reset: WSSRC.reset,
});
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('.wsv[data-v="sources"]')) WSSRC.click(e);
});
document.addEventListener('contextmenu', (e) => {
  const row = e.target.closest && e.target.closest('.wsv[data-v="sources"] .sr-row');
  // (a link keeps the browser's menu, to open or copy it)
  if (!row || !WS.canEdit() || e.target.closest('a')) return;
  e.preventDefault();
  WSSRC.rowMenu(menuSpot(e), row.dataset.id);
});
document.addEventListener('input', (e) => {
  if (e.target.classList && e.target.classList.contains('sr-q')) WSSRC.search(e.target.value);
});
