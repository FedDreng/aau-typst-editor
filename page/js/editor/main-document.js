/*
 * Which file is the main document, previewing another file on its own, the
 * outline from the main document, jumping to where a collaborator is writing,
 * and poke pop-ups. Also the home logo, the main-document button in the editor
 * bar, the menu on a collaborator's picture, the spelling language and
 * auto-correct.
 */

const PIN_SVG =
  '<svg viewBox="0 0 24 24"><path d="M12 17v4M8.5 3.5h7l-1 6 3 3.5h-12l3-3.5z"/></svg>';
let localPrev = null;
function mainName() {
  if (!files) return 'main.typ';
  const m = ydoc && ydoc.getMap('meta').get('main');
  if (m && files.has(m) && /\.typ$/i.test(m)) return m;
  if (files.has('main.typ')) return 'main.typ';
  for (const k of files.keys()) if (/\.typ$/i.test(k)) return k;
  return 'main.typ';
}
const previewName = () => (localPrev && files && files.has(localPrev) ? localPrev : mainName());
const nTyp = () => {
  let n = 0;
  if (files)
    files.forEach((t, k) => {
      if (/\.typ$/i.test(k)) n++;
    });
  return n;
};
function updatePvNote() {
  const fb = $('pvfol');
  if (fb) fb.hidden = !!(active && /\.final$/i.test(active));
  const n = $('pvnote');
  if (!n) return;
  if (localPrev && files && files.has(localPrev) && localPrev !== mainName()) {
    n.title = '';
    n.innerHTML =
      '· viewing <b>' +
      esc(localPrev) +
      '</b> (just you) · <button class="link" id="pvback" title="Back to ' +
      esc(mainName()) +
      '">Back to main</button>';
  } else {
    // short, so it fits next to the zoom buttons; the whole sentence is in the tooltip
    const fin = active && /\.final$/i.test(active);
    n.textContent = fin ? '' : '· double-click to jump to the source';
    n.title = fin
      ? ''
      : 'Double-click text, or click a picture or table, to jump to that place in the source';
  }
}
function recompileNow() {
  lastSvg = '';
  updatePvNote();
  render(true);
  refreshOutline();
  compile();
}
/* the preview never shows one document while another is compiling: pvShown is the project/file it
   currently shows */
let pvShown = '';
function pvBlank(t, k) {
  const h = $('view');
  if (!h) return;
  const m = document.createElement('div');
  m.id = 'msg';
  m.className = 'pv-wait';
  m.dataset.k = k || '';
  if (t) {
    const sp = document.createElement('span');
    sp.className = 'pv-spin';
    m.append(sp, t);
  }
  h.replaceChildren(m);
  if (pvZ) pvZ.replaceChildren(); // the old pages go (the zoom's box is put back with new ones)
  h.scrollTop = 0;
  pvPrev = [];
  lastSvg = '';
  lastPageCount = 0;
  pvShown = '';
}
function setPreview(n) {
  localPrev = !n || n === mainName() ? null : n;
  recompileNow();
}
function setMain(n) {
  if (!ydoc || !proj || !proj.canEdit || !files || !files.has(n)) return;
  ydoc.getMap('meta').set('main', n);
  localPrev = null;
  toast(n + ' is now the main document');
}
$('pvnote').addEventListener('click', (e) => {
  if (e.target.closest('#pvback')) setPreview(null);
});
function rowActs(it, ed) {
  const typ = /\.typ$/i.test(it.n),
    pv = previewName(),
    mn = mainName();
  let h = '',
    a = dlAct(it.n);
  if (typ) {
    if (it.n === mn && nTyp() > 1)
      h +=
        '<span class="mainb" title="Main document: this is what the preview and outline follow">main</span>';
    const on = it.n === pv;
    h +=
      `<button class="ia eyeb${on ? ' on' : ''}" data-act="prevfile" data-n="${esc(it.n)}" title="` +
      (on ? 'Showing this file in the preview' : 'Show this file in the preview (only for you)') +
      `" aria-label="Preview ${esc(it.n)}" aria-pressed="${on}">${IC.eye}` +
      `</button>`;
  }
  if (ed)
    a +=
      `<button class="ia" data-act="renfile" data-n="${esc(it.n)}" title="Rename" aria-label="Rename ${esc(it.n)}">` +
      `${IC.pencil}</button>`;
  if (ed && it.n !== 'main.typ')
    a += `<button class="ia" data-act="delfile" data-n="${esc(it.n)}" title="Delete">${IC.x}</button>`;
  return h + (a ? `<span class="ias">${a}</span>` : '');
}
function mainSettingHtml(ed) {
  const ts = [...(files ? files.keys() : [])].filter((n) => /\.typ$/i.test(n)).sort();
  if (!ts.length) return '';
  const mn = mainName();
  return ed
    ? `<label>Main document</label>` +
        ddHtml(
          'pmain',
          ts.map((n) => [n, n]),
          mn,
        ) +
        `<p class="hint" style="margin:6px 0 10px">The preview, PDF export and outline ` +
        `follow this file. Use the eye icon next to a file to look at it just for ` +
        `yourself.</p>`
    : `<p class="hint">Main document: <b>${esc(mn)}</b></p>`;
}
/* outline follows the main document and the files it includes */
function outlineItems() {
  if (!files) return [];
  const out = [],
    seen = new Set();
  const walkFile = (name, depth) => {
    if (seen.has(name) || depth > 8 || !files.has(name) || !/\.typ$/i.test(name)) return;
    seen.add(name);
    const t = files.get(name).toString(),
      dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '';
    let pos = 0,
      raw = false,
      blk = false;
    for (const ln of t.split('\n')) {
      const start = pos;
      pos += ln.length + 1;
      if (/^\s*```/.test(ln)) {
        raw = !raw;
        continue;
      }
      if (raw) continue;
      if (blk) {
        if (ln.includes('*/')) blk = false;
        continue;
      }
      if (/^\s*\/\*/.test(ln) && !ln.includes('*/')) {
        blk = true;
        continue;
      }
      const inc = /^\s*#include\s+"([^"]+)"/.exec(ln);
      if (inc) {
        let p = inc[1];
        if (p[0] === '/') p = p.slice(1);
        else p = dir + p;
        const parts = [];
        for (const s of p.split('/')) {
          if (s === '..') parts.pop();
          else if (s && s !== '.') parts.push(s);
        }
        walkFile(parts.join('/'), depth + 1);
        continue;
      }
      const m = /^(\s*)(=+)\s+(.+?)\s*$/.exec(ln);
      if (!m) continue;
      out.push({
        lvl: Math.min(6, m[2].length),
        text: m[3].replace(/\s*<[^>]+>\s*$/, '').replace(/[*_]/g, ''),
        pos: start + m[1].length,
        file: name,
      });
    }
  };
  walkFile(previewName(), 0);
  if (active && !seen.has(active) && /\.typ$/i.test(active)) walkFile(active, 0);
  return out;
}

/* collaborators: click a face to jump to where they are working */
$('users').addEventListener('click', (e) => {
  const c = e.target.closest('.chip[data-cid]');
  if (c && provider && files) chipMenu(+c.dataset.cid);
});
$('users').addEventListener('keydown', (e) => {
  const c = e.target.closest && e.target.closest('.chip[data-cid]');
  if (c && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    c.click();
  }
});

/* poke popups (bottom right) */
let pokeT0 = +(store.get('aau:poketime') || 0),
  pokeBusy = false;
function showPokePop(n) {
  let box = $('pokepops');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pokepops';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const who = String(n.title || 'Someone poked you').replace(/\s+poked you.*$/, '') || 'Someone',
    card = document.createElement('div');
  card.className = 'pokepop';
  card.innerHTML =
    `<span class="pkem">${wsIc('hand', 22)}</span><div class="pkt"><b>` +
    `${esc(who)} poked you</b><small>` +
    esc(
      n.title && /times\)/.test(n.title)
        ? n.title.replace(/^.*poked you/, 'Poked you')
        : 'Say hi back?',
    ) +
    `</small></div><button class="pkb" data-r="back">Poke back</button>` +
    `<button class="pkx" data-r="x" aria-label="Dismiss">${IC.x}</button>`;
  const close = () => {
    card.classList.add('out');
    setTimeout(() => card.remove(), 250);
  };
  card.querySelector('[data-r=x]').onclick = close;
  card.querySelector('[data-r=back]').onclick = async () => {
    close();
    if (n.from) await doPoke(n.from, who);
  };
  box.appendChild(card);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(close, 12000);
}
async function pollPokes() {
  if (pokeBusy || !me || !token || document.hidden) return;
  pokeBusy = true;
  try {
    const list = await api('GET', 'notes');
    let mx = pokeT0;
    for (const n of list.slice().reverse()) {
      if (n.kind === 'poke' && !n.read && n.time > pokeT0) {
        showPokePop(n);
        mx = Math.max(mx, n.time);
      }
    }
    if (mx !== pokeT0) {
      pokeT0 = mx;
      store.set('aau:poketime', String(mx));
    }
  } catch {}
  pokeBusy = false;
}
setInterval(pollPokes, 8000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) setTimeout(pollPokes, 300);
});
setTimeout(pollPokes, 2500);

/* ===== home logo, main-document button in the editor bar, collaborator menu with poke, spelling
   language, auto-correct ===== */
const acOn = () => store.get('aau:autocorrect') !== 'off';
let plT = 0,
  plV = '';
function projLang() {
  const now = Date.now();
  if (now - plT < 1500) return plV;
  plT = now;
  plV = '';
  try {
    if (files)
      for (const [n, t] of files.entries()) {
        if (!/\.typ$/i.test(n)) continue;
        const m = /#set\s+text\([^)]*\blang\s*:\s*"([a-z]{2,3}(?:-[A-Za-z]{2,4})?)"/.exec(
          t.toString(),
        );
        if (m) {
          plV = m[1];
          break;
        }
      }
  } catch {}
  return plV;
}
const acLang = () => spellLang() || projLang() || 'en';
function homeLogo() {
  qnTab = false;
  favOpen = false;
  folder = null;
  dq = '';
  if (mode === 'editor') return showDash(true);
  homeOn = true;
  return loadDash();
}
(function () {
  const l = document.querySelector('header .logo');
  if (!l) return;
  l.setAttribute('role', 'link');
  l.setAttribute('tabindex', '0');
  l.setAttribute('title', 'Go to your dashboard');
  l.addEventListener('click', () => {
    if (me) homeLogo();
  });
  l.addEventListener('keydown', (e) => {
    if (me && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      homeLogo();
    }
  });
})();

/* clicking a collaborator: jump to their cursor or poke them */
async function doPokeAh(ah, name) {
  try {
    await api('POST', 'poke', { ah });
    toast('Poked ' + (name || 'them') + '!');
  } catch (x) {
    toast(x.message);
  }
}
function chipMenu(id) {
  const s = provider && provider.awareness.getStates().get(id);
  if (!s || !s.user) return;
  if (id === provider.awareness.clientID) return toast('That is you');
  const nm = s.user.name || 'them',
    here = s.file && files && files.has(s.file);
  modal((c, done) => {
    c.style.width = 'min(340px,92vw)';
    c.innerHTML =
      `<b>${esc(nm)}</b><p class="mm">` +
      (here ? 'Working in <b>' + esc(s.file) + '</b>' : 'Not in a file right now') +
      `</p><div class="cmenu"><button data-r="go"${here ? '' : ' disabled'}` +
      `>Go to their cursor</button><button data-r="poke">Poke ${esc(nm)}` +
      `</button></div><div class="row"><button data-r="x">Close</button></div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    c.querySelector('[data-r=go]').onclick = () => {
      done(null);
      goToCursor(id);
    };
    c.querySelector('[data-r=poke]').onclick = () => {
      done(null);
      doPokeAh(s.user.ah, nm);
    };
    c.querySelector('[data-r=go]').focus();
  });
}
function goToCursor(id) {
  const s = provider && provider.awareness.getStates().get(id);
  if (!s || !s.file || !files || !files.has(s.file))
    return toast('They are not in a file right now');
  let pos = 0;
  try {
    const cur = s.cursor && (s.cursor.head || s.cursor.anchor);
    if (cur) {
      const ap = Y.createAbsolutePositionFromRelativePosition(
        Y.createRelativePositionFromJSON(cur),
        ydoc,
      );
      if (ap && ap.type === files.get(s.file)) pos = ap.index;
    }
  } catch {}
  jumpTo(s.file, pos);
}
