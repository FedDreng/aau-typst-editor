/*
 * Live links between a screenplay and the canvas. The canvas lives in the workspace (a project of
 * its own) and a script in another project, so each side opens a second live connection to the
 * other project's document: the canvas to show a script's characters, the script to put them on
 * the canvas. Connections stay open until another project is opened (lkCloseAll in teardown).
 */

const lkDocs = new Map(); // project code → LK: { code, doc, files, assets, synced, ready, ver, subs }
// The live document of project `code` (this project's own when it is the one open).
function lkOpen(code) {
  if (proj && code === proj.code && ydoc)
    return { code, doc: ydoc, files, assets, synced: true, ready: Promise.resolve(), here: true };
  let L = lkDocs.get(code);
  if (L) return L;
  const doc = new Y.Doc(),
    provider = new C.WebsocketProvider(
      (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws',
      code,
      doc,
      { protocols: ['aau.v1', token] },
    );
  provider.awareness.setLocalState(null); // nobody there sees us as a visitor
  L = {
    code,
    doc,
    provider,
    files: doc.getMap('files'),
    assets: doc.getMap('assets'),
    synced: false,
    ver: 0, // goes up with every change, so cached reads know when to read again
    subs: new Set(), // called after changes (at most a few times a second)
  };
  L.ready = new Promise((res) => {
    const f = (s) => {
      if (!s) return;
      L.synced = true;
      provider.off('sync', f);
      res();
      L.subs.forEach((fn) => fn());
    };
    provider.on('sync', f);
  });
  let t = 0;
  doc.on('update', () => {
    L.ver++;
    if (t) return;
    t = setTimeout(() => {
      t = 0;
      L.subs.forEach((fn) => fn());
    }, 150);
  });
  lkDocs.set(code, L);
  return L;
}
function lkCloseAll() {
  for (const L of lkDocs.values())
    try {
      L.provider.destroy();
      L.doc.destroy();
    } catch {}
  lkDocs.clear();
  lkPics.forEach((u) => URL.revokeObjectURL(u.url));
  lkPics.clear();
}
// waits for the document to arrive; false after `ms` without it
const lkReady = (L, ms = 8000) =>
  Promise.race([L.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))]);

/* ---- a .final file's records (characters, locations, notes) ---- */
const lkReads = new Map(); // code|file → { ver, r }
// The parsed .final file `name` of linked document L (FL.read's result), or null.
function lkFinal(L, name) {
  const key = L.code + '|' + name,
    c = lkReads.get(key),
    ver = L.here ? -1 : L.ver;
  if (c && c.ver === ver && ver !== -1) return c.r;
  const t = L.files.get(name);
  const r = t ? FL.read(t.toString()) : null;
  lkReads.set(key, { ver, r: r && r.ok ? r : null });
  return r && r.ok ? r : null;
}
// Changes the fields in `patch` of record `id` in section `k` (a null field is removed). Only that
// line of the file changes, so it merges with what others type at the same time. → true if done
function lkRecSet(L, name, k, id, patch) {
  const t = L.files.get(name),
    r = t && FL.read(t.toString());
  if (!r || !r.ok) return false;
  const i = r.doc[k].findIndex((x) => x.id === id);
  if (i < 0) return false;
  const rec = Object.assign({}, r.doc[k][i], patch);
  for (const f in rec) if (rec[f] == null) delete rec[f];
  const ln = r.reg[k].head + 1 + i;
  let off = 0;
  for (let j = 0; j < ln; j++) off += r.lines[j].length + 1;
  L.doc.transact(() => {
    t.delete(off, r.lines[ln].length);
    t.insert(off, FL.recLine(rec));
  });
  return true;
}

/* ---- pictures of characters, kept as files of the script's project ---- */
const lkPics = new Map(); // code|name → { key, url }
// A URL for picture `name` of linked document L, or null when there is no such file.
async function lkPicUrl(L, name) {
  const meta = L.assets.get(name);
  if (!meta) return null;
  const k = L.code + '|' + name,
    key = meta.size + '|' + meta.v,
    got = lkPics.get(k);
  if (got && got.key === key) return got.url;
  const data = await api('GET', `asset/${L.code}/${encodeURIComponent(name)}`, null, 'bin'),
    ext = (name.split('.').pop() || '').toLowerCase(),
    url = URL.createObjectURL(
      new Blob([data], { type: (typeof MIME === 'object' && MIME[ext]) || 'image/png' }),
    );
  if (got) URL.revokeObjectURL(got.url);
  lkPics.set(k, { key, url });
  return url;
}
// Asks for a picture and saves it in linked document L as characters/<name>. → its name, or null
function lkPickPic(L) {
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/gif,image/webp';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      if (!f) return res(null);
      if (f.size > 5e6) {
        toast('Pictures can be up to 5 MB');
        return res(null);
      }
      const base = 'characters/' + cleanName(f.name).replace(/^.*\//, '');
      let n = base,
        i = 2;
      while (L.assets.has(n) || L.files.has(n)) n = base.replace(/(\.[^.]+)?$/, '-' + i++ + '$1');
      try {
        await api(
          'POST',
          `asset/${L.code}/${encodeURIComponent(n)}`,
          await f.arrayBuffer(),
          'bin-up',
        );
        L.assets.set(n, { size: f.size, v: Date.now() });
        res(n);
      } catch (x) {
        toast(x.message || 'The picture could not be saved');
        res(null);
      }
    };
    inp.click();
  });
}
// The workspace (canvas) that belongs with the open project: its team's, or your own.
async function lkWsCode() {
  const k = proj.team || 'me',
    got = store.get('aau:wsc:' + k);
  if (got) return got;
  const r = await api('GET', 'ws/' + (proj.team ? encodeURIComponent(proj.team) : 'me'));
  store.set('aau:wsc:' + k, r.code);
  return r.code;
}

/* ---- cards of a workspace's canvas, for a script's notes linked to a board ---- */
const lkCards = (L) => L.doc.getMap('wsCards');
// The notes (text cards) a script's notes are linked to, top to bottom, left to right: the ones on
// a board, or the ones in a group or a column on the canvas. What is in a group or column is
// decided by where cards are, the same way the canvas decides it.
const lkCard = (L, id) => {
  const m = lkCards(L).get(id);
  return m ? Object.assign(m.toJSON(), { id }) : null;
};
const lkAll = (L) => [...lkCards(L).entries()].map(([id, m]) => Object.assign(m.toJSON(), { id }));
const lkRect = (c) => ({
  x: c.x || 0,
  y: c.y || 0,
  w: c.width || (c.type === 'group' ? 480 : 240),
  h: c.height || 120,
});
// is card c in group or column g? (all = every card, to find the narrowest column around it)
function lkIn(g, c, all) {
  if (c.id === g.id || (c.bd || '') !== (g.bd || '')) return false;
  const r = lkRect(c);
  if (!g.col) {
    const a = lkRect(g);
    return (
      r.x >= a.x - 1 && r.y >= a.y - 1 && r.x + r.w <= a.x + a.w + 1 && r.y + r.h <= a.y + a.h + 1
    );
  }
  // a card belongs to the narrowest column under its middle
  const x = r.x + r.w / 2,
    y = r.y + r.h / 2;
  let best = null;
  for (const o of all) {
    if (o.type !== 'group' || !o.col || (o.bd || '') !== (c.bd || '')) continue;
    const a = lkRect(o);
    if (x >= a.x && x <= a.x + a.w && y >= a.y + 8 && y <= a.y + a.h + 40)
      if (!best || a.w < lkRect(best).w) best = o;
  }
  return !!best && best.id === g.id;
}
function lkNotesIn(L, id) {
  const t = lkCard(L, id);
  if (!t) return [];
  const all = lkAll(L);
  return all
    .filter((c) => c.type === 'text' && (t.type === 'board' ? c.bd === id : lkIn(t, c, all)))
    .sort((x, y) => (x.y || 0) - (y.y || 0) || (x.x || 0) - (y.x || 0));
}
// what kind of place the notes are linked to, in words: 'board', 'group' or 'column'
const lkKind = (t) => (t.type === 'board' ? 'board' : t.col ? 'column' : 'group');
function lkCardAdd(L, f) {
  const id = wsId(),
    m = new Y.Map();
  L.doc.transact(() => {
    for (const k in f) if (f[k] != null) m.set(k, f[k]);
    lkCards(L).set(id, m);
  });
  return id;
}
function lkCardSet(L, id, patch) {
  const m = lkCards(L).get(id);
  if (!m) return;
  L.doc.transact(() => {
    for (const k in patch) patch[k] == null ? m.delete(k) : m.set(k, patch[k]);
  });
}
// deletes a card and the connections to it
function lkCardDel(L, id) {
  const E = L.doc.getMap('wsEdges');
  L.doc.transact(() => {
    lkCards(L).delete(id);
    for (const [eid, e] of E.entries())
      if (e.get('fromNode') === id || e.get('toNode') === id) E.delete(eid);
  });
}
// Puts a new sticky note with `text` on board, group or column `id`; k counts the notes put there
// in one go. On a board they go in rows of four under the notes there; in a group in rows under
// its notes, and the group grows to fit; in a column at the bottom (the canvas then stacks it in).
function lkPutNote(L, id, text, k = 0) {
  const t = lkCard(L, id);
  if (!t) return null;
  const f = { type: 'text', style: 'sticky', color: '3', text, width: 220, height: 140 };
  f.z = (Date.now() % 1e9) + k;
  const has = lkNotesIn(L, id);
  let grow = null;
  if (t.type === 'board') {
    const n = has.length + k;
    Object.assign(f, { bd: id, x: (n % 4) * 248, y: Math.floor(n / 4) * 172 });
  } else {
    const g = lkRect(t),
      below = has.length ? Math.max(...has.map((c) => lkRect(c).y + lkRect(c).h)) + 12 : g.y + 52;
    if (t.bd) f.bd = t.bd;
    if (t.col) Object.assign(f, { x: g.x + 12, y: below + k * 152, width: g.w - 24 });
    else {
      const per = Math.max(1, Math.floor((g.w - 16) / 228));
      Object.assign(f, { x: g.x + 16 + (k % per) * 228, y: below + Math.floor(k / per) * 152 });
    }
    // the group or column grows so the note is inside it
    const need = f.y + f.height + 16 - g.y;
    if (need > g.h) grow = need;
  }
  const nid = wsId(),
    m = new Y.Map();
  L.doc.transact(() => {
    for (const key in f) m.set(key, f[key]);
    lkCards(L).set(nid, m);
    if (grow)
      lkCards(L)
        .get(id)
        .set('height', Math.ceil(grow / 8) * 8);
  });
  return nid;
}
// where a new top-level card goes: to the right of what is on the canvas
function lkTopSpot(L) {
  const top = [...lkCards(L).values()].map((m) => m.toJSON()).filter((c) => !c.bd);
  if (!top.length) return { x: 0, y: 0 };
  const x = Math.max(...top.map((c) => (c.x || 0) + (c.width || 240))) + 48;
  return { x: Math.round(x / 8) * 8, y: Math.min(...top.map((c) => c.y || 0)) };
}
