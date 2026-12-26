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
// ---- the state of the page. Every file reads and changes these directly.
let me = null, // the signed-in person ({ email, name, ... }), or null
  token = store.get('aau:token'), // the login token sent with every api() call
  proj = null, // the open project ({ code, title, team, canEdit, ... }), or null on the dashboard
  ydoc = null, // the open project's shared Yjs document (live editing)
  provider = null, // the WebSocket connection that keeps ydoc in sync with the server
  files = null, // ydoc's map of text files: name -> Y.Text
  assets = null, // ydoc's map of uploaded files: name -> { size, v, ... }
  dirs = null, // ydoc's map of folders, so empty folders show in the file tree
  closedDirs = new Set(), // folders collapsed in the file tree
  upPrefix = ''; // folder that the next upload goes into
let sideTab = 'files', // which panel of the editor's side bar is open
  remoteInfo = null, // the project's GitHub repository, once loaded
  vcBusy = '', // what version control is doing right now ('Pushing…'), shown in its panel
  view = null, // the CodeMirror editor of the open file
  active = null, // name of the file open in the editor
  team = store.get('aau:team'), // the team picked in the side bar's team panel
  tdata = null,
  mine = [],
  note = '',
  ready = false, // true once the Typst compiler has loaded
  busy = false, // a compile is running
  again = false, // compile once more when the running one is done (the text changed meanwhile)
  ctimer; // timer that starts the next compile shortly after typing stops
const assetCache = new Map(); // uploaded files already downloaded for the compiler: name -> { size, v, data }
let commits = []; // the version history shown in the History panel
let autoVers = []; // and the versions the server keeps by itself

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
