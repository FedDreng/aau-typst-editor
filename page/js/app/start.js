/*
 * The first lines of the script. Shortcuts used everywhere: $ finds an element
 * by id, store reads and writes localStorage without ever failing, esc makes
 * text safe to put in HTML. Then the state of the page (who is logged in, the
 * open project, its files, ...) and api(), which sends a request to the server
 * with your login token.
 */

const $ = (id) => document.getElementById(id),
  C = window.Collab,
  Y = C.Y;
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t && t.tagName === 'INPUT' && t.hasAttribute('data-sel')) t.select();
});
const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
let me = null,
  token = store.get('aau:token'),
  proj = null,
  ydoc = null,
  provider = null,
  files = null,
  assets = null,
  dirs = null,
  closedDirs = new Set(),
  upPrefix = '';
let sideTab = 'files',
  remoteInfo = null,
  vcBusy = '',
  view = null,
  active = null,
  team = store.get('aau:team'),
  tdata = null,
  mine = [],
  note = '',
  ready = false,
  busy = false,
  again = false,
  ctimer;
const assetCache = new Map();
let commits = [];

/* ---------- api ---------- */
async function api(m, u, b, raw) {
  const h = {};
  if (token) h.Authorization = 'Bearer ' + token;
  if (b && !raw) h['Content-Type'] = 'application/json';
  const r = await fetch('/api/' + u, {
    method: m,
    headers: h,
    body: raw ? b : b ? JSON.stringify(b) : undefined,
  });
  if (r.status === 401 && token && u !== 'login') {
    logout();
    throw new Error('Session expired');
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const e = new Error(j.error || 'Error ' + r.status);
    e.need = j.need;
    throw e;
  }
  return raw === 'bin' ? r.arrayBuffer() : r.json();
}
