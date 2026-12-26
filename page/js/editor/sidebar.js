/*
 * The editor's side bar: the file tree, version control and GitHub (push, pull,
 * choosing a repository), and the panel behind each button of the rail.
 */

const body = $('side-body'),
  side = $('side');
const fld = (l, v) => `<label>${l}</label><input readonly value="${esc(v)}" data-sel>`;
const say = (m) => {
  note = m;
  render(true);
  setTimeout(() => {
    if (note === m) {
      note = '';
      render(true);
    }
  }, 4000);
};
function presenceDots(name) {
  if (!provider) return '';
  return [...provider.awareness.getStates().values()]
    .filter((s) => s.user && s.file === name)
    .map(
      (s) =>
        `<span class="dot" title="${esc(s.user.name)}" style="background:${safeColor(s.user.color) || '#2563eb'}"></span>`,
    )
    .join('');
}
const IC = {
  fold:
    '<svg viewBox="0 0 24 24">' +
    '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 ' +
    '1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>',
  open:
    '<svg viewBox="0 0 24 24">' +
    '<path d="M3 17.5V6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7V10M3 17.5 5.2 11a1.5 ' +
    '1.5 0 0 1 1.4-1h14.2a1 1 0 0 1 1 1.3l-1.9 6.2a1.5 1.5 0 0 1-1.4 1H4.5A1.5 1.5 0 0 1 3 17.5z"/>' +
    '</svg>',
  doc:
    '<svg viewBox="0 0 24 24">' +
    '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19"/>' +
    '</svg>',
  img:
    '<svg viewBox="0 0 24 24">' +
    '<rect x="3.5" y="5" width="17" height="14" rx="2"/>' +
    '<circle cx="9" cy="10" r="1.6"/>' +
    '<path d="m4 17 5-4.5 3.5 3L15 13l5 4.5"/></svg>',
  eye:
    '<svg viewBox="0 0 24 24">' +
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/>' +
    '<circle cx="12" cy="12" r="2.8"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/></svg>',
};
IC.pencil =
  '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4"/></svg>';
IC.newfile =
  '<svg viewBox="0 0 24 24">' +
  '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19M12 11.5v6M9 14.5h6"/>' +
  '</svg>';
IC.newdir =
  '<svg viewBox="0 0 24 24">' +
  '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 ' +
  '1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 10.5v5M9.5 13h5"/></svg>';
IC.upload =
  '<svg viewBox="0 0 24 24">' +
  '<path d="M12 15V4.5M7.5 9 12 4.5 16.5 9M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15"/>' +
  '</svg>';
IC.check = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
IC.undo =
  '<svg viewBox="0 0 24 24"><path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2"/></svg>';
IC.cmtplus =
  '<svg viewBox="0 0 24 24">' +
  '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 ' +
  '4v-4h0A1.5 1.5 0 0 1 4 14.5zM12 7.5v6M9 10.5h6"/></svg>';
const fileIcon = (n, t) =>
  /\.final$/i.test(n)
    ? '<span class="txi" title="Screenplay">&#127916;</span>'
    : t === 'a'
      ? /\.(png|jpe?g|gif|svg|webp)$/i.test(n)
        ? IC.img
        : IC.doc
      : /\.(bib)$/i.test(n)
        ? '<span class="txi">TeX</span>'
        : /\.(csv|json|txt|ya?ml)$/i.test(n)
          ? '<span class="txi">{ }</span>'
          : IC.doc;
function treeHtml(ed) {
  const root = { dirs: {}, items: [] };
  const ensure = (p) => {
    let n = root;
    for (const part of p.split('/').filter(Boolean))
      n = n.dirs[part] = n.dirs[part] || { dirs: {}, items: [] };
    return n;
  };
  const put = (n, t) => {
    const i = n.lastIndexOf('/');
    (i < 0 ? root : ensure(n.slice(0, i))).items.push({ n, t, b: n.slice(i + 1) });
  };
  files.forEach((_, n) => put(n, 'f'));
  assets.forEach((_, n) => put(n, 'a'));
  if (dirs) dirs.forEach((_, d) => ensure(d));
  const act = (a, p, t, ic) =>
      `<button class="ia" data-act="${a}" data-p="${esc(p)}" title="${t}">${ic}</button>`,
    drag = ed ? ' draggable="true"' : ''; // editors can drag files and folders (move-files.js)
  const walk = (node, path) => {
    // folders and files are listed together, alphabetically, like the Typst editor
    const rows = Object.keys(node.dirs)
      .map((d) => ({ k: d, dir: true }))
      .concat(node.items.map((it) => ({ k: it.b, it })));
    rows.sort((a, b) => a.k.toLowerCase().localeCompare(b.k.toLowerCase()));
    let h = '';
    for (const r of rows) {
      if (r.dir) {
        const d = r.k,
          p = path ? path + '/' + d : d,
          closed = closedDirs.has(p);
        h +=
          `<div class="tr dir" tabindex="0" role="button" data-act="toggledir" data-p="${esc(p)}" data-dir="${esc(p)}"` +
          `${drag}><span class="ico">${closed ? IC.fold : IC.open}</span>` +
          `<span class="nm">${esc(d)}</span>` +
          (ed
            ? `<span class="ias">` +
              act('dirnew', p, 'New file in this folder', IC.plus) +
              act('dirup', p, 'Upload into this folder', IC.up) +
              `${act('deldir', p, 'Delete folder', IC.x)}</span>`
            : '') +
          `</div>`;
        if (!closed) h += `<div class="kids">${walk(node.dirs[d], p)}</div>`;
      } else {
        const it = r.it;
        if (it.t === 'f')
          h +=
            `<div class="tr ${it.n === active && !viewing ? 'on' : ''}" tabindex="0" role="button" data-act="file" data-n="` +
            `${esc(it.n)}" title="${esc(it.n)}"${drag}><span class="ico">` +
            `${fileIcon(it.n, 'f')}</span><span class="nm">${presenceDots(it.n)}` +
            `${esc(it.b)}</span>` +
            rowActs(it, ed) +
            `</div>`;
        else
          h +=
            `<div class="tr asset ${it.n === viewing ? 'on' : ''}" tabindex="0" role="button" data-act="viewasset" data-n="` +
            `${esc(it.n)}" title="${esc(it.n)}"${drag}><span class="ico">` +
            `${fileIcon(it.n, 'a')}</span><span class="nm">${esc(it.b)}</span>` +
            `<span class="ias">${dlAct(it.n)}` +
            (ed
              ? `<button class="ia" data-act="renasset" data-n="${esc(it.n)}` +
                `" title="Rename" aria-label="Rename">${IC.pencil}</button>` +
                `<button class="ia" data-act="delasset" data-n="${esc(it.n)}" title="Delete">` +
                `${IC.x}</button>`
              : '') +
            '</span>' +
            `</div>`;
      }
    }
    return h;
  };
  return `<div class="tree">${walk(root, '')}</div>`;
}
const GHI =
  '<svg class="gh" viewBox="0 0 24 24" fill="currentColor">' +
  '<path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.8-1.3-1.8-1-.7.1-.7.1-.7 ' +
  '1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 ' +
  '1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.7 1.7.2 ' +
  '2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3"/>' +
  '</svg>';
const GI = {
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  dots:
    '<svg viewBox="0 0 24 24" fill="currentColor">' +
    '<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/>' +
    '<circle cx="19" cy="12" r="1.8"/></svg>',
  repo:
    '<svg viewBox="0 0 24 24">' +
    '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>' +
    '</svg>',
  lock:
    '<svg viewBox="0 0 24 24">' +
    '<rect x="5" y="11" width="14" height="9" rx="2"/>' +
    '<path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  search:
    '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  check: '<svg class="ck" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
};
let ghInfo = null,
  ghMenu = false,
  ghPoll = 0;
const repoName = (u) => String(u || '').replace(/^https?:\/\/[^/]+\//, '');
function ghHtml(ed) {
  if (!remoteInfo) return '<p class="hint">Loading…</p>';
  const r = remoteInfo.remote,
    g = ghInfo,
    ri = remoteInfo,
    con = ri.hasToken && g && g.configured;
  const canManage = con && ed && (!r || ri.linkedByMe || !ri.linkedByConnected);
  let h = '<div class="ghc"><div class="ghh">' + GHI + '<b>GitHub</b>';
  if (con) {
    h +=
      (g.login
        ? `<span class="ghu" title="Connected as ${esc(g.login)}">@${esc(g.login)}</span>`
        : '') +
      `<button class="ib" data-act="ghmenu" title="More" aria-label="More">${GI.dots}</button>`;
    if (ghMenu)
      h +=
        '<div class="ghmenu">' +
        (r && ed && ri.canSync
          ? '<button data-act="gitreplace">Replace with the repository version</button>' +
            '<button class="dg" data-act="gitforce">Force push to GitHub…</button>'
          : '') +
        (r && canManage ? '<button data-act="unlink">Unlink this repository</button>' : '') +
        '<button class="dg" data-act="ghdisc">Disconnect GitHub</button></div>';
  }
  h += '</div>';
  if (!g || !g.configured)
    h +=
      '<p class="warn" style="margin-top:10px">The GitHub App has not been set ' +
      'up on this server yet. Whoever runs the server needs to follow the "GitHub ' +
      '(optional)" steps in the hosting guide (/docs/hosting).</p>';
  else if (!r) {
    if (!ed)
      h += '<p class="hint" style="margin-top:8px">This project is not linked to a repository.</p>';
    else if (!con)
      h +=
        '<button class="primary big" data-act="ghconnect">' +
        GHI.replace('class="gh"', '') +
        'Connect GitHub</button>' +
        '<p class="hint" style="margin-top:8px">You sign in on GitHub and allow the ' +
        'app, and pick which repositories it may use. Your password is never shared ' +
        'with this server. Once the project is linked, everyone who can edit it can ' +
        'push and pull without their own GitHub account.</p>';
    else
      h +=
        '<p class="hint" style="margin-top:10px">Pick the repository this project ' +
        'should back up to and sync with. Everyone who can edit the project will ' +
        'be able to push and pull through your connection.</p>' +
        '<button class="primary big" data-act="ghpick">Choose repository</button>';
  } else {
    h +=
      `<div class="rrepo">${GI.repo}<a href="${esc(r.url)}" target="_blank" rel="noopener">` +
      `${esc(repoName(r.url))}</a></div><span class="pill">branch <b>` +
      `${esc(r.branch)}</b></span>` +
      lastPushHtml(ri);
    if (vcBusy)
      h += `<p class="st" style="margin-top:12px"><span class="spin"></span>${esc(vcBusy)}</p>`;
    else if (ed && ri.canSync)
      h +=
        `<div class="gbtns"><button class="primary" data-act="gitpush">${GI.up}` +
        `Push</button><button data-act="gitpull">${GI.down}Pull</button></div>`;
    else if (ed)
      h +=
        `<p class="warn" style="margin-top:12px">${esc(ri.linkedBy || 'Someone')}` +
        ` linked this repository and needs to connect GitHub again before anyone ` +
        `can push or pull.` +
        (con ? ' Or choose a repository yourself.' : '') +
        `</p>`;
    if (!vcBusy && ed && ri.canSync && !ri.linkedByMe && ri.linkedByConnected)
      h += `<p class="hint">Syncing through ${esc(ri.linkedBy)}'s GitHub connection. You do not need your own.</p>`;
    if (!vcBusy && canManage)
      h += '<button class="link" data-act="ghpick">Change repository or branch</button>';
    if (!vcBusy && ed && !con)
      h +=
        `<button class="link" data-act="ghconnect" style="display:block;margin-top:6px">` +
        (ri.linkedByMe ? 'Reconnect GitHub' : 'Connect your own GitHub') +
        `</button>`;
  }
  return h + '</div>';
}
// "Last pushed 2 h ago by Ana" under the repository. The time is kept in data-t, so the
// timer below can count it up without drawing the whole panel again.
function lastPushHtml(ri) {
  if (!ri.pushedAt) return '<p class="hint ghlast">Not pushed from here yet</p>';
  const who = ri.pushedBy ? ' by ' + esc(ri.pushedBy) : '';
  return (
    `<p class="hint ghlast" title="${esc(new Date(ri.pushedAt).toLocaleString())}">` +
    `Last pushed <span data-t="${ri.pushedAt}">${pushAgo(ri.pushedAt)}</span>${who}</p>`
  );
}
function pushAgo(t) {
  const s = Math.max(0, (Date.now() - t) / 1000),
    n = (v, w) => Math.round(v) + ' ' + w + (Math.round(v) === 1 ? '' : 's') + ' ago';
  if (s < 45) return 'just now';
  if (s < 3600) return n(s / 60, 'minute');
  if (s < 86400) return n(s / 3600, 'hour');
  if (s < 86400 * 60) return n(s / 86400, 'day');
  return 'on ' + new Date(t).toLocaleDateString();
}
setInterval(() => {
  for (const el of document.querySelectorAll('.ghlast [data-t]'))
    el.textContent = pushAgo(+el.dataset.t);
}, 30000);
document.addEventListener('click', (e) => {
  if (ghMenu && !e.target.closest('.ghmenu,[data-act=ghmenu]')) {
    ghMenu = false;
    if (sideTab === 'vc') render(true);
  }
});
function ghOpenAuth(url) {
  const w = window.open(url, 'ghconnect', 'width=640,height=760');
  if (!w) window.open(url, '_blank');
}
function openRepoPicker() {
  const cur = remoteInfo && remoteInfo.remote;
  return modal((c, done) => {
    c.classList.add('wide', 'rp');
    let repos = null,
      err = '',
      sel = null,
      q = '',
      polling = 0,
      gone = false;
    c.innerHTML =
      `<b>Choose a repository</b>` +
      `<p class="mm">Only repositories the GitHub App can access are listed.</p>` +
      `<div class="rps">${GI.search}` +
      `<input type="text" id="rq" placeholder="Search your repositories" autocomplete="off" spellcheck="false">` +
      `</div><div class="rpl" id="rpl"></div><div class="rpf"><span id="rpmsg">` +
      `</span><span>` +
      `<button class="link" id="rpadd">Add repositories on GitHub</button> · <button class="link" id="rpref">Refresh</button>` +
      `</span></div><div class="rpbr" id="rpbr" hidden>` +
      `<label for="rbr">Branch</label><input id="rbr" spellcheck="false"></div>` +
      `<div class="row"><button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok" disabled>Link repository</button>` +
      `</div>`;
    const list = c.querySelector('#rpl'),
      ok = c.querySelector('[data-r=ok]'),
      msg = c.querySelector('#rpmsg');
    const paint = () => {
      if (repos === null && !err) {
        list.innerHTML = '<div class="rpe"><span class="spin"></span>Loading repositories…</div>';
        return;
      }
      if (err) {
        list.innerHTML = `<div class="rpe">${esc(err)}<br><button data-r="retry">Try again</button></div>`;
        list.querySelector('[data-r=retry]').onclick = load;
        return;
      }
      const f = repos.map((x, i) => ({ x, i })).filter((o) => o.x.full.toLowerCase().includes(q));
      if (!repos.length) {
        list.innerHTML =
          '<div class="rpe">The app cannot see any repositories yet.<br>Add one on ' +
          'GitHub; this list updates by itself when you are done.<br>' +
          '<button class="primary" data-r="add">Add repositories on GitHub</button>' +
          '</div>';
        list.querySelector('[data-r=add]').onclick = add;
        return;
      }
      if (!f.length) {
        list.innerHTML = '<div class="rpe">No repository matches “' + esc(q) + '”.</div>';
        return;
      }
      list.innerHTML = f
        .map(
          ({ x, i }) =>
            `<button class="rpi${sel === i ? ' on' : ''}" data-i="${i}">` +
            `${x.private ? GI.lock : GI.repo}<span class="nm">${esc(x.full)}` +
            (cur && cur.url === x.url ? ' <small>(linked now)</small>' : '') +
            `</span>` +
            (x.private ? '<span class="pill">Private</span>' : '') +
            `${sel === i ? GI.check : ''}</button>`,
        )
        .join('');
    };
    const choose = (i) => {
      sel = i;
      c.querySelector('#rpbr').hidden = false;
      const same = cur && cur.url === repos[i].url;
      c.querySelector('#rbr').value = same ? cur.branch : repos[i].branch;
      ok.disabled = false;
      paint();
    };
    const load = async () => {
      err = '';
      if (!polling) repos = null;
      paint();
      try {
        const r = await api('GET', 'github/repos');
        if (gone) return;
        const was = repos && repos.length;
        repos = r.repos;
        if (sel === null && cur) {
          const i = repos.findIndex((x) => x.url === cur.url);
          if (i >= 0) choose(i);
        }
        if (polling && repos.length && !was) {
          polling = 0;
          msg.textContent = '';
        }
      } catch (e) {
        if (!gone) err = e.message;
      }
      paint();
    };
    const poll = async () => {
      const my = ++polling,
        t0 = Date.now();
      msg.innerHTML = '<span class="spin"></span>Waiting for GitHub…';
      const tick = async () => {
        if (gone || my !== polling) return;
        if (Date.now() - t0 > 5 * 60000) {
          polling = 0;
          msg.textContent = '';
          return;
        }
        try {
          const r = await api('GET', 'github/repos');
          if (!gone && my === polling && r.repos.length !== (repos || []).length) {
            repos = r.repos;
            polling = 0;
            msg.textContent = 'List updated';
            paint();
            return;
          }
        } catch {}
        setTimeout(tick, 3000);
      };
      setTimeout(tick, 3000);
    };
    const add = async () => {
      try {
        const r = await api('POST', 'github/install', {});
        ghOpenAuth(r.url);
        poll();
      } catch (e) {
        toast(e.message);
      }
    };
    c.querySelector('#rpadd').onclick = add;
    c.querySelector('#rpref').onclick = () => {
      polling = 0;
      msg.textContent = '';
      load();
    };
    c.querySelector('#rq').addEventListener('input', (e) => {
      q = e.target.value.trim().toLowerCase();
      paint();
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) choose(+b.dataset.i);
    });
    c.querySelector('[data-r=x]').onclick = () => {
      gone = true;
      done(null);
    };
    const link = async () => {
      if (sel === null) return;
      const x = repos[sel],
        branch = (c.querySelector('#rbr').value || 'main').trim();
      ok.disabled = true;
      try {
        remoteInfo = await api('PUT', 'git/' + proj.code + '/remote', { url: x.url, branch });
        gone = true;
        done(true);
        render(true);
        toast('Linked to ' + x.full);
      } catch (e) {
        toast(e.message);
        ok.disabled = false;
      }
    };
    ok.onclick = link;
    c.querySelector('#rbr').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        link();
      }
    });
    const mo = new MutationObserver(() => {
      if (!document.body.contains(c)) {
        gone = true;
        mo.disconnect();
      }
    });
    mo.observe(document.body, { childList: true });
    c.querySelector('#rq').focus();
    load();
  });
}
async function loadRemote() {
  if (!proj) return;
  try {
    remoteInfo = await api('GET', 'git/' + proj.code + '/remote');
  } catch {
    remoteInfo = null;
  }
  try {
    ghInfo = await api('GET', 'github/status');
  } catch {
    ghInfo = null;
  }
  render(false);
}
function updateGitBtn() {
  const w = $('gitwrap'),
    r = remoteInfo && remoteInfo.remote,
    show = !!(mode === 'editor' && proj && proj.canEdit && r && remoteInfo.canSync);
  w.style.display = show ? '' : 'none';
  if (!show) return;
  const gi = w.querySelector('.gi');
  if (vcBusy) gi.innerHTML = '<span class="spin"></span>';
  else if (!gi.querySelector('svg')) gi.innerHTML = GHI.replace('class="gh"', '');
  const nm = repoName(r.url) + ' (' + r.branch + ')';
  const last = remoteInfo.pushedAt ? ' · last pushed ' + pushAgo(remoteInfo.pushedAt) : '';
  w.title = vcBusy || 'GitHub: ' + nm + last;
  $('gitpush').title = 'Push to ' + nm;
  $('gitpull').title = 'Pull from ' + nm;
  w.classList.toggle('busy', !!vcBusy);
}
$('gitpush').onclick = async () => {
  try {
    await acts.gitpush();
  } catch (x) {
    toast(x.message);
  }
};
$('gitpull').onclick = async () => {
  try {
    await acts.gitpull();
  } catch (x) {
    toast(x.message);
  }
};
function render(force) {
  updateGitBtn();
  const a = document.activeElement,
    keep =
      a && body.contains(a) && a.id ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  if (
    !force &&
    a &&
    body.contains(a) &&
    (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') &&
    !a.readOnly
  )
    return;
  if (!me) {
    body.innerHTML = '';
    return;
  }
  let h = '';
  if (proj) {
    const ed = proj.canEdit;
    $('htitle').textContent = proj.title || '';
    document
      .querySelectorAll('#rail [data-tab]')
      .forEach((b) => b.classList.toggle('on', b.dataset.tab === sideTab));
    document.querySelector('#rail [data-tab=comments]').style.display = proj.canComment
      ? ''
      : 'none';
    document.querySelector('#rail [data-tab=script]').style.display = spHasFinal() ? '' : 'none';
    if (sideTab === 'script' && !spHasFinal()) sideTab = 'files';
    for (const b of ['cbtn', 'sbtn'])
      $(b).style.display = proj.canComment ? 'inline-flex' : 'none';
    toolVis();
    if (sideTab === 'comments' && !proj.canComment) sideTab = 'files';
    if (sideTab === 'files') {
      h +=
        `<div class="fh"><h3>Files</h3>` +
        (ed
          ? `<span class="fbtns">` +
            `<button class="ib" data-act="newfile" title="New file or folder" aria-label="New file or folder">` +
            `${IC.newfile}</button>` +
            `<button class="ib" data-act="newdir" title="New folder" aria-label="New folder">` +
            `${IC.newdir}</button>` +
            `<button class="ib" data-act="upload" title="Upload files" aria-label="Upload files">` +
            `${IC.upload}</button></span>`
          : '') +
        `</div>` +
        treeHtml(ed);
    } else if (sideTab === 'comments') {
      h += commentsHtml();
    } else if (sideTab === 'script') {
      h += '<div id="spside"></div>';
    } else if (sideTab === 'search') {
      h += searchHtml();
    } else if (sideTab === 'chat') {
      h += chatHtml();
    } else if (sideTab === 'pkgs') {
      h += pkgsHtml();
    } else if (sideTab === 'bookmarks') {
      h += bmHtml();
    } else if (sideTab === 'outline') {
      h += '<h3>Outline</h3><div id="olist"></div>';
    } else if (sideTab === 'settings') {
      h += '<h3>Project settings</h3>';
      h += ed
        ? `<label>Name</label><input id="ptitle" value="${esc(proj.title)}">`
        : `<p><b>${esc(proj.title)}</b></p>`;
      h += mainSettingHtml(ed);
      h +=
        (ed
          ? fld('Edit code', proj.code) + fld('Supervisor code (can only comment)', proj.supCode)
          : '') +
        fld('View-only code', proj.viewCode) +
        '<div class="row" style="flex-wrap:wrap;gap:0 6px"><button data-act="copylink">Copy view link</button>' +
        (ed ? '<button data-act="copysup">Copy supervisor link</button>' : '') +
        '<button data-act="sharedlg">Invite to team</button>' +
        (ed && proj.own ? '<button data-act="newcodes">New codes…</button>' : '') +
        '</div>' +
        (ed ? supPagesHtml() : '');
    } else {
      h += '<h3>Version control</h3>';
      if (ed)
        h +=
          '<div class="row"><input id="cmsg" placeholder="Commit message">' +
          '<button data-act="commit">Commit</button></div>';
      h += '<h3>GitHub</h3><div class="gh">' + ghHtml(ed) + '</div>';
      if (ed) h += autoVersHtml();
      h +=
        '<h3>Commits</h3>' +
        (commits
          .map(
            (c) =>
              `<button class="nm item" style="display:block;width:100%" data-act="showcommit" data-oid="${c.oid}" title="` +
              `${c.oid.slice(0, 7)}">${esc(c.message.split('\n')[0])}<br>` +
              `<small style="color:var(--muted)">${esc(c.author)} · ` +
              `${new Date(c.time * 1000).toLocaleString()}</small></button>`,
          )
          .join('') || '<p>No commits yet.</p>');
    }
  } else h += '<p>No project open.</p>';
  if (note) h += `<p class="note">${esc(note)}</p>`;
  body.innerHTML = h;
  if (sideTab === 'script') {
    spSideSig = '';
    spSidePaint(true);
    body.scrollTop = spSideScroll;
  }
  body.classList.toggle('chatmode', sideTab === 'chat' && !!proj);
  if (keep) {
    const el = $(keep.id);
    if (el && el !== document.activeElement) {
      try {
        el.focus({ preventScroll: true });
        if (keep.s != null) el.setSelectionRange(keep.s, keep.e);
      } catch {}
    }
  }
  if (sideTab === 'outline') renderOutline();
  if (sideTab === 'search') bindSearch();
  if (sideTab === 'chat') bindChat();
  if (sideTab === 'pkgs') bindPkgs();
  if (sideTab === 'comments') fillAvatars(body);
}
async function loadLists() {
  if (me && mode === 'dash') await loadDash(true);
}
// File names are kept simple (a-z, numbers, spaces, - _ . and folders with /), as on the server
// and in git. People often type something else, so instead of saying no, the name is made to
// fit, much like an imported .zip: "Afgrænsning" becomes "Afgraensning.typ", "Kapitel 1:
// Intro" becomes "Kapitel 1 Intro.typ", and a name with no ending gets one ("chapter1" becomes
// "chapter1.typ"; "Chapter 1.2" too, as ".2" is no ending a file can have here).
const NAME_TRANSLIT = { æ: 'ae', Æ: 'Ae', ø: 'oe', Ø: 'Oe', å: 'aa', Å: 'Aa', ß: 'ss' };
const KNOWN_ENDING = /\.(typ|bib|yml|yaml|csv|json|txt|md|final|png|jpe?g|gif|svg|webp|pdf)$/i;
// one folder or file name made to fit: "Afgrænsning: del 1" -> "Afgraensning del 1"
const cleanNamePart = (p) =>
  p
    .replace(/[æÆøØåÅß]/g, (c) => NAME_TRANSLIT[c])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // é -> e
    .replace(/[^\w\- .]/g, '') // ( ) : ? and the like are left out
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/ {2,}/g, ' ')
    .trim()
    .replace(/^[.-]+|[.]+$/g, '')
    .trim();
// a path typed by someone, made to fit, folder by folder
const cleanPath = (n) =>
  String(n || '')
    .replace(/\\/g, '/')
    .split('/')
    .map(cleanNamePart)
    .filter(Boolean);
function withEnding(n, ext = '.typ') {
  const parts = cleanPath(n),
    last = parts.pop();
  if (!last) return '';
  return [...parts, KNOWN_ENDING.test(last) ? last : last + ext].join('/');
}
// Make a folder from a typed name ("chapters", "assets/images", "chapters/"), and open it
function makeDir(n) {
  n = String(n).trim();
  const d = cleanPath(n).join('/');
  if (!d || !/^(?!.*\.\.)[\w\- .]+(\/[\w\- .]+)*$/.test(d))
    return toast('That name cannot be used for a folder. Try a name like chapters');
  dirs.set(d, true);
  // a folder made inside a closed one would not be seen, so open it and those above it
  const parts = d.split('/');
  parts.forEach((_, i) => closedDirs.delete(parts.slice(0, i + 1).join('/')));
  saveClosedDirs();
  render(true);
  if (d !== n.replace(/^\/+|\/+$/g, '')) toast('Named it ' + d);
  else toast('Made the folder ' + d);
}
// After making or renaming a file: say what name it got, if that is not just what was typed
function saidName(typed, made) {
  if (String(typed).trim() !== made)
    toast(
      'Named it ' +
        made +
        (/\.typ$/i.test(made) && !/\.typ\s*$/i.test(typed)
          ? ' (a document needs .typ at the end)'
          : ''),
    );
}
const fileRe = /^(?!.*\.\.)[\w\- .]+(\/[\w\- .]+)*\.(typ|bib|yml|yaml|csv|json|txt|md|final)$/i;
// the download button of a file in the list (for everyone who can see the project)
const dlAct = (n) =>
  `<button class="ia" data-act="dlfile" data-n="${esc(n)}" title="Download this file" ` +
  `aria-label="Download ${esc(n)}">${IC.dl}</button>`;
// Saves one file of the project on the computer: a text file as it is in the editor, an
// uploaded file (picture, PDF…) as it is on the server.
async function downloadFile(n) {
  if (!proj || !files) return;
  let blob;
  try {
    if (files.has(n)) blob = new Blob([files.get(n).toString()], { type: 'text/plain' });
    else
      blob = new Blob([
        await api('GET', `asset/${proj.code}/${encodeURIComponent(n)}`, null, 'bin'),
      ]);
  } catch (e) {
    return toast(e.message || 'That file could not be downloaded');
  }
  const a = document.createElement('a'),
    u = URL.createObjectURL(blob);
  a.href = u;
  a.download = n.split('/').pop();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
const acts = {
  file: (el) => openFile(el.dataset.n),
  dlfile: (el) => downloadFile(el.dataset.n),
  prevfile: (el) =>
    setPreview(el.dataset.n === previewName() && el.dataset.n !== mainName() ? null : el.dataset.n),
  setmain: (el) => setMain(el.dataset.n),
  viewasset: (el) => viewAsset(el.dataset.n),
  async newfile() {
    let n = await askText('New file or folder', {
      placeholder: 'chapter1.typ',
      ok: 'Create file',
      alt: 'Create folder',
      altEnd: '/',
      label:
        'Use a file from main.typ with #include "chapter1.typ". The .typ is added if you leave ' +
        'it out, and letters like æ ø å become ae oe aa. To put it in a folder, write ' +
        'chapters/chapter1. A name ending in / is a folder.',
    });
    if (!n) return;
    if (/\/\s*$/.test(n)) return makeDir(n);
    const typed = n;
    n = withEnding(n);
    if (/\.(png|jpe?g|gif|svg|webp|pdf)$/i.test(n))
      return toast('Pictures and PDFs are added with Upload, not as a new file');
    if (!fileRe.test(n))
      return toast('That name cannot be used for a file. Try a name like chapter1');
    if (files.has(n)) {
      openFile(n);
      return toast(n + ' is already there, so it is opened');
    }
    files.set(n, new Y.Text(''));
    openFile(n);
    saidName(typed, n);
  },
  renfile: (el) => renameItem(el.dataset.n),
  renasset: (el) => renameItem(el.dataset.n),
  async delfile(el) {
    if (
      await askConfirm(
        'Delete ' + el.dataset.n + '?',
        'It will be removed for everyone in this project. You can get it back from a git commit.',
        { ok: 'Delete', danger: true },
      )
    )
      files.delete(el.dataset.n);
  },
  upload(el) {
    upMenu(el, '');
  },
  toggledir(el) {
    const p = el.dataset.p;
    closedDirs.has(p) ? closedDirs.delete(p) : closedDirs.add(p);
    saveClosedDirs();
    render(true);
  },
  dirup(el) {
    upMenu(el, el.dataset.p + '/');
  },
  async dirnew(el) {
    const n = await askText('New file or folder in ' + el.dataset.p + '/', {
      placeholder: 'notes.typ',
      ok: 'Create file',
      alt: 'Create folder',
      altEnd: '/',
    });
    if (!n) return;
    if (/\/\s*$/.test(n)) return makeDir(el.dataset.p + '/' + n);
    const name = withEnding(n),
      full = el.dataset.p + '/' + name;
    if (!name || !fileRe.test(full))
      return toast('That name cannot be used for a file. Try a name like notes');
    if (files.has(full)) {
      openFile(full);
      return toast(full + ' is already there, so it is opened');
    }
    files.set(full, new Y.Text(''));
    openFile(full);
    saidName(n, name);
  },
  async newdir() {
    const n = await askText('New folder', {
      placeholder: 'assets/images',
      ok: 'Create',
      label: 'Folder names can be nested, like assets/images',
    });
    if (n) makeDir(n);
  },
  async deldir(el) {
    const p = el.dataset.p,
      pre = p + '/';
    const fs_ = [...files.keys()].filter((n) => n.startsWith(pre)),
      as_ = [...assets.keys()].filter((n) => n.startsWith(pre));
    if (
      !(await askConfirm(
        'Delete folder ' + p + '?',
        fs_.length + as_.length
          ? `It contains ${fs_.length + as_.length} file` +
              `${fs_.length + as_.length === 1 ? '' : 's'}` +
              `, which will be removed for everyone in this project. You can get them back ` +
              `from a git commit.`
          : 'The folder is empty.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    for (const n of as_) {
      try {
        await api('DELETE', `asset/${proj.code}/${encodeURIComponent(n)}`);
      } catch {}
      assets.delete(n);
      assetCache.delete(n);
    }
    ydoc.transact(() => {
      fs_.forEach((n) => files.delete(n));
      [...dirs.keys()].filter((d) => d === p || d.startsWith(pre)).forEach((d) => dirs.delete(d));
    });
  },
  async delasset(el) {
    if (
      !(await askConfirm(
        'Delete ' + el.dataset.n + '?',
        'It will be removed for everyone in this project.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    await api('DELETE', `asset/${proj.code}/${encodeURIComponent(el.dataset.n)}`);
    assets.delete(el.dataset.n);
    assetCache.delete(el.dataset.n);
  },
  async sharedlg() {
    await shareCurrent();
  },
  async copysup() {
    await navigator.clipboard.writeText(location.origin + location.pathname + '#' + proj.supCode);
    say('Copied supervisor link (comment only)');
  },
  newcodes: () => newCodes(),
  addcomment: () => addComment(),
  addsug: () => addSuggestion(),
  sug: (el) => sugDecide(el),
  cgo: (el) => gotoComment(el.dataset.id),
  async cresolve(el) {
    const c = comments.find((x) => x.id === el.dataset.id);
    if (!c) return;
    await api('PUT', 'comments/' + proj.code + '/' + c.id, { resolved: !c.resolved });
    await loadComments();
  },
  async cdel(el) {
    const what = (comments.find((x) => x.id === el.dataset.id) || {}).sug
      ? 'suggestion'
      : 'comment';
    if (
      !(await askConfirm(
        `Delete this ${what}?`,
        `The ${what} and its replies are removed for everyone.`,
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    await api('DELETE', 'comments/' + proj.code + '/' + el.dataset.id);
    if (activeCid === el.dataset.id) activeCid = null;
    await loadComments();
  },
  async crdel(el) {
    await api(
      'DELETE',
      'comments/' +
        proj.code +
        '/' +
        el.dataset.id +
        '?reply=' +
        encodeURIComponent(el.dataset.rid),
    );
    await loadComments();
  },
  async creply(el) {
    const card = el.closest('.cm'),
      t = card.querySelector('textarea'),
      v = t.value.trim();
    if (!v) return t.focus();
    await api('POST', 'comments/' + proj.code + '/' + el.dataset.id + '/reply', { text: v });
    delete drafts[el.dataset.id];
    t.value = '';
    await loadComments();
  },
  async copylink() {
    await navigator.clipboard.writeText(location.origin + location.pathname + '#' + proj.viewCode);
    say('Copied view-only link');
  },
  async newproj() {
    const r = await api('POST', 'doc', { title: 'Untitled project' });
    await openProject(r.code);
    loadLists();
  },
  async newteamproj() {
    const r = await api('POST', 'doc', { title: 'Untitled project', team });
    await openProject(r.code);
    loadLists();
  },
  open: (el) => openProject(el.dataset.code),
  async opencode() {
    const v = $('codein').value.trim();
    if (v) await openProject(v);
  },
  async join() {
    const c = $('tcode').value.trim().toUpperCase();
    if (!c) return;
    await api('GET', 'team/' + c);
    team = c;
    store.set('aau:team', c);
    loadLists();
  },
  async create() {
    const n = $('tname').value.trim();
    if (!n) return;
    const r = await api('POST', 'team', { name: n });
    team = r.code;
    store.set('aau:team', team);
    loadLists();
  },
  ghpick: () => {
    ghMenu = false;
    return openRepoPicker();
  },
  ghmenu: () => {
    ghMenu = !ghMenu;
    render(true);
  },
  async ghconnect() {
    const r = await api('POST', 'github/connect', {});
    ghOpenAuth(r.url);
    const my = ++ghPoll,
      t0 = Date.now();
    toast('Finish connecting in the GitHub window');
    const tick = async () => {
      if (my !== ghPoll || Date.now() - t0 > 5 * 60000) return;
      try {
        const g = await api('GET', 'github/status');
        if (g.connected) {
          ghInfo = g;
          ghPoll++;
          await loadRemote();
          toast('GitHub connected');
          if (proj && remoteInfo && !remoteInfo.remote && remoteInfo.canEdit) openRepoPicker();
          return;
        }
      } catch {}
      setTimeout(tick, 2000);
    };
    setTimeout(tick, 2000);
  },
  async ghdisc() {
    ghMenu = false;
    if (
      !(await askConfirm(
        'Disconnect GitHub?',
        'Pushing and pulling stops until you connect again. Your projects and the repositories are not changed.',
        { ok: 'Disconnect' },
      ))
    ) {
      render(true);
      return;
    }
    await api('POST', 'github/disconnect', {});
    await loadRemote();
    toast('GitHub disconnected');
  },
  async gitpush(force, msg) {
    let m = msg;
    if (typeof m !== 'string') {
      m = await askText('Push to GitHub', {
        value: 'Update',
        ok: 'Push',
        label:
          'Your current project is committed with this message and sent to ' +
          remoteInfo.remote.url.replace(/^https?:\/\/[^/]+\//, '') +
          ' (' +
          remoteInfo.remote.branch +
          ').',
      });
      if (!m) return;
    }
    vcBusy = force === true ? 'Force pushing…' : 'Pushing…';
    render(true);
    try {
      const r = await api('POST', `git/${proj.code}/push`, { message: m, force: force === true });
      if (r && r.pushedAt)
        Object.assign(remoteInfo, { pushedAt: r.pushedAt, pushedBy: r.pushedBy });
      toast(
        r && r.result === 'forced'
          ? 'Force pushed: GitHub now matches this project'
          : 'Pushed to GitHub',
      );
    } catch (e) {
      vcBusy = '';
      render(true);
      if (e.need === 'force' && force !== true) {
        const c = await askChoice(
          'GitHub has changes this project does not have',
          e.message + ' What do you want to do?',
          [
            {
              v: 'pull',
              t: 'Pull first',
              d: 'Bring the GitHub changes into this project, then push again (nothing is lost)',
              primary: true,
            },
            {
              v: 'force',
              t: 'Force push',
              d: 'Make GitHub match this project. Commits that exist only on GitHub are removed from the branch.',
            },
          ],
        );
        if (c === 'pull') return acts.gitpull();
        if (c === 'force') return acts.gitforcego(m);
        await loadHistory();
        render(true);
        return;
      }
      toast(e.message);
    }
    vcBusy = '';
    await loadHistory();
    render(true);
  },
  async gitforcego(msg) {
    const rn = repoName(remoteInfo.remote.url),
      br = remoteInfo.remote.branch;
    if (
      !(await askConfirm(
        'Overwrite GitHub?',
        'The branch “' +
          br +
          '” of ' +
          rn +
          ' will be replaced with this project exactly as it is now. Commits that exist ' +
          'only on GitHub disappear from that branch (a teammate who has them locally ' +
          'can still push them again). This cannot be undone from here.',
        { ok: 'Force push', danger: true },
      ))
    )
      return;
    return acts.gitpush(true, msg || 'Update');
  },
  async gitforce() {
    ghMenu = false;
    render(true);
    const m = await askText('Force push to GitHub', {
      value: 'Update',
      ok: 'Continue',
      label:
        'Use this when GitHub and this project have drifted apart and this project ' +
        'should win. The project is committed with this message; the next step asks ' +
        'you to confirm.',
    });
    if (!m) return;
    return acts.gitforcego(m);
  },
  async gitpull(force) {
    vcBusy = 'Pulling…';
    render(true);
    try {
      const r = await api('POST', `git/${proj.code}/pull`, { force: force === true });
      toast(
        {
          uptodate: 'Already up to date',
          fastforward: 'Pulled the latest changes',
          merged: 'Pulled and merged the latest changes',
          replaced: 'Project replaced with the repository version',
        }[r.result] || 'Done',
      );
    } catch (e) {
      vcBusy = '';
      render(true);
      if (e.need === 'replace') {
        if (
          await askConfirm(
            'Replace this project?',
            e.message +
              ' Anything in this project that is not in the repository is lost (it stays ' +
              'in the history list until you pull again).',
            { ok: 'Replace', danger: true },
          )
        )
          return acts.gitpull(true);
      } else toast(e.message);
      await loadHistory();
      return;
    }
    vcBusy = '';
    await loadHistory();
    render(true);
  },
  async gitreplace() {
    ghMenu = false;
    render(true);
    if (
      !(await askConfirm(
        'Replace with the repository version?',
        'The files in this project become exactly what is in the repository. Anything not in the repository is lost.',
        { ok: 'Replace', danger: true },
      ))
    )
      return;
    await acts.gitpull(true);
  },
  async unlink() {
    ghMenu = false;
    if (
      !(await askConfirm(
        'Unlink this repository?',
        'The project keeps its files and history. Nothing is changed on GitHub.',
        { ok: 'Unlink' },
      ))
    )
      return;
    remoteInfo = await api('DELETE', 'git/' + proj.code + '/remote');
    render(true);
  },
  async commit() {
    const msg = ($('cmsg').value || '').trim() || 'Update';
    await api('POST', `git/${proj.code}/commit`, { message: msg });
    say('Committed');
    await loadHistory();
  },
  showcommit: (el) => showVersion('git', el.dataset.oid),
  showauto: (el) => showVersion('auto', el.dataset.t),
  autoday(el) {
    const k = el.dataset.k;
    if (!autoOpen.delete(k)) autoOpen.add(k);
    render(true);
  },
  leave() {
    team = null;
    tdata = null;
    store.set('aau:team', '');
    render(true);
  },
};
body.addEventListener('keydown', (e) => {
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    e.target.classList &&
    e.target.classList.contains('tr')
  ) {
    e.preventDefault();
    e.target.click();
  }
});
body.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  try {
    await acts[el.dataset.act](el);
  } catch (x) {
    say(x.message);
  }
});
body.addEventListener('change', async (e) => {
  if (e.target.id === 'ptitle' && proj && proj.canEdit) {
    try {
      const r = await api('PUT', 'doc/' + proj.code, { title: e.target.value });
      proj.title = r.title;
      loadLists();
    } catch (x) {
      say(x.message);
    }
  }
});
function setSideOpen(o) {
  side.classList.toggle('shut', !o);
}
if (innerWidth < 760) setSideOpen(false);
document.getElementById('rail').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  if (b.dataset.tab === sideTab && !side.classList.contains('shut')) {
    setSideOpen(false);
    return;
  }
  setSideOpen(true);
  sideTab = b.dataset.tab;
  render(true);
  if (sideTab === 'vc') {
    loadHistory();
    loadRemote();
  }
});

addEventListener('hashchange', () => {
  if (!me) return;
  const c = location.hash.slice(1);
  if (c) {
    if (!proj || proj.code !== c) openProject(c).catch((x) => toast(x.message));
  } else if (mode === 'editor') showDash();
});

// Which folders are closed in the file tree is kept in this browser, per project,
// so they stay closed after a reload or when you come back to the project.
const closedDirsKey = () => 'aau:dirs:' + proj.id;
function loadClosedDirs() {
  try {
    const a = JSON.parse(store.get(closedDirsKey()) || '[]');
    return new Set(Array.isArray(a) ? a.filter((d) => typeof d === 'string') : []);
  } catch {
    return new Set();
  }
}
const saveClosedDirs = () => store.set(closedDirsKey(), JSON.stringify([...closedDirs]));
