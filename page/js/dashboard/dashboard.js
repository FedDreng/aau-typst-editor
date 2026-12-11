/*
 * The dashboard: teams in the side bar, folders and projects in the main area,
 * searching, and the Back and Share buttons.
 */

let dq = '',
  updOpen = false,
  updList = [],
  notesList = [],
  mode = 'dash',
  scope = store.get('aau:scope') || '',
  folder = null,
  dd = null,
  inboxOpen = false,
  inboxList = [];
function setMode(m) {
  mode = m;
  const e = m === 'editor';
  document.body.classList.toggle('inEd', e);
  $('ed').hidden = !e;
  $('dash').hidden = e;
  ['users', 'share', 'dlwrap', 'back', 'hsep', 'htitle'].forEach(
    (i) => ($(i).style.display = e ? '' : 'none'),
  );
  $('gear').style.display = e ? 'none' : 'inline-flex';
  updateGitBtn();
  if (e) restorePanes();
  wsChrome();
}
function toast(m) {
  const t = $('toast');
  t.textContent = m;
  t.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.style.display = 'none'), 4000);
}
async function showDash() {
  if (thumbT) uploadThumb();
  teardown();
  if (location.hash) location.hash = '';
  setMode('dash');
  document.body.classList.add('wsLoad');
  try {
    await loadDash();
  } finally {
    document.body.classList.remove('wsLoad');
  }
}
async function loadDash(quiet) {
  let nd;
  try {
    nd = await api('GET', 'dash' + (scope ? '?team=' + scope : ''));
  } catch (e) {
    if (scope) {
      scope = '';
      store.set('aau:scope', '');
      folder = null;
      return loadDash(quiet);
    }
    if (!quiet) toast(e.message);
    return;
  }
  if (quiet && dd && JSON.stringify(nd) === JSON.stringify(dd) && !inboxOpen && !updOpen) return;
  dd = nd;
  setTimeout(wsPrefetch, 0);
  qnConnect().catch(() => {}); // for the Quick notes tab and its count
  if (updOpen) {
    try {
      updList = await api('GET', 'activity');
    } catch {
      updList = [];
    }
  }
  if (inboxOpen) {
    try {
      inboxList = await api('GET', 'inbox');
    } catch {
      inboxList = [];
    }
    try {
      notesList = await api('GET', 'notes');
      if (notesList.some((n) => !n.read))
        api('POST', 'notes/read', {})
          .then(() => loadDash(true))
          .catch(() => {});
    } catch {
      notesList = [];
    }
  }
  if (folder && !dd.folders.some((f) => f.id === folder)) folder = null;
  renderDash();
}
// the project behind a tile's button: one in the team (or My projects) that is open, or a favorite
const tileDoc = (c) =>
  dd.docs.find((x) => x.code === c) || (dd.favs || []).find((x) => x.code === c);
function pathOf(id) {
  const out = [];
  let f = dd.folders.find((x) => x.id === id);
  while (f) {
    out.unshift(f);
    f = dd.folders.find((x) => x.id === f.parent);
  }
  return out;
}
const DI = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  doc: '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19M8.5 13.5h7M8.5 17h5"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z"/>',
  inbox:
    '<path d="M4 13.5 6.3 5.8A1.6 1.6 0 0 1 7.8 4.7h8.4a1.6 1.6 0 0 1 1.5 1.1l2.3 7.7v4a1.6 1.6 0 ' +
    '0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 17.5zM4 13.5h4.6l1 2.4h4.8l1-2.4H20"/>',
  team:
    '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/>' +
    '<circle cx="17" cy="9.5" r="2.4"/>' +
    '<path d="M16.2 14.3a4.6 4.6 0 0 1 4.8 4.4"/>',
  // a sticky note with a folded corner (Quick notes)
  note: '<path d="M5 4h14v10l-6 6H5zM13 20v-6h6"/>',
  key: '<circle cx="8" cy="14.5" r="3.6"/><path d="m10.7 11.8 8.3-8.3M16 6.5l2.6 2.6M13.4 9.1l2 2"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  fold:
    '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 ' +
    '1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 11v5M9.5 13.5h5"/>',
};
const ico = (k) => `<span class="dic"><svg viewBox="0 0 24 24">${DI[k]}</svg></span>`;
function renderDash() {
  renderDash0();
  WS.renderTabs();
  fillAvatars($('dside'));
  fillAvatars($('dmain'));
  try {
    const a = $('dside').querySelector('.nav.on');
    if (a && matchMedia('(max-width:760px)').matches)
      $('dside').scrollTo({
        left: Math.max(0, a.offsetLeft - $('dside').clientWidth / 2 + a.offsetWidth / 2),
      });
  } catch {}
}
function renderDash0() {
  if (!dd || mode !== 'dash') return;
  const a = document.activeElement;
  if (a && $('dash').contains(a) && a.tagName === 'INPUT' && a.id !== 'dq') return;
  $('dside').innerHTML =
    `<button class="primary big" data-d="newproj">${ico('plus')}New project</button>` +
    `<button class="big alt" data-d="newteam">${ico('team')}Create team</button><h3>Workspace</h3>` +
    `<button class="nav ` +
    (favOpen && !inboxOpen && !updOpen && !qnTab ? 'on' : '') +
    `" data-d="favs">${ico('star')}Favorites` +
    (dd.favIds && dd.favIds.length ? ` <span class="cnt">${dd.favIds.length}</span>` : '') +
    `</button>` +
    `<button class="nav ` +
    (!scope && !inboxOpen && !updOpen && !favOpen && !qnTab ? 'on' : '') +
    `" data-d="scope" data-s="">${ico('doc')}My projects</button>` +
    `<button class="nav ${inboxOpen ? 'on' : ''}" data-d="inbox">` +
    `${ico('inbox')}Inbox` +
    (dd.inbox ? ` <span class="cnt">${dd.inbox}</span>` : '') +
    `</button>` +
    `<button class="nav ${qnTab ? 'on' : ''}" data-d="quicknotes">` +
    `${ico('note')}Quick notes` +
    (qnCount() ? ` <span class="cnt">${qnCount()}</span>` : '') +
    `</button>` +
    `<button class="nav ${updOpen ? 'on' : ''}" data-d="updates">` +
    `${ico('doc')}Updates` +
    (dd.updates ? ` <span class="cnt">${dd.updates}</span>` : '') +
    `</button>` +
    (wrappedSeason()
      ? `<button class="nav wr" data-d="wrapped">${ico('star')}Wrapped</button>`
      : '') +
    `<h3>Teams</h3>` +
    dd.teams
      .map(
        (t) =>
          `<button class="nav ` +
          (scope === t.code && !inboxOpen && !updOpen && !favOpen && !qnTab ? 'on' : '') +
          `" data-d="scope" data-s="${t.code}" draggable="true" title="Drag to change the order of your teams">` +
          `${teamAvatarHtml(t, 20)}${esc(t.name)}</button>`,
      )
      .join('') +
    (dd.teams.length
      ? ''
      : '<p class="dhint">No teams yet. A team lets you share projects with other people.</p>') +
    `<button class="nav sub" data-d="jointeam">${ico('key')}Join a team with a code</button>` +
    `<h3>Open by code</h3><div class="row">` +
    `<input id="dcode" placeholder="Project code">` +
    `<button data-d="opencode" title="Open project">${ico('go')}</button>` +
    `</div>`;
  const root = dd.team ? 'Projects' : 'My projects',
    byName = (x, y) => x.name.localeCompare(y.name);
  let h = '',
    crumbs = (() => {
      const path = pathOf(folder),
        tab = (f, name, last) =>
          `<button class="crumb${last ? ' cur' : ''}" data-d="folder" data-f="${f}"` +
          `${last ? ' aria-current="page"' : ''}>${ico('fold')}<span>${esc(name)}` +
          `</span></button>`;
      return (
        `<div class="crumbs" role="navigation" aria-label="Folders">` +
        tab('', root, !path.length) +
        path.map((f, k) => tab(f.id, f.name, k === path.length - 1)).join('') +
        '</div>'
      );
    })();
  if (!dd.team) h = crumbs;
  if (qnTab) {
    $('dmain').innerHTML = qnTabHtml();
    return;
  }
  if (updOpen) {
    $('dmain').innerHTML =
      '<h3>While you were away</h3>' +
      (updList.length
        ? '<div class="notes">' +
          updList
            .map(
              (u) =>
                `<div class="inb nt un"><div class="who"><b>${esc(u.who)}</b> ` +
                `${esc(u.text)}<small>${esc(u.title)} · ` +
                `${new Date(u.time).toLocaleString()}</small></div>` +
                `<button data-d="opennote" data-c="${esc(u.code)}">Open</button></div>`,
            )
            .join('') +
          '</div><button class="primary" data-d="markseen">Mark all as read</button>'
        : '<p class="empty">Nothing new since you last checked. Edits, comments and ' +
          'chat messages from your group show up here.</p>');
    return;
  }
  if (inboxOpen) {
    $('dmain').innerHTML =
      '<h3>Inbox</h3>' +
      (notesList.length
        ? '<div class="notes">' +
          notesList
            .map(
              (n) =>
                `<div class="inb nt${n.read ? '' : ' un'}"><div class="who"><b>` +
                `${esc(n.title)}</b><small>${esc(n.text || '')} · ` +
                `${new Date(n.time).toLocaleString()}</small></div>` +
                (n.doc ? `<button data-d="opennote" data-c="${esc(n.doc)}">Open</button>` : '') +
                (n.kind === 'poke' && n.from
                  ? `<button data-d="pokeback" data-e="${esc(n.from)}">Poke back</button>`
                  : '') +
                `</div>`,
            )
            .join('') +
          '</div><button class="link" data-d="clearnotes">Clear notifications</button>'
        : '') +
      (inboxList.length
        ? inboxList
            .map(
              (i) =>
                `<div class="inb"><div class="who"><b>${esc(i.by)}` +
                `</b> invited you to join the team <b>${esc(i.teamName)}</b><small>` +
                `${new Date(i.time).toLocaleString()}</small></div>` +
                `<button class="primary" data-d="acceptinv" data-i="${i.id}">Accept</button>` +
                `<button data-d="declineinv" data-i="${i.id}">Decline</button></div>`,
            )
            .join('')
        : '<p class="empty">No invitations right now. When someone invites you to a team, it shows up here.</p>');
    return;
  }
  if (dd.team)
    h +=
      `<div class="thead">${teamAvatarHtml(dd.team, 56)}<div class="tmeta">` +
      `<b class="tn">${esc(dd.team.name)}</b><small>Team code ` +
      `${tcReveal(dd.team.code)} · <span class="mstack" title="` +
      esc(dd.team.members.map((m) => m.name).join(', ')) +
      `">` +
      dd.team.members
        .slice(0, 5)
        .map((m) => avatarHtml(m, 22))
        .join('') +
      (dd.team.members.length > 5
        ? `<span class="mmore">+${dd.team.members.length - 5}</span>`
        : '') +
      `</span>${dd.team.members.length} member` +
      `${dd.team.members.length === 1 ? '' : 's'}</small></div>` +
      `<span class="tbtns"><button data-d="teamact" data-t="${esc(dd.team.code)}" data-n="${esc(dd.team.name)}">` +
      `${ico('star')}Contributions</button><button data-d="shareteam" data-t="${esc(dd.team.code)}` +
      `" data-focus="1">Invite people</button>` +
      `<button data-d="shareteam" data-t="${esc(dd.team.code)}">` +
      `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/>` +
      `<path d="M19.4 14.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 ` +
      `1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 ` +
      `0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 ` +
      `0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 ` +
      `0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 ` +
      `1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>` +
      `</svg>Team settings</button></span></div>`;
  if (dd.team) h += crumbs;
  h +=
    `<div class="tools"><span class="dsearch"><svg viewBox="0 0 24 24">` +
    `<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>` +
    `<input id="dq" type="text" placeholder="Search projects" value="${esc(dq)}` +
    `" autocomplete="off" spellcheck="false"></span>` +
    `<button data-d="newfolder">${ico('fold')}New folder</button>` +
    `<button data-d="importzip" title="Start a project from a .zip, .typ files or a folder (you can ` +
    `also drop them here)"><span class="dic"><svg viewBox="0 0 24 24">` +
    `<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>` +
    `</span>Import</button><button class="primary" data-d="newproj">` +
    `${ico('plus')}New project</button></div>`;
  const qq = dq.trim().toLowerCase(),
    fs = dd.folders
      .filter((f) => (qq ? f.name.toLowerCase().includes(qq) : f.parent === folder))
      .sort(byName),
    ds = dd.docs.filter((d) =>
      qq ? (d.title || '').toLowerCase().includes(qq) : d.folder === folder,
    );
  const ini = (n) =>
    n
      .replace(/[^\p{L}\p{N}]/gu, '')
      .slice(0, 3)
      .toUpperCase() || '#';
  const FSVG =
    '<svg class="fsvg" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden="true">' +
    '<path class="a" d="M0 26Q0 0 26 0H78Q92 0 102 11L116 28Q124 36 136 36H184Q210 36 210 62V271Q210 ' +
    '297 184 297H26Q0 297 0 271Z"/>' +
    '<path class="b" d="M0 84Q0 62 22 62H188Q210 62 210 84V271Q210 297 184 297H26Q0 297 0 271Z"/>' +
    '</svg>';
  const fmt = (t) =>
    new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const folderCell = (f) =>
    `<div class="cell">` +
    `<div class="tile folder" tabindex="0" data-d="folder" data-f="${f.id}">` +
    `${FSVG}<span class="fini">${esc(ini(f.name))}</span><span class="tact">` +
    `<button class="tb" data-d="renfolder" data-f="${f.id}" title="Rename">` +
    `${IC.pencil}</button><button class="tb" data-d="delfolder" data-f="${f.id}" title="Delete">` +
    `${IC.x}</button></span></div><div class="tname" title="${esc(f.name)}">` +
    `${esc(f.name)}</div></div>`;
  const fv = favSet(),
    docCell = (d) =>
      `<div class="cell">` +
      `<div class="tile doc" tabindex="0" data-d="openproj" data-c="${d.code}">` +
      `<span class="blank"></span><img class="th" data-id="${d.id}" alt="">` +
      `<span class="notch"></span><button class="favb${fv.has(d.id) ? ' on' : ''}" data-d="fav" data-c="${d.code}` +
      `" data-id="${d.id}" title="` +
      (fv.has(d.id) ? 'Remove from favorites' : 'Add to favorites') +
      `" aria-label="` +
      (fv.has(d.id) ? 'Remove from favorites' : 'Add to favorites') +
      `" aria-pressed="${fv.has(d.id)}"><svg viewBox="0 0 24 24">${DI.star}` +
      `</svg></button><span class="tact">` +
      `<button class="tb" data-d="renproj" data-c="${d.code}" title="Rename">` +
      `${IC.pencil}</button><button class="tb" data-d="moveproj" data-c="${d.code}" title="Move">&#8644;</button>` +
      `<button class="tb" data-d="delproj" data-c="${d.code}" title="Delete">` +
      `${IC.x}</button></span></div><div class="tname" title="${esc(d.title)}">` +
      `${esc(d.title)}</div><div class="tsub">` +
      (d.team
        ? esc(d.team) + ' &middot; '
        : dd.team && d.owner
          ? esc(d.owner) + ' &middot; '
          : '') +
      `${fmt(d.updated)}</div></div>`;
  if (favOpen) {
    const fl = dd.favs || [];
    $('dmain').innerHTML =
      '<h3>Favorites</h3><p class="favcap">' +
      fl.length +
      ' of ' +
      MAX_FAVS +
      ' favorites. Star a project to pin it here.</p>' +
      (fl.length
        ? '<div class="tiles">' + fl.map(docCell).join('') + '</div>'
        : '<p class="empty">No favorites yet. Hover a project and click its star to add it.</p>');
    loadThumbs(fl);
    return;
  }
  if (fs.length || ds.length)
    h += '<div class="tiles">' + fs.map(folderCell).join('') + ds.map(docCell).join('') + '</div>';
  if (!fs.length && !ds.length)
    h += qq
      ? dqRes && dqRes.q === qq && dqRes.r.length
        ? '<p class="empty" style="margin:18px 0 0">No project names match “' +
          esc(dq.trim()) +
          '”, but the text does.</p>'
        : '<p class="empty">No projects match “' + esc(dq.trim()) + '”.</p>'
      : '<p class="empty">Nothing here yet. Create a folder or a project to get started.</p>';
  if (qq.length >= 2 && dqRes && dqRes.q === qq && dqRes.r.length)
    h +=
      '<h3 class="dqh">Matches inside projects</h3><div class="dqr">' +
      dqRes.r
        .map(
          (p) =>
            `<div class="dqp"><div class="dqt" data-d="openproj" data-c="${esc(p.code)}">` +
            `<b>${esc(p.title)}</b>` +
            (p.team ? `<small>${esc(p.team)}</small>` : '') +
            `</div>` +
            p.hits
              .map(
                (x) =>
                  `<div class="dqh1" data-d="openproj" data-c="${esc(p.code)}" data-file="${esc(x.file)}" data-pos="${x.line}">` +
                  `<span class="dqf">${esc(x.file)}:${x.line}</span><span class="dqs">` +
                  `${esc(x.text.slice(0, x.at))}<mark>` +
                  `${esc(x.text.slice(x.at, x.at + x.len))}</mark>` +
                  `${esc(x.text.slice(x.at + x.len))}</span></div>`,
              )
              .join('') +
            (p.more ? `<small class="dqm">+ ${p.more} more</small>` : '') +
            '</div>',
        )
        .join('') +
      '</div>';
  const hadQ = document.activeElement && document.activeElement.id === 'dq',
    cp = hadQ ? document.activeElement.selectionStart : 0;
  $('dmain').innerHTML = h;
  loadThumbs(ds);
  if (hadQ) {
    const q = $('dq');
    q.focus();
    q.setSelectionRange(cp, cp);
  }
}
let dqRes = null,
  dqT;
$('dmain').addEventListener('input', (e) => {
  if (e.target.id === 'dq') {
    dq = e.target.value;
    renderDash();
    clearTimeout(dqT);
    const q = dq.trim().toLowerCase();
    if (q.length < 2) {
      dqRes = null;
      return;
    }
    dqT = setTimeout(async () => {
      try {
        const r = await api('GET', 'search?q=' + encodeURIComponent(q));
        if (dq.trim().toLowerCase() === q) {
          dqRes = { q, r };
          renderDash();
        }
      } catch {}
    }, 350);
  }
});
const setScope = (c) => {
  dq = '';
  updOpen = false;
  qnTab = false;
  scope = c;
  store.set('aau:scope', c);
  folder = null;
};
const dact = {
  wrapped: () => openWrapped(wrappedSeason() || undefined),
  teamact: (el) => teamActivity(el.dataset.t, el.dataset.n),
  pokeback: (el) => doPoke(el.dataset.e),
  scope: (el) => {
    inboxOpen = false;
    qnTab = false;
    updOpen = false;
    favOpen = false;
    setScope(el.dataset.s);
    return loadDash();
  },
  favs: () => {
    favOpen = true;
    qnTab = false;
    inboxOpen = false;
    updOpen = false;
    return loadDash();
  },
  fav: (el) => toggleFav(el.dataset.c, el.dataset.id),
  folder: (el) => {
    folder = el.dataset.f || null;
    renderDash();
  },
  async newproj(el) {
    const r0 = await askNewProject((el && el.dataset.tpl) || '');
    if (!r0) return;
    const r = await api('POST', 'doc', {
      title: r0.title,
      template: r0.template || undefined,
      team: scope || undefined,
      folder: folder || undefined,
    });
    await openProject(r.code);
  },
  async inbox() {
    inboxOpen = true;
    qnTab = false;
    updOpen = false;
    favOpen = false;
    await loadDash();
  },
  quicknotes() {
    qnTab = true;
    inboxOpen = false;
    updOpen = false;
    favOpen = false;
    renderDash();
    qnConnect()
      .then(() => qnTabPaint())
      .catch(() => {});
  },
  async updates() {
    updOpen = true;
    qnTab = false;
    inboxOpen = false;
    favOpen = false;
    await loadDash();
  },
  async markseen() {
    await api('POST', 'activity', {});
    await loadDash();
  },
  async clearnotes() {
    await api('DELETE', 'notes');
    await loadDash();
  },
  opennote(el) {
    return openProject(el.dataset.c);
  },
  async acceptinv(el) {
    const r = await api('POST', 'inbox/' + el.dataset.i + '/accept', {});
    toast('You joined ' + r.name);
    inboxOpen = false;
    setScope(r.code);
    await loadDash();
  },
  async declineinv(el) {
    await api('POST', 'inbox/' + el.dataset.i + '/decline', {});
    await loadDash();
  },
  async shareteam(el) {
    await openTeamSettings(el.dataset.t, !!el.dataset.focus);
  },
  importzip() {
    pickZips();
  },
  async newfolder() {
    const n = await askText('New folder', { placeholder: 'Folder name', ok: 'Create' });
    if (!n) return;
    await api('POST', 'folder', { name: n, team: scope || undefined, parent: folder || undefined });
    await loadDash();
  },
  async renfolder(el) {
    const f = dd.folders.find((x) => x.id === el.dataset.f),
      n = await askText('Rename folder', { value: f.name, ok: 'Rename' });
    if (!n) return;
    await api('PUT', 'folder/' + f.id, { name: n });
    await loadDash();
  },
  async delfolder(el) {
    const f = dd.folders.find((x) => x.id === el.dataset.f);
    if (
      !(await askConfirm(
        'Delete folder "' + f.name + '"?',
        'The folder must be empty to be deleted.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    await api('DELETE', 'folder/' + f.id);
    await loadDash();
  },
  async openproj(el) {
    await openProject(el.dataset.c);
    const fn = el.dataset.file;
    if (!fn) return;
    for (let i = 0; i < 50 && !(files && files.has(fn) && files.get(fn).length); i++)
      await new Promise((r) => setTimeout(r, 100));
    if (!files || !files.has(fn)) return;
    openFile(fn);
    const ln = Math.max(1, +el.dataset.pos || 1);
    if (view) {
      const d = view.state.doc,
        p = d.line(Math.min(ln, d.lines)).from;
      jumpTo(fn, p);
    }
  },
  async renproj(el) {
    const d = tileDoc(el.dataset.c),
      n = await askText('Rename project', { value: d.title, ok: 'Rename' });
    if (!n) return;
    await api('PUT', 'doc/' + d.code, { title: n });
    await loadDash();
  },
  // Move a project into a folder here, or to another team or My projects. Moving it to another
  // place asks you to type the name of a team first: the one it goes to, or the one it leaves.
  async moveproj(el) {
    const d = dd.docs.find((x) => x.code === el.dataset.c),
      here = dd.team ? dd.team.name : 'My projects';
    // a favorite from another team: its folders are not loaded, so move it from its own team
    if (!d)
      return toast(
        'Open ' + (tileDoc(el.dataset.c).team || 'My projects') + ' to move this project',
      );
    const opts = [{ v: '', t: here }]
      .concat(
        dd.folders
          .map((f) => ({
            v: f.id,
            t: [here, ...pathOf(f.id).map((x) => x.name)].join(' / '),
          }))
          .sort((a, b) => a.t.localeCompare(b.t)),
      )
      .concat(scope ? [{ v: 'to:', t: 'My projects' }] : [])
      .concat(
        dd.teams.filter((t) => t.code !== scope).map((t) => ({ v: 'to:' + t.code, t: t.name })),
      );
    const v = await askSelect('Move "' + d.title + '" to', opts, d.folder || '', 'Move');
    if (v === null) return;
    if (!v.startsWith('to:')) {
      await api('PUT', 'doc/' + d.code, { folder: v || null });
      await loadDash();
      return;
    }
    const to = v.slice(3),
      dest = to ? dd.teams.find((t) => t.code === to).name : 'My projects',
      word = to ? dest : dd.team.name, // the team that gets it, or the one that loses it
      msg =
        (dd.team ? `It leaves ${dd.team.name}, so the team no longer sees it. ` : '') +
        (to ? `Everyone in ${dest} can open and change it. ` : '') +
        `It goes to the top level of ${dest}. Anyone who has its link can still open it.`;
    if (!(await askType(`Move "${d.title}" to ${dest}?`, msg, word, { ok: 'Move', danger: false })))
      return;
    await api('POST', 'doc/' + d.code + '/move', { team: to || null });
    toast('Moved "' + d.title + '" to ' + dest);
    await loadDash();
  },
  async delproj(el) {
    const d = tileDoc(el.dataset.c);
    if (
      !(await askConfirm(
        'Delete project "' + d.title + '"?',
        'Its files and its history are deleted for everyone. This cannot be undone.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    await api('DELETE', 'doc/' + d.code);
    await loadDash();
  },
  async newteam() {
    const n = await askText('Create a team', { placeholder: 'Team name', ok: 'Create' });
    if (!n) return;
    const r = await api('POST', 'team', { name: n });
    inboxOpen = false;
    setScope(r.code);
    await loadDash();
  },
  async jointeam() {
    const c = (
      (await askText('Join a team', { placeholder: 'Team code', ok: 'Join' })) || ''
    ).toUpperCase();
    if (!c) return;
    const r = await api('POST', 'team/' + c + '/join', {});
    inboxOpen = false;
    setScope(r.code);
    await loadDash();
  },
  async leaveteam() {
    if (
      !(await askConfirm('Leave this team?', 'You can rejoin later with the team code.', {
        ok: 'Leave',
        danger: true,
      }))
    )
      return;
    await api('POST', 'team/' + scope + '/leave', {});
    setScope('');
    await loadDash();
  },
  async opencode() {
    const v = $('dcode').value.trim();
    if (v) await openProject(v);
  },
};
$('dash').addEventListener('click', async (e) => {
  const el = e.target.closest('[data-d]');
  if (!el) return;
  try {
    await dact[el.dataset.d](el);
  } catch (x) {
    toast(x.message);
  }
});
$('dash').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'dcode') dact.opencode().catch((x) => toast(x.message));
  else if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('tile'))
    e.target.click();
});
$('back').onclick = showDash;
$('share').onclick = () => {
  if (proj) shareCurrent().catch((x) => toast(x.message));
};
document
  .querySelectorAll('.lg')
  .forEach((i) => (i.src = document.querySelector('link[rel=icon]').href));
setMode('dash');
