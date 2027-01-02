/*
 * Sources: the books, articles and websites a team has found, in one list that
 * every project can take from. Each has its details, tags, notes with page
 * numbers, and who has read it. "Add to project" puts it in that project's .bib
 * file, and the list shows which projects have it and how often they cite it.
 *
 * The list lives in the workspace's document (WSD.srcs), so it is live and can
 * be undone. What other projects have comes from the server (/api/sources).
 * Reading and writing BibTeX is in src/biblib.js.
 */

const WSSRC = (function () {
  const MAX = 2000; // sources in one workspace
  const SORT = [
    ['new', 'Newest first'],
    ['title', 'Title'],
    ['author', 'Author'],
    ['year', 'Year'],
  ];
  const SHOW = [
    ['', 'All sources'],
    ['todo', 'Not read yet'],
    ['now', 'Reading now'],
    ['done', 'Read'],
    ['unused', 'Not in a project'],
  ];
  const STATE = [
    [0, 'To read'],
    [1, 'Reading'],
    [2, 'Read'],
  ];
  let q = '',
    show = '',
    tag = '',
    inProj = '', // only the sources of this project (its code)
    used = null, // the server's answer: [{ code, title, refs }]
    usedFor = null, // for which team
    usedAt = 0,
    busy = false;
  const picked = new Set(); // ids of the ticked sources

  /* ---- reading a source ---- */
  const P = BIBLIB.plain;
  const title = (s) => P(s.f.title) || P(s.f.url) || s.key;
  const authors = (s) => P(s.f.author || s.f.editor);
  const venue = (s) =>
    P(s.f.journal || s.f.booktitle || s.f.publisher || s.f.institution || s.f.howpublished);
  const by = (s) => {
    const l = authors(s).split(/\s+and\s+/i),
      last = (a) => (a.includes(',') ? a.split(',')[0] : a.split(/\s+/).pop()).trim();
    if (!l[0]) return '';
    // (an organisation in braces is one name)
    if (/^\{.*\}$/.test(s.f.author || '')) return P(s.f.author);
    return l.length > 2 ? `${last(l[0])} et al.` : l.map(last).join(' and ');
  };
  // where it can be read; only ever a web address
  const link = (s) => {
    const d = BIBLIB.doiOf(s.f),
      u = P(s.f.url);
    if (/^https?:\/\/\S+$/i.test(u)) return u;
    return /^10\.\d{4,9}\/\S+$/.test(d) ? 'https://doi.org/' + encodeURI(d) : '';
  };
  const stateOf = (s, email) => s['s:' + email] | 0;
  const readers = (s) =>
    Object.keys(s)
      .filter((k) => k.startsWith('s:') && s[k])
      .map((k) => ({ e: k.slice(2), v: s[k] }))
      .sort((a, b) => b.v - a.v);
  const notes = (s) =>
    Object.keys(s)
      .filter((k) => k.startsWith('n:'))
      .map((k) => ({ id: k, ...s[k] }))
      .sort((a, b) => a.at - b.at);
  // a note's page as it is written in a report: "p. 12", "pp. 12–14", or what it says ("ch. 3")
  const pageOf = (n) =>
    n.p && /^\d/.test(n.p) ? (/[-–,]/.test(n.p) ? 'pp. ' : 'p. ') + n.p : n.p || '';
  const tagsOf = (s) => (Array.isArray(s.tags) ? s.tags : []);
  const allTags = () =>
    [...new Set(WSD.srcs().flatMap(tagsOf))].sort((a, b) => a.localeCompare(b));
  // the projects that have it: [{ p, ref }]
  const inProjects = (s) =>
    (used || [])
      .map((p) => ({ p, ref: p.refs.find((r) => BIBLIB.same(r.f, s.f)) }))
      .filter((x) => x.ref);
  const have = (f) => WSD.srcs().find((s) => BIBLIB.same(s.f, f));

  async function loadUsed(force) {
    const team = (proj && proj.team) || '';
    if (busy || (!force && used && usedFor === team && Date.now() - usedAt < 30e3)) return;
    if (usedFor !== team) used = null;
    busy = true;
    try {
      const r = await api('GET', 'sources' + (team ? '?team=' + encodeURIComponent(team) : ''));
      used = r.projects.sort((a, b) => a.title.localeCompare(b.title));
    } catch {
      // the list works without it
    }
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
  const isShown = (s, which) =>
    which === 'unused'
      ? !inProjects(s).length
      : !which || stateOf(s, me.email) === { todo: 0, now: 1, done: 2 }[which];
  function shown() {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean),
      cmp = new Intl.Collator(undefined, { numeric: true }).compare,
      by1 = {
        new: (a, b) => b.s.at - a.s.at || cmp(a.t, b.t),
        title: (a, b) => cmp(a.t, b.t),
        author: (a, b) => !a.a - !b.a || cmp(a.a, b.a) || cmp(a.t, b.t),
        year: (a, b) => cmp(b.y, a.y) || cmp(a.t, b.t),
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
      .map((s) => ({ s, t: title(s), a: authors(s), y: BIBLIB.yearOf(s.f) }))
      .sort(by1)
      .map((x) => x.s);
  }
  const readersHtml = (s) =>
    readers(s)
      .map(
        ({ e, v }) =>
          `<span class="sr-who${v === 2 ? ' done' : ''}" title="${esc(wsPerson(e).name)} ` +
          `${v === 2 ? 'has read it' : 'is reading it'}">${wsAvatar(e, 22)}` +
          `${v === 2 ? wsIc('check', 10) : ''}</span>`,
      )
      .join('');
  const usesHtml = (s) =>
    inProjects(s)
      .map(
        ({ p, ref }) =>
          `<button type="button" class="ws-chip ws-tone sr-use" style="${wsTone(212)}" ` +
          `data-sr="open" data-c="${esc(p.code)}" title="Open ${esc(p.title)}">${esc(p.title)}` +
          `${ref.cites ? ` · cited ${ref.cites}×` : ''}</button>`,
      )
      .join('');
  function rowHtml(s) {
    const can = WS.canEdit(),
      n = notes(s).length,
      u = link(s);
    return (
      `<div class="sr-row${picked.has(s.id) ? ' on' : ''}" data-id="${esc(s.id)}">` +
      `<input type="checkbox" data-sr="pick" aria-label="Pick ${esc(title(s))}"` +
      `${picked.has(s.id) ? ' checked' : ''}>` +
      `<div class="sr-main" data-sr="show"><button type="button" class="sr-t" data-sr="show">` +
      `${esc(title(s))}` +
      `</button><div class="sr-m">` +
      esc([by(s), BIBLIB.yearOf(s.f), venue(s)].filter(Boolean).join(' · ')) +
      `</div><div class="sr-c">` +
      tagsOf(s)
        .map(
          (t) =>
            `<button type="button" class="ws-chip ws-tone" style="${wsTone(-1)}" data-sr="tag" ` +
            `data-t="${esc(t)}">${esc(t)}</button>`,
        )
        .join('') +
      (n
        ? `<button type="button" class="sr-n" data-sr="show">${wsIc('note', 13)}${n} ` +
          `note${n === 1 ? '' : 's'}</button>`
        : '') +
      usesHtml(s) +
      `</div></div><div class="sr-r">${readersHtml(s)}</div><div class="sr-a">` +
      (u
        ? `<a class="wsbtn gh sq" href="${esc(u)}" target="_blank" rel="noopener noreferrer" ` +
          `title="Open the source" aria-label="Open the source">${wsIc('link')}</a>`
        : '') +
      (can
        ? `<button type="button" class="wsbtn" data-sr="add">${wsIc('plus', 15)}` +
          `<span>Add to project</span></button>`
        : '') +
      `</div></div>`
    );
  }
  function listHtml() {
    const all = WSD.srcs(),
      L = shown();
    if (!all.length)
      return (
        `<div class="ws-empty"><b>Collect your sources here</b><p>Add what you find with a DOI, ` +
        `or import a .bib file from Zotero. Everyone here sees the same list, can write notes, ` +
        `and can add a source to a report with one click.</p>` +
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
    return L.map(rowHtml).join('');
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
      `</div><div class="sr-list"></div><div class="sr-pick" hidden></div>`;
    update(null, host);
  }
  function update(ch, host) {
    const list = host.querySelector('.sr-list');
    if (!list) return render(host);
    for (const id of picked) if (!WSD.src(id)) picked.delete(id);
    if (tag && !allTags().includes(tag)) tag = '';
    const from = inProj && (used || []).find((p) => p.code === inProj);
    if (used && !from) inProj = '';
    const on = [tag, from && from.title, show && SHOW.find((x) => x[0] === show)[1]].filter(Boolean);
    host.querySelector('.sr-f').textContent =
      (on[0] || SHOW[0][1]) + (on.length > 1 ? ` +${on.length - 1}` : '');
    host.querySelector('[data-sr=filter]').classList.toggle('on', !!on.length);
    host.querySelector('[data-sr=sort]').textContent = SORT.find((x) => x[0] === sortBy())[1];
    const bar = host.querySelector('.sr-pick'),
      h = listHtml();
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
      { w: 260, right: true, search: used.length > 6 },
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

  /* ---- the form for a source's details ---- */
  // the fields of a kind of source, and whatever else this one has
  const LABEL = { booktitle: 'Book / proceedings', school: 'University', date: 'Date' };
  function fieldsOf(type, f) {
    const list = (BIBT[type] || BIBT.misc).f.filter(([k]) => !(k === 'year' && f.date)),
      known = new Set(list.map(([k]) => k));
    for (const k of Object.keys(f))
      if (!known.has(k)) list.push([k, LABEL[k] || k[0].toUpperCase() + k.slice(1)]);
    if (!known.has('url') && !f.url) list.push(['url', 'Link', 'https://']);
    return list;
  }
  const splitTags = (v) =>
    [...new Set(v.split(',').map((t) => t.trim().slice(0, 40)))].filter(Boolean).slice(0, 20);
  // the window to add a source, or change one (`old`)
  function editHtml(old, type, f, tags) {
    const kinds = Object.entries(BIBT).map(([k, t]) => [k, t.label]);
    // a kind from an imported file that the form does not offer stays as it is
    if (!BIBT[type]) kinds.push([type, type]);
    return (
      `<b>${old ? 'Edit source' : 'Add a source'}</b>` +
      (old
        ? ''
        : `<div class="bibdoi"><input type="text" class="sr-doi" placeholder="Paste a DOI to ` +
          `fill it in, e.g. 10.1000/xyz123" autocomplete="off" spellcheck="false">` +
          `<button data-r="doi">Fill in</button></div>`) +
      `<div class="bibk">` +
      kinds
        .map(
          ([k, l]) =>
            `<button data-k="${esc(k)}" class="${k === type ? 'on' : ''}">${esc(l)}</button>`,
        )
        .join('') +
      `</div><div class="bibf">` +
      fieldsOf(type, f)
        .map(
          ([k, l, p]) =>
            `<label>${esc(l)}<input type="text" data-f="${esc(k)}" ` +
            `value="${esc(f[k] || '')}" placeholder="${esc(p || '')}" ` +
            `autocomplete="off" spellcheck="false"></label>`,
        )
        .join('') +
      `<label>Tags, with commas between<input type="text" class="sr-tags" ` +
      `value="${esc(tags)}" placeholder="method, interviews" autocomplete="off"></label>` +
      `</div><div class="row"><button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">${old ? 'Save' : 'Add source'}</button></div>`
    );
  }
  const edit = (id) =>
    modal((c, done) => {
      c.classList.add('wide');
      const old = id ? WSD.src(id) : null;
      let type = old ? old.type : 'article',
        f = { ...(old ? old.f : {}) },
        tags = old ? tagsOf(old).join(', ') : tag;
      const draw = () => (c.innerHTML = editHtml(!!old, type, f, tags));
      const read = () => {
        c.querySelectorAll('[data-f]').forEach((i) => (f[i.dataset.f] = i.value));
        tags = c.querySelector('.sr-tags').value;
      };
      const lookUp = async () => {
        const i = c.querySelector('.sr-doi'),
          b = c.querySelector('[data-r=doi]');
        if (!i.value.trim() || b.disabled) return;
        b.disabled = true;
        b.textContent = 'Looking up…';
        try {
          const { type: t, ...r } = await api('GET', 'cite?doi=' + encodeURIComponent(i.value));
          read();
          type = t;
          f = Object.fromEntries(Object.entries(r).filter(([k, v]) => v && k !== 'url'));
          draw();
          c.querySelector('[data-r=ok]').focus();
        } catch (x) {
          toast(x.message);
          b.disabled = false;
          b.textContent = 'Fill in';
        }
      };
      const save = () => {
        read();
        const s = BIBLIB.clean({ type, key: old && old.key, f });
        if (!s.f.title) {
          toast('Give it a title');
          return c.querySelector('[data-f=title]').focus();
        }
        const twin = have(s.f);
        if (twin && twin.id !== id) return toast('This source is in the list already');
        if (!old) {
          if (WSD.srcs().length >= MAX) return toast(`A list can hold ${MAX} sources`);
          s.key = BIBLIB.okKey(
            bibKey({ author: authors(s), title: title(s), year: BIBLIB.yearOf(s.f) }),
          );
        }
        WSD.stop();
        const t = splitTags(tags);
        if (old) WSD.setSrc(id, { type: s.type, f: s.f, tags: t.length ? t : null });
        else WSD.addSrcs([{ ...s, tags: t.length ? t : null }]);
        done(true);
      };
      draw();
      c.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.k) {
          read();
          type = b.dataset.k;
          draw();
          c.querySelector(`[data-k="${type}"]`).focus();
        } else if (b.dataset.r === 'x') done(null);
        else if (b.dataset.r === 'doi') lookUp();
        else if (b.dataset.r === 'ok') save();
      });
      c.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        if (e.target.classList.contains('sr-doi')) lookUp();
        else save();
      });
      c.querySelector(old ? '[data-f=title]' : '.sr-doi').focus();
    });

  /* ---- one source: who read it, its notes, where it is used ---- */
  const openHtml = (can) =>
    `<b class="sr-h"></b><div class="sr-m sr-i"></div><div class="sr-c sr-l"></div>` +
    `<div class="sr-st"><span class="ws-seg">` +
    STATE.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('') +
    `</span><span class="sr-r"></span></div>` +
    `<h4>Notes</h4><div class="sr-notes"></div>` +
    (can
      ? `<div class="sr-new"><textarea rows="2" maxlength="4000" ` +
        `placeholder="What is it good for? A quote, a number, an idea…"></textarea>` +
        `<input type="text" ` +
        `maxlength="20" placeholder="Page" aria-label="Page"><button data-r="note">Add note` +
        `</button></div>`
      : '') +
    `<div class="row">` +
    (can
      ? `<button data-r="del" class="sr-del">Delete</button><button data-r="edit">Edit` +
        `</button><button data-r="add">Add to project</button>`
      : '') +
    `<button class="primary" data-r="x">Close</button></div>`;
  const noteHtml = (n, can) =>
    `<div class="sr-note">${wsAvatar(n.by, 24)}<div><small>` +
    `${esc(wsPerson(n.by).name)}${n.p ? ` · ${esc(pageOf(n))}` : ''}</small>` +
    `<div class="sr-nt">${esc(n.t)}</div></div>` +
    (can && n.by === me.email
      ? `<button class="wsbtn gh sq" data-n="${esc(n.id)}" title="Delete this note" ` +
        `aria-label="Delete this note">${wsIc('trash', 14)}</button>`
      : '') +
    `</div>`;
  const open = (id) =>
    modal((c, done) => {
      c.classList.add('wide', 'sr-one');
      const can = WS.canEdit();
      c.innerHTML = openHtml(can);
      const part = (sel, h) => {
        const el = c.querySelector(sel);
        if (el.dataset.h === h) return;
        el.innerHTML = h;
        el.dataset.h = h;
        fillAvatars(el);
      };
      const fill = () => {
        const s = WSD.src(id);
        if (!s) return done(null); // somebody deleted it
        const u = link(s);
        part('.sr-h', esc(title(s)));
        part(
          '.sr-i',
          esc([authors(s), BIBLIB.yearOf(s.f), venue(s)].filter(Boolean).join(' · ')) +
            (u
              ? `<br><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`
              : ''),
        );
        part(
          '.sr-l',
          tagsOf(s)
            .map((t) => `<span class="ws-chip ws-tone" style="${wsTone(-1)}">${esc(t)}</span>`)
            .join('') + usesHtml(s),
        );
        part('.sr-st .sr-r', readersHtml(s));
        c.querySelectorAll('[data-v]').forEach((b) => {
          b.classList.toggle('on', +b.dataset.v === stateOf(s, me.email));
          b.disabled = !can;
        });
        part(
          '.sr-notes',
          notes(s)
            .map((n) => noteHtml(n, can))
            .join('') || '<p class="mm">No notes yet.</p>',
        );
      };
      const off = WSD.on(fill);
      c._beforeClose = off;
      const addNote = () => {
        const t = c.querySelector('.sr-new textarea'),
          p = c.querySelector('.sr-new input'),
          v = t.value.trim();
        if (!v) return t.focus();
        WSD.stop();
        WSD.setSrc(id, {
          ['n:' + wsId()]: {
            by: me.email,
            at: Date.now(),
            t: v,
            p: p.value.trim().replace(/^(p|pp|s|side|page)\.?\s*/i, ''),
          },
        });
        t.value = p.value = '';
        t.focus();
      };
      c.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.v) WSD.setSrc(id, { ['s:' + me.email]: +b.dataset.v || null });
        else if (b.dataset.n) {
          WSD.stop();
          WSD.setSrc(id, { [b.dataset.n]: null });
          toast('Note deleted');
        } else if (b.dataset.sr === 'open') {
          done(null);
          openProject(b.dataset.c).catch((x) => toast(x.message));
        } else if (b.dataset.r === 'x') done(null);
        else if (b.dataset.r === 'note') addNote();
        else if (b.dataset.r === 'add') addTo(b, [id]);
        else if (b.dataset.r === 'edit') edit(id);
        else if (b.dataset.r === 'del' && (await remove([id]))) done(null);
      });
      c.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.closest('.sr-new') && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          addNote();
        }
      });
      fill();
      c.querySelector('[data-r=x]').focus();
    });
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
      if (nu.length < room && !have(s.f) && !nu.some((x) => BIBLIB.same(x.f, s.f))) nu.push(s);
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
  // the menu of one source, where you right-clicked
  async function rowMenu(at, id) {
    const s = WSD.src(id),
      u = link(s);
    const v = await wsMenu(at, [
      { v: 'open', t: 'Open', ic: 'sources' },
      ...(u ? [{ v: 'link', t: 'Go to the source', ic: 'link' }] : []),
      { v: 'add', t: 'Add to project…', ic: 'plus' },
      { v: 'bib', t: 'Save as .bib', ic: 'docs' },
      { sep: 1 },
      { v: 'del', t: 'Delete…', ic: 'trash', danger: true },
    ]);
    if (!v || !WSD.src(id)) return; // (somebody else can have deleted it)
    if (v === 'open') open(id);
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
      id = row && row.dataset.id;
    if (a === 'pick') {
      if (b.checked) picked.add(id);
      else picked.delete(id);
      redraw();
    } else if (a === 'show') open(id);
    else if (a === 'add') addTo(b, [id]);
    else if (a === 'addall') addTo(b, [...picked]);
    else if (a === 'delall') remove([...picked]);
    else if (a === 'export') exportBib([...picked]);
    else if (a === 'none') {
      picked.clear();
      redraw();
    } else if (a === 'open') openProject(b.dataset.c).catch((x) => toast(x.message));
    else if (a === 'tag') {
      tag = tag === b.dataset.t ? '' : b.dataset.t;
      redraw();
    } else if (a === 'clear') {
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
      q = show = tag = inProj = '';
      picked.clear();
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
      const i = e.key === '/' && document.querySelector('.sr-q');
      if (i) i.focus();
      return !!i;
    },
    // for the Cite window (js/editor/citations.js)
    notes,
    pageOf,
    byline: (s) => [by(s), BIBLIB.yearOf(s.f)].filter(Boolean).join(' '),
    title,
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
