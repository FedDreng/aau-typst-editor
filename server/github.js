/*
 * GitHub: signing in with the GitHub App, and pushing a project to (or
 * pulling it from) a GitHub repository. Also the /api/git/... requests
 * (history, restore, push, pull).
 */

const fs = require('fs');
const crypto = require('crypto');
const git = require('../vendor/libs.js').isomorphicGit;
const gitHttp = require('../vendor/libs.js').isomorphicGitHttp;

const { GITHUB } = require('./config.js');
const { escHtml, limited, scrub, send } = require('./util.js');
const { db, save } = require('./store.js');
const { findDoc } = require('./projects.js');
const { locked, readCommit, repoDir, restore, snapshot } = require('./git.js');
const { keepVersion } = require('./versions.js');

const ghStates = new Map(),
  ghRefreshing = new Map();
const ghInstallUrl = (email) => {
  for (const [k, v] of ghStates) if (v.exp < Date.now()) ghStates.delete(k);
  const state = crypto.randomBytes(18).toString('hex');
  ghStates.set(state, { email, exp: Date.now() + 15 * 60000 });
  return GITHUB.web + '/apps/' + GITHUB.slug + '/installations/new?state=' + state;
};
async function ghTokenRequest(params) {
  const r = await fetch(GITHUB.web + '/login/oauth/access_token', {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'aau-typst-editor',
    },
    body: JSON.stringify({
      client_id: GITHUB.clientId,
      client_secret: GITHUB.clientSecret,
      ...params,
    }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || t.error || !t.access_token)
    throw new Error(t.error_description || t.error || 'GitHub did not accept the request');
  return {
    access: t.access_token,
    exp: t.expires_in ? Date.now() + t.expires_in * 1000 : 0,
    refresh: t.refresh_token || '',
  };
}
async function ghApi(p, tok) {
  const r = await fetch(GITHUB.api + p, {
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: 'Bearer ' + tok,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'aau-typst-editor',
    },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.message || 'GitHub answered ' + r.status);
    e.status = r.status;
    throw e;
  }
  return j;
}
async function ghAccess(me) {
  if (!me.gh || typeof me.gh !== 'object') throw new Error('Connect GitHub first');
  if (me.gh.exp && me.gh.exp < Date.now() + 60000) {
    let pr = ghRefreshing.get(me.email);
    if (!pr) {
      pr = (async () => {
        if (!me.gh.refresh || !GITHUB.configured) {
          delete me.gh;
          save();
          throw new Error('Your GitHub connection expired. Connect GitHub again.');
        }
        try {
          const t = await ghTokenRequest({
            grant_type: 'refresh_token',
            refresh_token: me.gh.refresh,
          });
          me.gh = { ...me.gh, ...t };
          save();
        } catch {
          delete me.gh;
          save();
          throw new Error('Your GitHub connection expired. Connect GitHub again.');
        }
      })().finally(() => ghRefreshing.delete(me.email));
      ghRefreshing.set(me.email, pr);
    }
    await pr;
  }
  return me.gh.access;
}
const GH_CLOSE = 'setTimeout(function(){window.close()},1200)';
const GH_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-" +
  crypto.createHash('sha256').update(GH_CLOSE).digest('base64') +
  "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
async function ghCallback(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const page = (ok, msg) => {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': GH_CSP,
    });
    res.end(
      `<!doctype html><html lang="en"><meta charset="utf-8">` +
        `<meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>GitHub</title>` +
        `<body style="font:16px system-ui,sans-serif;max-width:460px;margin:12vh auto;padding:0 20px;text-align:center">` +
        `<h2>` +
        (ok ? 'GitHub connected' : 'Could not connect GitHub') +
        `</h2><p>${escHtml(String(msg).slice(0, 300))}</p><p><a href="${escHtml(GITHUB.publicUrl)}` +
        `/">Back to the editor</a></p>` +
        (ok ? '<script>' + GH_CLOSE + '</script>' : '') +
        `</body></html>`,
    );
  };
  try {
    if (!GITHUB.configured) return page(false, 'The GitHub App is not set up on this server.');
    if (q.get('error')) return page(false, q.get('error_description') || q.get('error'));
    const st = ghStates.get(q.get('state') || '');
    ghStates.delete(q.get('state') || '');
    if (!st || st.exp < Date.now())
      return page(
        false,
        'This link has expired. Go back to the editor and press Connect GitHub again.',
      );
    if (!q.get('code')) return page(false, 'GitHub did not send an authorization code.');
    const t = await ghTokenRequest({
      code: q.get('code'),
      redirect_uri: GITHUB.publicUrl + '/api/github/callback',
    });
    const u = await ghApi('/user', t.access),
      user = db.users[st.email];
    if (!user) return page(false, 'Account not found.');
    user.gh = { ...t, login: u.login };
    save();
    let n = 1;
    try {
      n = ((await ghApi('/user/installations?per_page=1', t.access)).installations || []).length;
    } catch {}
    if (!n) {
      res.writeHead(302, { Location: ghInstallUrl(st.email), 'Cache-Control': 'no-store' });
      return res.end();
    }
    page(
      true,
      'You are connected as ' + u.login + '. You can close this tab and go back to the editor.',
    );
  } catch (e) {
    page(false, scrub(e.message));
  }
}
const ghAppPage = () => GITHUB.web + '/apps/' + GITHUB.slug + '/installations/new';
const ghStatus = (me) => ({
  configured: GITHUB.configured,
  slug: GITHUB.slug,
  connected: !!(me.gh && typeof me.gh === 'object'),
  login: (me.gh && me.gh.login) || '',
  installUrl: GITHUB.configured ? ghAppPage() : '',
});
// The page at GitHub where you allow the app. `state` comes back with you (ghCallback), so that
// nobody else can connect their GitHub to your account.
function ghConnect(me) {
  for (const [k, v] of ghStates) if (v.exp < Date.now()) ghStates.delete(k);
  const state = crypto.randomBytes(18).toString('hex');
  ghStates.set(state, { email: me.email, exp: Date.now() + 10 * 60000 });
  const q = new URLSearchParams({
    client_id: GITHUB.clientId,
    redirect_uri: GITHUB.publicUrl + '/api/github/callback',
    state,
  });
  return { url: GITHUB.web + '/login/oauth/authorize?' + q };
}
// Forgets the connection here, and asks GitHub to do so too.
function ghDisconnect(me) {
  const g = me.gh;
  delete me.gh;
  save();
  if (g && g.access)
    fetch(GITHUB.api + '/applications/' + GITHUB.clientId + '/grant', {
      method: 'DELETE',
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization:
          'Basic ' + Buffer.from(GITHUB.clientId + ':' + GITHUB.clientSecret).toString('base64'),
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'aau-typst-editor',
      },
      body: JSON.stringify({ access_token: g.access }),
    }).catch(() => {});
  return { ok: true };
}
// every repository the app may use, from all accounts it is installed on
async function ghRepos(me) {
  const tok = await ghAccess(me);
  let inst;
  try {
    inst = await ghApi('/user/installations?per_page=100', tok);
  } catch (e) {
    if (e.status !== 401) throw e;
    delete me.gh;
    save();
    throw new Error('Your GitHub connection is no longer valid. Connect GitHub again.');
  }
  const repos = [],
    manage = [];
  for (const i of inst.installations || []) {
    const account = i.account && i.account.login;
    manage.push({ account, url: i.html_url });
    const r = await ghApi('/user/installations/' + i.id + '/repositories?per_page=100', tok);
    for (const x of r.repositories || [])
      repos.push({
        full: x.full_name,
        url: x.html_url,
        private: !!x.private,
        branch: x.default_branch || 'main',
        account,
      });
  }
  repos.sort((a, b) => a.full.localeCompare(b.full));
  return { repos, manage, installUrl: ghAppPage() };
}
const GH_ROUTES = new Map([
  ['POST connect', ghConnect],
  ['POST install', (me) => ({ url: ghInstallUrl(me.email) })],
  ['POST disconnect', ghDisconnect],
  ['GET repos', ghRepos],
]);
async function ghRoute(req, res, parts, me) {
  const what = req.method + ' ' + parts[3];
  try {
    if (what === 'GET status') return send(res, 200, ghStatus(me));
    if (!GITHUB.configured)
      return send(res, 400, { error: 'The GitHub App is not set up on this server yet.' });
    const run = GH_ROUTES.get(what);
    if (!run) return send(res, 404, { error: 'Not found' });
    return send(res, 200, await run(me));
  } catch (e) {
    return send(res, 400, { error: scrub(e.message) });
  }
}
const GIT_HOSTS = (process.env.GIT_HOSTS || 'github.com')
  .toLowerCase()
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
function parseRepoUrl(u) {
  let x;
  try {
    x = new URL(String(u).trim());
  } catch {
    throw new Error(
      'That does not look like a repository address. Use https://github.com/owner/repo',
    );
  }
  const local = /^(localhost|127\.)/.test(x.hostname);
  if (!(x.protocol === 'https:' || (x.protocol === 'http:' && local)))
    throw new Error('Use an https:// repository address');
  if (!GIT_HOSTS.includes(x.host.toLowerCase()))
    throw new Error('Only these hosts are allowed: ' + GIT_HOSTS.join(', '));
  const m = /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(x.pathname);
  if (!m) throw new Error('Use the form https://' + x.host + '/owner/repository');
  return x.protocol + '//' + x.host + '/' + m[1] + '/' + m[2];
}
const gitErr = (e) => {
  const m = String((e && e.message) || e),
    code = e && e.code;
  if (code === 'PushRejectedError' || /not a simple fast-forward/i.test(m))
    return (
      'The repository has changes this project does not have yet. Pull first, then ' +
      'push again (or force push to overwrite them).'
    );
  if (code === 'HttpError' || /HTTP Error: (401|403|404)/i.test(m)) {
    if (/401|403/.test(m))
      return (
        'GitHub refused access. Make sure the GitHub App is installed on this repository ' +
        'with Contents read and write, and that your GitHub account can write to ' +
        'it. You can also disconnect and connect GitHub again.'
      );
    if (/404/.test(m))
      return (
        'Repository not found, or the GitHub App is not installed on it. Install ' +
        'the app on the repository (Version control, "Install on more repositories"), ' +
        'then try again.'
      );
  }
  if (code === 'MergeConflictError' || /conflict/i.test(m)) {
    const f = e && e.data && e.data.filepaths;
    return (
      'Both sides changed the same lines' +
      (f ? ' in ' + f.join(', ') : '') +
      ', so they cannot be merged automatically. Nothing was changed. Copy the ' +
      'parts you want to keep, then use "Replace with the repository version" and ' +
      'paste them back in.'
    );
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed/i.test(m))
    return "Could not reach the repository host. Check the server's internet connection.";
  return scrub(m);
};
// puts a commit in the project, and first keeps what is there as an automatic version
async function bringBack(d, why, oid, only) {
  await keepVersion(d, why);
  return restore(d, oid, only);
}
// an error the page can offer a way out of: `need` is 'force' or 'replace'
const needErr = (need, msg) => Object.assign(new Error(msg), { need });
// → what isomorphic-git needs to log in on GitHub: as the person who linked the repository, else as
// yourself
async function gitLogin(rm, me) {
  const owner = rm.by && db.users[rm.by],
    user = [owner, me].find(hasGh);
  if (!user)
    throw new Error(
      owner && owner.name
        ? owner.name +
            ' linked this repository and needs to connect GitHub again before anyone can push or pull.'
        : 'Connect GitHub first.',
    );
  const password = await ghAccess(user);
  return () => ({ username: 'x-access-token', password });
}
// Pushes to or pulls from the linked repository. `act`: 'push' or 'pull'; `j`: { message, force }
async function gitSync(d, me, act, j) {
  const rm = d.remote;
  if (!rm) throw new Error('Link a repository first');
  const onAuth = await gitLogin(rm, me),
    dir = repoDir(d.id);
  fs.mkdirSync(dir, { recursive: true });
  await git.init({ fs, dir, defaultBranch: 'main' });
  await git.addRemote({ fs, dir, remote: 'origin', url: rm.url, force: true });
  return act === 'push' ? gitPush(d, me, j, onAuth) : gitPull(d, me, j, onAuth);
}
// commits what is in the project now, if anything changed
async function commitChanges(d, me, msg) {
  try {
    await snapshot(d, me, msg);
  } catch (e) {
    if (!/Nothing to commit/.test(e.message)) throw e;
  }
}
async function gitPush(d, me, j, onAuth) {
  const rm = d.remote,
    dir = repoDir(d.id),
    force = j.force === true;
  await commitChanges(d, me, String(j.message || 'Update').slice(0, 200));
  const oid = await git.resolveRef({ fs, dir, ref: 'main' }).catch(() => null);
  if (!oid) throw new Error('Nothing to push yet');
  try {
    await git.push({
      fs,
      http: gitHttp,
      dir,
      remote: 'origin',
      url: rm.url,
      ref: 'main',
      remoteRef: rm.branch,
      onAuth,
      force,
    });
  } catch (e) {
    const behind =
      (e && e.code === 'PushRejectedError') ||
      /not a simple fast-forward/i.test(String(e && e.message));
    if (force || !behind) throw e;
    throw needErr(
      'force',
      'GitHub has changes this project does not have yet (or the two histories are unrelated).',
    );
  }
  // Remember when (and by whom) this project was last pushed, to show in the GitHub panel.
  rm.pushedAt = Date.now();
  rm.pushedBy = me.name || me.email;
  save();
  return {
    result: force ? 'forced' : 'pushed',
    oid,
    pushedAt: rm.pushedAt,
    pushedBy: rm.pushedBy,
  };
}
async function gitPull(d, me, j, onAuth) {
  const rm = d.remote,
    dir = repoDir(d.id);
  try {
    await git.fetch({
      fs,
      http: gitHttp,
      dir,
      remote: 'origin',
      url: rm.url,
      ref: rm.branch,
      singleBranch: true,
      tags: false,
      onAuth,
    });
  } catch (e) {
    if (/Could not find|not find/i.test(String(e.message)))
      throw new Error(
        'The branch "' + rm.branch + '" does not exist in the repository yet. Push to create it.',
      );
    throw e;
  }
  const remote = await git.resolveRef({ fs, dir, ref: 'refs/remotes/origin/' + rm.branch }),
    localOid = () => git.resolveRef({ fs, dir, ref: 'main' });
  // the project becomes exactly what is in the repository
  const takeRemote = async (result) => {
    await git.writeRef({ fs, dir, ref: 'refs/heads/main', value: remote, force: true });
    await bringBack(d, 'pull', remote, null);
    return { result, oid: remote };
  };
  // nothing here yet: there is nothing to merge with
  if (!(await localOid().catch(() => null))) {
    if (j.force) return takeRemote('replaced');
    throw needErr(
      'replace',
      "Pulling replaces this project's files with the repository version.",
    );
  }
  await commitChanges(d, me, 'Save before pull');
  const local = await localOid();
  if (local === remote) return { result: 'uptodate' };
  if (j.force) return takeRemote('replaced');
  const base = await git.findMergeBase({ fs, dir, oids: [local, remote] }).catch(() => []);
  if (!base.length)
    throw needErr(
      'replace',
      'This project and the repository do not share any history. Pulling replaces ' +
        "this project's files with the repository version.",
    );
  if (await git.isDescendent({ fs, dir, oid: local, ancestor: remote }))
    return { result: 'uptodate' };
  if (await git.isDescendent({ fs, dir, oid: remote, ancestor: local }))
    return takeRemote('fastforward');
  // both sides changed
  await git.merge({
    fs,
    dir,
    ours: 'main',
    theirs: remote,
    author: { name: me.name, email: me.email },
    message: 'Merge ' + rm.branch + ' from the repository',
    abortOnConflict: true,
  });
  const head = await localOid();
  await bringBack(d, 'pull', head, null);
  return { result: 'merged', oid: head };
}
const hasGh = (u) => !!(u && u.gh && typeof u.gh === 'object');
function remoteInfo(d, me, edit) {
  const r = d.remote || null,
    owner = r && r.by && db.users[r.by];
  return {
    remote: r ? { url: r.url, branch: r.branch } : null,
    hasToken: hasGh(me),
    canSync: !!(r && (hasGh(owner) || hasGh(me))),
    linkedBy: owner ? owner.name || owner.email : '',
    linkedByMe: !!(r && r.by === me.email),
    linkedByConnected: hasGh(owner),
    pushedAt: (r && r.pushedAt) || 0, // 0: not pushed from this site since it was linked
    pushedBy: (r && r.pushedBy) || '',
    canEdit: edit,
  };
}
async function gitRoute(req, res, parts, j, me) {
  const [d, edit] = findDoc(parts[3], req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  const act = parts[4],
    dir = repoDir(d.id),
    m = req.method;
  try {
    if (act === 'log' && m === 'GET') {
      let l = [];
      try {
        l = await git.log({ fs, dir, depth: 200 });
      } catch {}
      return send(
        res,
        200,
        l.map((c) => ({
          oid: c.oid,
          message: c.commit.message.trim(),
          author: c.commit.author.name,
          time: c.commit.author.timestamp,
        })),
      );
    }
    if (act === 'remote' && m === 'GET') return send(res, 200, remoteInfo(d, me, edit));
    if (act === 'show' && m === 'GET') {
      const { man, rd } = await readCommit(dir, parts[5]),
        files = {};
      for (const n of man.files) files[n] = (await rd(n)).toString();
      return send(res, 200, { files, assets: man.assets });
    }
    if (!edit) return send(res, 403, { error: 'View-only code' });
    if (m !== 'GET' && limited('git:' + me.email, 60, 60000))
      return send(res, 429, { error: 'Slow down a little and try again in a minute.' });
    if (act === 'remote' && m === 'PUT') {
      const url = parseRepoUrl(j.url),
        branch = String(j.branch || 'main').trim();
      if (!/^[\w][\w./-]{0,100}$/.test(branch) || branch.includes('..'))
        return send(res, 400, { error: 'Invalid branch name' });
      if (!hasGh(me)) return send(res, 400, { error: 'Connect GitHub first' });
      const o = d.remote && d.remote.by && d.remote.by !== me.email && db.users[d.remote.by];
      if (hasGh(o))
        return send(res, 403, {
          error: (o.name || o.email) + ' linked this repository, so only they can change it.',
        });
      d.remote = { url, branch, by: me.email };
      save();
      return send(res, 200, remoteInfo(d, me, edit));
    }
    if (act === 'remote' && m === 'DELETE') {
      const o = d.remote && d.remote.by && d.remote.by !== me.email && db.users[d.remote.by];
      if (hasGh(o))
        return send(res, 403, {
          error: (o.name || o.email) + ' linked this repository, so only they can unlink it.',
        });
      delete d.remote;
      save();
      return send(res, 200, remoteInfo(d, me, edit));
    }
    if ((act === 'push' || act === 'pull') && m === 'POST') {
      try {
        const r = await locked(d.id, () => gitSync(d, me, act, j));
        return send(res, 200, r);
      } catch (e) {
        return send(res, e.need ? 409 : 400, { error: gitErr(e), need: e.need });
      }
    }
    if (act === 'commit' && m === 'POST') {
      const oid = await locked(d.id, () =>
        snapshot(d, me, String(j.message || 'Update').slice(0, 200)),
      );
      return send(res, 200, { oid });
    }
    if (act === 'restore' && m === 'POST') {
      await locked(d.id, () => bringBack(d, 'restore', j.oid, j.file ? String(j.file) : null));
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    if (e && e.http) return send(res, e.http, { error: e.message });
    send(res, 400, { error: scrub((e && e.message) || e) });
  }
}

module.exports = { ghCallback, ghRoute, gitRoute };
