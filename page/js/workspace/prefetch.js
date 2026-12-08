/*
 * A faster move from Projects to the other tabs: the workspace is looked up and
 * fetched before the click.
 */

let docPre = null;
function docFetch(c) {
  const p = docPre;
  docPre = null;
  const get = () => api('GET', 'doc/' + encodeURIComponent(c));
  if (p && p.c === c && Date.now() - p.at < 90000) return p.p.catch(get);
  return get();
}
async function wsPrefetch() {
  if (mode !== 'dash' || !token) return;
  const k = scope || 'me';
  try {
    let code = store.get('aau:wsc:' + k);
    if (!code) {
      const r = await api('GET', 'ws/' + (scope ? encodeURIComponent(scope) : 'me'));
      code = r.code;
      store.set('aau:wsc:' + k, code);
    }
    if (mode !== 'dash') return;
    if (!docPre || docPre.c !== code || Date.now() - docPre.at > 60000) {
      const o = { c: code, at: Date.now(), p: api('GET', 'doc/' + encodeURIComponent(code)) };
      docPre = o;
      o.p.catch(() => {
        if (docPre === o) docPre = null;
      });
    }
  } catch {}
}
async function openWorkspace(tab) {
  const k = scope || 'me';
  document.body.classList.add('wsLoad');
  try {
    wsWant = WS_REAL.includes(tab) ? tab : null;
    let code = store.get('aau:wsc:' + k);
    const fresh = async () => {
      const r = await api('GET', 'ws/' + (scope ? encodeURIComponent(scope) : 'me'));
      store.set('aau:wsc:' + k, r.code);
      return r.code;
    };
    if (!code) code = await fresh();
    if (mode === 'editor' && proj && proj.ws && proj.code === code) {
      WS.show(wsWant || 'canvas');
      return;
    }
    try {
      await openProject(code);
    } catch (x) {
      if (
        /^(40[34])|not found|denied|forbidden/i.test(String(x && (x.status || x.message))) ||
        true
      ) {
        const c2 = await fresh();
        if (c2 !== code) await openProject(c2);
        else throw x;
      }
    }
  } catch (x) {
    toast(x.message || 'The workspace could not be opened');
  } finally {
    document.body.classList.remove('wsLoad');
  }
}
