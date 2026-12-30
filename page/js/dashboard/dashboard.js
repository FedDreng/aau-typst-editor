/*
 * The home page: your teams in the side bar, folders and projects in the main
 * area, searching, and the Back and Share buttons. How it looks is in
 * dashboard-view.js.
 */

let dq = '',
  mode = 'dash',
  scope = store.get('aau:scope') || '',
  folder = null,
  dd = null,
  homeOn = false, // the Dashboard is open (home.js)
  homeData = null;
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
// The address without the project's code. (Emptying location.hash would leave a # behind.) It is a
// new step in the browser's history, so Back leads to the project again.
function plainAddress() {
  const url = location.pathname + location.search;
  if (location.hash) history.pushState(null, '', url);
  else if (location.href.endsWith('#')) history.replaceState(null, '', url);
}
// Leaves the project: to the Projects page, or to the Dashboard.
async function showDash(home) {
  homeOn = !!home;
  if (thumbT) uploadThumb();
  teardown();
  plainAddress();
  setMode('dash');
  document.body.classList.add('wsLoad');
  try {
    await loadDash();
  } finally {
    document.body.classList.remove('wsLoad');
  }
}
async function loadDash(quiet) {
  // the Dashboard's own answer is asked for at the same time, so opening it waits only once
  const home = homeOn && !quiet ? homeLoad() : null,
    saves = teamSaves;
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
  // you moved a team in the meantime: the answer still has the old order
  if (dd && (teamSaving || saves !== teamSaves))
    Object.assign(nd, { teams: dd.teams, teamFolders: dd.teamFolders });
  const same = quiet && dd && JSON.stringify(nd) === JSON.stringify(dd);
  if (same && !homeOn) return; // (the Dashboard has more to ask for)
  if (quiet && $('dmain').querySelector('.dd.open')) return; // somebody is choosing in a menu
  dd = nd;
  setTimeout(wsPrefetch, 0);
  qnConnect().catch(() => {}); // for the Quick notes tab and its count
  if (homeOn) await (home || homeLoad(same));
  if (folder && !dd.folders.some((f) => f.id === folder)) folder = null;
  renderDash();
}
// the project behind a tile: one in the team (or My projects) that is open, a favorite, or one on
// the Dashboard
const tileDoc = (c) =>
  [dd.docs, dd.favs || [], homeData ? homeData.docs : []].flat().find((x) => x.code === c);
function pathOf(id) {
  const out = [];
  let f = dd.folders.find((x) => x.id === id);
  while (f) {
    out.unshift(f);
    f = dd.folders.find((x) => x.id === f.parent);
  }
  return out;
}
// the order of the projects: your own choice, kept in this browser for every team
const SORTS = [
  ['new', 'Last changed'],
  ['old', 'Oldest first'],
  ['az', 'Name A–Z'],
  ['za', 'Name Z–A'],
  ['by', 'Made by'], // only in a team: your own projects are all made by you
];
const sortsHere = () => SORTS.filter(([k]) => k !== 'by' || dd.team);
function sortNow() {
  const k = store.get('aau:sort');
  return sortsHere().some((x) => x[0] === k) ? k : 'new';
}
// "Report 2" comes before "Report 10"
const cmpName = (a, b) => (a || '').localeCompare(b || '', undefined, { numeric: true });
const SORT_FN = {
  new: (a, b) => b.updated - a.updated,
  old: (a, b) => a.updated - b.updated,
  az: (a, b) => cmpName(a.title, b.title),
  za: (a, b) => cmpName(b.title, a.title),
  by: (a, b) => cmpName(a.owner, b.owner) || b.updated - a.updated,
};
ddOn.dsort = (k) => {
  store.set('aau:sort', k);
  renderDash();
  const b = $('dmain').querySelector('.dsort .ddb');
  if (b) b.focus(); // the list was drawn again, so the button is a new one
};
/* The page you are on is kept for as long as this browser tab is open, so a reload stays there and
   a new tab starts on the Dashboard. (A project is in the address.) */
function keepPlace() {
  const page = homeOn ? 'home' : qnTab ? 'notes' : favOpen ? 'favs' : 'projects';
  try {
    sessionStorage.setItem('aau:place', JSON.stringify({ page, scope, folder }));
  } catch {}
}
// → the page to open after a reload; its team and folder are set
function lastPlace() {
  let p = null;
  try {
    p = JSON.parse(sessionStorage.getItem('aau:place'));
  } catch {}
  if (!p) return 'home';
  scope = p.scope || '';
  folder = p.folder || null;
  qnTab = p.page === 'notes';
  favOpen = p.page === 'favs';
  return p.page;
}
function forgetPlace() {
  try {
    sessionStorage.removeItem('aau:place');
  } catch {}
}
let dashPage = ''; // which page is showing
function renderDash() {
  renderDash0();
  if (dd && mode === 'dash') keepPlace();
  // another page starts at its top; the same one, drawn again, stays where it was
  const page = [homeOn, favOpen, qnTab, scope, folder].join();
  if (page !== dashPage) $('dmain').scrollTop = $('dash').scrollTop = 0;
  dashPage = page;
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
// The projects of a team (or your own) are showing, not the Dashboard, Favorites or Quick
// notes. Those are about all your teams, so they have no tabs at the top.
const onTeamPage = () => !homeOn && !favOpen && !qnTab;
function renderDash0() {
  if (!dd || mode !== 'dash') return;
  const a = document.activeElement;
  if (a && $('dash').contains(a) && a.tagName === 'INPUT' && a.id !== 'dq') return; // typing
  $('dside').innerHTML = sideHtml();
  if (homeOn) homePaint();
  else if (qnTab) $('dmain').innerHTML = qnTabHtml();
  else if (favOpen) {
    $('dmain').innerHTML = favoritesHtml(dd.favs || []);
    loadThumbs(dd.favs || []);
  } else renderProjects();
}
// The folders and projects of a team, or your own.
function renderProjects() {
  const q = dq.trim().toLowerCase(),
    found = (name) => (name || '').toLowerCase().includes(q),
    // (short words are not looked for inside projects)
    hits = q.length >= 2 && dqRes && dqRes.q === q ? dqRes.r : [];
  const folders = dd.folders
      .filter((f) => (q ? found(f.name) : f.parent === folder))
      // folders stay first and go by name; only Z–A turns them around
      .sort((a, b) => (sortNow() === 'za' ? cmpName(b.name, a.name) : cmpName(a.name, b.name))),
    docs = dd.docs
      .filter((d) => (q ? found(d.title) : d.folder === folder))
      .sort(SORT_FN[sortNow()]),
    tiles = [...folders.map(folderTile), ...docs.map(projectTile)];
  // drawing it again would take the cursor out of the search box
  const box = document.activeElement && document.activeElement.id === 'dq',
    cursor = box ? document.activeElement.selectionStart : 0;
  $('dmain').innerHTML =
    (dd.team ? teamHeadHtml(dd.team) : '') +
    crumbsHtml() +
    toolsHtml() +
    (tiles.length ? tilesHtml(tiles) : nothingHtml(hits)) +
    (hits.length ? hitsHtml(hits) : '');
  loadThumbs(docs);
  if (box) {
    $('dq').focus();
    $('dq').setSelectionRange(cursor, cursor);
  }
}
let dqRes = null, // the projects with that text in them: { q, r }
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
  homeOn = false;
  dq = '';
  qnTab = false;
  scope = c;
  store.set('aau:scope', c);
  folder = null;
  keepPlace();
};
const dact = {
  wrapped: () => openWrapped(wrappedSeason() || undefined),
  teamact: (el) => teamActivity(el.dataset.t, el.dataset.n),
  pokeback: (el) => doPoke(el.dataset.e),
  scope: (el) => {
    favOpen = false;
    setScope(el.dataset.s);
    return loadDash();
  },
  teamfold: (el) => toggleTeamFolder(el.dataset.tf),
  favs: () => {
    homeOn = false;
    favOpen = true;
    qnTab = false;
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
  quicknotes() {
    homeOn = false;
    qnTab = true;
    favOpen = false;
    renderDash();
    qnConnect()
      .then(() => qnTabPaint())
      .catch(() => {});
  },
  async markseen() {
    await api('POST', 'activity', {});
    await loadDash();
  },
  opennote(el) {
    return openProject(el.dataset.c);
  },
  async acceptinv(el) {
    const r = await api('POST', 'inbox/' + el.dataset.i + '/accept', {});
    toast('You joined ' + r.name);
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
        'It disappears for everyone, and its links stop working. ' +
          'You can restore it from the trash for 30 days.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    await api('DELETE', 'doc/' + d.code);
    toast('Moved to the trash');
    await loadDash();
  },
  trash: () => openTrash(),
  async newteam() {
    const n = await askText('Create a team', { placeholder: 'Team name', ok: 'Create' });
    if (!n) return;
    const r = await api('POST', 'team', { name: n });
    setScope(r.code);
    await loadDash();
  },
  async opencode() {
    const v = $('dcode').value.trim();
    if (v) await openCode(v);
  },
};
// Opens what a code (or a pasted link) belongs to: a project, or a team. The two look the same, so
// nobody has to know which one they were given.
async function openCode(text) {
  const c = text.split('#').pop().replace(/\s/g, '').toUpperCase(),
    none = (e) => {
      if (e.status !== 404) throw e;
    };
  if (!/^[A-Z0-9]{4,16}$/.test(c)) throw new Error('That does not look like a code');
  const showTeam = (code) => {
    favOpen = false;
    setScope(code);
    return loadDash();
  };
  const mine = dd.teams.find((t) => t.join === c || t.code === c);
  if (mine) return showTeam(mine.code); // you are in it already
  if (await openProject(c).then(() => true, none)) return;
  const team = await api('GET', 'team/' + c).catch(none);
  if (!team) throw new Error('No project or team has that code');
  const ok = await askConfirm(
    'Join "' + team.name + '"?',
    'This is a team code. You get all of its projects, and the others see that you are in it.',
    { ok: 'Join team' },
  );
  if (!ok) return;
  const { code } = await api('POST', 'team/' + c + '/join', {});
  toast('You joined ' + team.name);
  await showTeam(code);
}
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
$('back').onclick = () => showDash();
$('share').onclick = () => {
  if (proj) shareCurrent().catch((x) => toast(x.message));
};
document
  .querySelectorAll('.lg')
  .forEach((i) => (i.src = document.querySelector('link[rel=icon]').href));
setMode('dash');
