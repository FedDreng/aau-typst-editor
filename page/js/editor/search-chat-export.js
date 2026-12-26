/*
 * Search and replace across files, the chat, the packages panel, exporting pages
 * as PNG or SVG, turning spell checking on or off, a few shortcuts, and the
 * admin tools.
 */

let sq = store.get('aau:sq') || '',
  srep = '',
  sopt = { c: false, w: false, r: false },
  sres = [];
const SIC = { case: 'Aa', word: 'ab', re: '.*' };
function searchHtml() {
  const ed = proj && proj.canEdit;
  return `<div class="fh"><h3>Search</h3></div><input id="sqi" placeholder="Find in all files" value="${esc(sq)}" autocomplete="off" spellcheck="false">
  <div class="sopts">${Object.keys(SIC)
    .map(
      (k) =>
        `<button class="so ${sopt[k[0]] ? 'on' : ''}" data-so="${k[0]}" title="${{ case: 'Match case', word: 'Whole word', re: 'Regular expression' }[k]}">${SIC[k]}</button>`,
    )
    .join('')}<span id="scount"></span></div>
  ${ed ? `<input id="sri" placeholder="Replace with" value="${esc(srep)}" autocomplete="off" spellcheck="false"><div class="row"><button id="sall">Replace all</button></div>` : ''}
  <div id="sres"></div>`;
}
function searchRe() {
  if (!sq) return null;
  let src = sopt.r ? sq : sq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (sopt.w) src = '\\b(?:' + src + ')\\b';
  try {
    return new RegExp(src, 'g' + (sopt.c ? '' : 'i') + 'm');
  } catch {
    return false;
  }
}
function runSearch() {
  const out = $('sres'),
    cnt = $('scount');
  if (!out || !files) return;
  const re = searchRe();
  sres = [];
  if (re === false) {
    out.innerHTML = '<p class="hint">That regular expression is not valid.</p>';
    cnt.textContent = '';
    return;
  }
  if (!re) {
    out.innerHTML = '<p class="hint">Type to search every .typ and text file in the project.</p>';
    cnt.textContent = '';
    return;
  }
  let total = 0;
  for (const [name, yt] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const t = yt.toString(),
      hits = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(t)) && hits.length < 200) {
      if (!m[0].length) {
        re.lastIndex++;
        continue;
      }
      hits.push({ pos: m.index, len: m[0].length });
    }
    if (hits.length) {
      hits.forEach((h) => {
        const ls = t.lastIndexOf('\n', h.pos - 1) + 1,
          le = t.indexOf('\n', h.pos + h.len);
        const line = t.slice(0, h.pos).split('\n').length;
        h.line = line;
        h.pre = t.slice(Math.max(ls, h.pos - 30), h.pos);
        h.mid = t.slice(h.pos, h.pos + h.len);
        h.post = t.slice(h.pos + h.len, Math.min(le < 0 ? t.length : le, h.pos + h.len + 50));
      });
      sres.push({ name, hits });
      total += hits.length;
    }
  }
  cnt.textContent = total
    ? total +
      ' match' +
      (total === 1 ? '' : 'es') +
      ' in ' +
      sres.length +
      ' file' +
      (sres.length === 1 ? '' : 's')
    : 'No matches';
  const ed = proj && proj.canEdit;
  out.innerHTML = sres
    .map(
      (r, fi) =>
        `<div class="sf"><b>${esc(r.name)}</b><small>${r.hits.length}</small></div>` +
        r.hits
          .map(
            (h, hi) =>
              `<div class="sh" data-sf="${fi}" data-sh="${hi}"><span class="sl">` +
              `${h.line}</span><span class="st">${esc(h.pre)}<mark>${esc(h.mid)}</mark>` +
              `${esc(h.post)}</span>` +
              (ed
                ? `<button class="ib" data-srep="1" title="Replace this match">${IC.check}` +
                  `</button>`
                : '') +
              `</div>`,
          )
          .join(''),
    )
    .join('');
}
function replaceIn(name, hits, rep, re) {
  const yt = files.get(name);
  if (!yt) return;
  ydoc.transact(() => {
    [...hits]
      .sort((a, b) => b.pos - a.pos)
      .forEach((h) => {
        const cur = yt.toString().slice(h.pos, h.pos + h.len);
        let to = rep;
        if (re && sopt.r) {
          const one = new RegExp(re.source, re.flags.replace('g', ''));
          to = cur.replace(one, rep);
        }
        yt.delete(h.pos, h.len);
        yt.insert(h.pos, to);
      });
  });
}
function bindSearch() {
  const q = $('sqi');
  if (!q) return;
  q.oninput = () => {
    sq = q.value;
    store.set('aau:sq', sq);
    runSearch();
  };
  q.onkeydown = (e) => {
    if (e.key === 'Enter') {
      const h = sres[0] && sres[0].hits[0];
      if (h) jumpTo(sres[0].name, h.pos);
    }
  };
  const r = $('sri');
  if (r)
    r.oninput = () => {
      srep = r.value;
    };
  document.querySelectorAll('#side-body [data-so]').forEach(
    (b) =>
      (b.onclick = () => {
        sopt[b.dataset.so] = !sopt[b.dataset.so];
        b.classList.toggle('on', sopt[b.dataset.so]);
        runSearch();
      }),
  );
  const all = $('sall');
  if (all)
    all.onclick = async () => {
      const re = searchRe();
      if (!re || !sres.length) return;
      const n = sres.reduce((a, r) => a + r.hits.length, 0);
      if (
        !(await askConfirm(
          'Replace ' + n + ' match' + (n === 1 ? '' : 'es') + '?',
          'Every match becomes “' + srep + '”. You can undo it in each file with Ctrl/Cmd+Z.',
          { ok: 'Replace' },
        ))
      )
        return;
      sres.forEach((r) => replaceIn(r.name, r.hits, srep, re));
      runSearch();
      toast('Replaced ' + n + ' match' + (n === 1 ? '' : 'es'));
    };
  $('sres').onclick = (e) => {
    const row = e.target.closest('.sh');
    if (!row) return;
    const r = sres[+row.dataset.sf],
      h = r && r.hits[+row.dataset.sh];
    if (!h) return;
    if (e.target.closest('[data-srep]')) {
      replaceIn(r.name, [h], srep, searchRe());
      runSearch();
      return;
    }
    jumpTo(r.name, h.pos);
  };
  runSearch();
}
let sT;
(function () {
  const ob = () => {
    clearTimeout(sT);
    sT = setTimeout(() => {
      if (
        sideTab === 'search' &&
        $('sres') &&
        document.activeElement &&
        !document.activeElement.closest('#side-body')
      )
        runSearch();
    }, 400);
  };
  document.addEventListener('keyup', ob);
})();
/* ---- chat ---- */
let chatMsgs = [],
  chatSeen = 0;
async function loadChat() {
  if (!proj || !proj.canComment) return;
  const code = proj.code;
  try {
    const r = await api('GET', 'chat/' + code);
    if (!proj || proj.code !== code) return;
    chatMsgs = r;
    atTell('chat', code, r);
  } catch {
    return;
  }
  if (sideTab === 'chat') {
    chatSeen = chatMsgs.length;
    paintChat();
  }
  chatBadge();
}
function chatBadge() {
  const b = $('chbadge');
  if (!b) return;
  const n =
    sideTab === 'chat' ? 0 : Math.max(0, chatMsgs.filter((m) => !m.mine).length - chatSeenOthers());
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : n;
}
function chatSeenOthers() {
  let n = 0;
  try {
    n = +store.get('aau:chat:' + (proj && proj.code)) || 0;
  } catch {}
  return n;
}
function chatHtml() {
  if (proj && !proj.canComment)
    return '<div class="fh"><h3>Chat</h3></div><p class="hint">Chat is not available with the view-only link.</p>';
  return (
    `<div class="fh"><h3>Chat</h3></div><div id="chlist" class="chl"></div>` +
    `<div class="cmrep">` +
    `<textarea id="chin" rows="1" placeholder="Message the group… (@ to mention)">` +
    `${esc(drafts.chat || '')}</textarea><button id="chsend">Send</button>` +
    `</div>`
  );
}
function paintChat() {
  const l = $('chlist');
  if (!l) return;
  const bottom = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
  l.innerHTML = chatMsgs.length
    ? chatMsgs
        .map(
          (m) =>
            `<div class="chm${m.mine ? ' me' : ''}">` +
            `${m.mine ? '' : avatarHtml(m, 22)}<div class="chb"><small>` +
            `${m.mine ? 'You' : esc(m.name)} · ${fmtT(m.time)}</small><div>` +
            `${atHtml(m).replace(/\n/g, '<br>')}</div></div></div>`,
        )
        .join('')
    : '<p class="hint">No messages yet. Say hi to your group.</p>';
  fillAvatars(l);
  if (bottom || !l.dataset.init) {
    l.scrollTop = l.scrollHeight;
    l.dataset.init = 1;
  }
  try {
    store.set('aau:chat:' + proj.code, String(chatMsgs.filter((m) => !m.mine).length));
  } catch {}
}
function bindChat() {
  const i = $('chin'),
    b = $('chsend');
  if (!i) return;
  // the box grows with the text (up to 120px) and shrinks back when it is emptied
  const fit = () => {
    i.style.height = 'auto';
    i.style.height = Math.min(120, i.scrollHeight) + 'px';
  };
  const send = async () => {
    const t = i.value.trim();
    if (!t) return;
    i.value = '';
    drafts.chat = '';
    fit();
    try {
      await api('POST', 'chat/' + proj.code, { text: t });
      await loadChat();
    } catch (x) {
      toast(x.message);
      i.value = t;
      fit();
    }
  };
  b.onclick = send;
  i.oninput = () => {
    drafts.chat = i.value;
    fit();
  };
  if (i.value) fit(); // a saved draft gets the right size straight away
  i.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };
  chatSeen = chatMsgs.length;
  paintChat();
  chatBadge();
}
/* ---- packages ---- */
let pkgList = null;
function pkgsHtml() {
  return (
    `<div class="fh"><h3>Packages</h3></div>` +
    `<p class="hint">These packages are bundled with the editor and work offline. ` +
    `Click one to insert its import at the cursor.</p><div id="pklist">` +
    `<p class="hint">Loading…</p></div><p class="hint">` +
    `<a href="https://typst.app/universe" target="_blank" rel="noopener">Browse ` +
    `Typst Universe</a> for more. Write the import line of any package there, and it is ` +
    `fetched by itself.</p>`
  );
}
async function bindPkgs() {
  const l = $('pklist');
  if (!l) return;
  if (!pkgList) {
    try {
      pkgList = await api('GET', 'packages');
    } catch {
      pkgList = [];
    }
  }
  if (!$('pklist')) return;
  l.innerHTML = pkgList.length
    ? pkgList
        .map(
          (p) =>
            `<button class="item nm pk" data-pk="${esc(p.name)}:${esc(p.version)}" style="display:block;width:100%">` +
            `<b>${esc(p.name)}</b> <small>${esc(p.version)}</small></button>`,
        )
        .join('')
    : '<p class="hint">No bundled packages found.</p>';
  l.onclick = (e) => {
    const b = e.target.closest('[data-pk]');
    if (!b) return;
    if (!view || !proj.canEdit) {
      toast('Open a file you can edit first');
      return;
    }
    const t = `#import "@preview/${b.dataset.pk}": *\n`;
    view.dispatch({ changes: { from: view.state.selection.main.head, insert: t } });
    view.focus();
    toast('Inserted import');
  };
}
/* ---- export PNG / SVG with page range ---- */
function parseRange(t, n) {
  t = (t || '').trim();
  if (!t) return Array.from({ length: n }, (_, i) => i);
  const s = new Set();
  for (const part of t.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) return null;
    let a = +m[1],
      b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    for (let i = a; i <= b; i++) if (i >= 1 && i <= n) s.add(i - 1);
  }
  return [...s].sort((a, b) => a - b);
}
function pageSvgs(text) {
  const tmp = document.createElement('div');
  tmp.innerHTML = stripHandlers(text);
  cleanSvg(tmp);
  tmp.querySelectorAll('[data-goto]').forEach((n) => n.removeAttribute('data-goto'));
  const root = tmp.querySelector('svg.typst-doc');
  if (!root) return [];
  const pages = [...root.children].filter((n) => n.classList && n.classList.contains('typst-page'));
  const others = [...root.children].filter((n) => !pages.includes(n));
  return pages.map((p) => {
    const w = parseFloat(p.getAttribute('data-page-width')) || 595,
      h = parseFloat(p.getAttribute('data-page-height')) || 842;
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('xmlns', SVGNS);
    s.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    s.setAttribute('class', 'typst-doc');
    s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.setAttribute('width', w);
    s.setAttribute('height', h);
    others.forEach((o) => s.appendChild(o.cloneNode(true)));
    const c = p.cloneNode(true);
    c.setAttribute('transform', 'translate(0, 0)');
    s.appendChild(c);
    s.querySelectorAll('foreignObject').forEach((x) => x.remove());
    return { svg: new XMLSerializer().serializeToString(s), w, h };
  });
}
async function svgToPng(svg, w, h, scale) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * scale);
    cv.height = Math.round(h * scale);
    const x = cv.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, cv.width, cv.height);
    x.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
    return new Uint8Array(await b.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function exportPages(fmt) {
  if (!ready || !proj) return;
  const opt = await modal((c, done) => {
    c.innerHTML =
      `<b>Export ${fmt.toUpperCase()}</b>` +
      `<p class="mm">Pages (empty means all, for example 1-3, 5)</p>` +
      `<input type="text" id="xr" placeholder="All pages">` +
      (fmt === 'png'
        ? `<p class="mm">Resolution</p><div class="seg">` +
          [1, 2, 3]
            .map((n) => `<button data-sc="${n}" class="${n === 2 ? 'on' : ''}">${n}×</button>`)
            .join('') +
          `</div>`
        : '') +
      `<div class="row" style="margin-top:14px">` +
      `<button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">Export</button></div>`;
    let sc = 2;
    c.querySelectorAll('[data-sc]').forEach(
      (b) =>
        (b.onclick = () => {
          sc = +b.dataset.sc;
          c.querySelectorAll('[data-sc]').forEach((x) => x.classList.toggle('on', x === b));
        }),
    );
    c.querySelector('[data-r=x]').onclick = () => done(null);
    c.querySelector('[data-r=ok]').onclick = () => done({ r: c.querySelector('#xr').value, sc });
    setTimeout(() => c.querySelector('#xr').focus(), 30);
  });
  if (!opt) return;
  sayStatus('Exporting ' + fmt.toUpperCase() + '…');
  try {
    const svg = await withTypst(async () => {
      await prepare(true); // the pictures as they are
      return $typst.svg({ mainFilePath: '/' + mainName() });
    });
    const pages = pageSvgs(svg);
    let idx = parseRange(opt.r, pages.length);
    if (idx && supKeep(pages.length)) idx = idx.filter((i) => supKeep(pages.length).has(i));
    if (!idx || !idx.length) {
      sayStatus('');
      return toast('That page range is not valid');
    }
    const te = new TextEncoder(),
      pad = (n) => String(n + 1).padStart(String(pages.length).length, '0'),
      base = safe(proj.title);
    if (idx.length === 1 && fmt === 'svg') {
      dl(
        base + '-' + pad(idx[0]) + '.svg',
        new Blob([pages[idx[0]].svg], { type: 'image/svg+xml' }),
      );
    } else {
      const ents = [];
      for (const i of idx) {
        const p = pages[i];
        ents.push([
          base + '-' + pad(i) + '.' + fmt,
          fmt === 'svg' ? te.encode(p.svg) : await svgToPng(p.svg, p.w, p.h, opt.sc),
        ]);
      }
      if (ents.length === 1) dl(ents[0][0], new Blob([ents[0][1]], { type: 'image/png' }));
      else dl(base + '-' + fmt + '.zip', makeZip(ents));
    }
    sayStatus(fmt.toUpperCase() + ' exported');
  } catch (e) {
    sayStatus('');
    toast('Export failed: ' + ((e && e.message) || e));
  }
}
$('mvtoggle').onclick = () => {
  const p = document.body.classList.toggle('mv-prev');
  $('mvtoggle').textContent = p ? 'Editor' : 'Preview';
};
/* ---- spell check ---- */
function spellOn() {
  return store.get('aau:spell') !== 'off';
}
function spellLang() {
  return store.get('aau:spelllang') || '';
}
function applySpell() {
  if (!view) return;
  const c = view.contentDOM;
  c.setAttribute('spellcheck', 'false');
  c.setAttribute('autocorrect', 'off');
  c.setAttribute('autocapitalize', 'off');
  const l = spellLang() || projLang();
  if (l) c.setAttribute('lang', l);
  else c.removeAttribute('lang');
  C.refreshSpell(view);
}
/* ---- shortcuts ---- */
addEventListener('keydown', (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.shiftKey &&
    (e.key === 'F' || e.key === 'f') &&
    mode === 'editor'
  ) {
    e.preventDefault();
    const sel =
      view && view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
    if (sel && !sel.includes('\n')) {
      sq = sel;
      store.set('aau:sq', sq);
    }
    sideTab = 'search';
    setSideOpen(true);
    render(true);
    setTimeout(() => {
      const q = $('sqi');
      if (q) {
        q.focus();
        q.select();
      }
    }, 30);
  }
});

async function adminTools() {
  let d;
  try {
    d = await api('GET', 'admin/users');
  } catch (x) {
    return toast(x.message);
  }
  await modal((c, done) => {
    c.classList.add('wide');
    c.innerHTML =
      `<b>Admin tools</b><p class="mm">${d.users.length} users · ${d.projects}` +
      ` projects · ${d.teams} teams · data ${(d.size / 1048576).toFixed(1)}` +
      ` MB · ${d.backups} daily backups kept</p><div class="adm">` +
      d.users
        .map(
          (u) =>
            `<div class="inb"><div class="who"><b>${esc(u.name)}</b><small>` +
            `${esc(u.email)} · ${u.projects} project${u.projects === 1 ? '' : 's'}` +
            `${u.gh ? ' · GitHub' : ''}</small></div>` +
            (u.email === me.email
              ? ''
              : `<button data-rpw="${esc(u.email)}">Reset password</button>` +
                `<button data-del="${esc(u.email)}">Delete</button>`) +
            `</div>`,
        )
        .join('') +
      `</div><div class="adal"><p class="mm"><b>Allowed emails</b></p>` +
      `<p class="mm" id="admad"></p><div class="adlist" id="admal"></div>` +
      `<form class="adadd" id="admaf">` +
      `<input type="email" id="admae" placeholder="friend@example.com" autocomplete="off" aria-label="Email to allow">` +
      `<button type="submit" class="primary">Allow</button></form></div>` +
      `<div class="row" style="margin-top:12px">` +
      `<button id="admb">Download full backup</button>` +
      `<button id="admx">Overview (JSON)</button>` +
      `<button data-r="x">Close</button></div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    {
      const lst = c.querySelector('#admal'),
        note = c.querySelector('#admad');
      const paint = (r) => {
        note.textContent =
          'These addresses can sign up and be invited to teams' +
          (r.domain ? ' even though they are not @' + r.domain : '') +
          '.';
        lst.innerHTML =
          (r.env.concat(r.list).length ? '' : '<p class="mm">Nobody added yet.</p>') +
          r.env
            .map(
              (e) =>
                `<div class="adr"><span>${esc(e)}</span><small>set on the server</small></div>`,
            )
            .join('') +
          r.list
            .map(
              (e) =>
                `<div class="adr"><span>${esc(e)}</span><button type="button" data-ral="${esc(e)}" aria-label="Remove ${esc(e)}` +
                `">Remove</button></div>`,
            )
            .join('');
        lst.querySelectorAll('[data-ral]').forEach(
          (b) =>
            (b.onclick = async () => {
              try {
                paint(await api('DELETE', 'admin/allowed/' + encodeURIComponent(b.dataset.ral)));
              } catch (x) {
                toast(x.message);
              }
            }),
        );
      };
      api('GET', 'admin/allowed')
        .then(paint)
        .catch((x) => toast(x.message));
      c.querySelector('#admaf').onsubmit = async (ev) => {
        ev.preventDefault();
        const i = c.querySelector('#admae'),
          v = i.value.trim();
        if (!v) return;
        try {
          paint(await api('POST', 'admin/allowed', { email: v }));
          i.value = '';
        } catch (x) {
          toast(x.message);
        }
      };
    }
    c.querySelector('#admx').onclick = async () => {
      try {
        const r = await fetch('/api/admin/export', {
          headers: { Authorization: 'Bearer ' + token },
        });
        dl('aau-typst-overview.json', await r.blob());
      } catch (x) {
        toast(x.message);
      }
    };
    c.querySelector('#admb').onclick = async () => {
      try {
        toast('Preparing the backup…');
        const r = await fetch('/api/admin/backup', {
          headers: { Authorization: 'Bearer ' + token },
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error || 'The backup failed');
        }
        dl('aau-typst-backup-' + new Date().toISOString().slice(0, 10) + '.tar.gz', await r.blob());
      } catch (x) {
        toast(x.message);
      }
    };
    c.querySelectorAll('[data-rpw]').forEach(
      (b) =>
        (b.onclick = async () => {
          if (
            !(await askConfirm(
              'Reset the password for ' + b.dataset.rpw + '?',
              'They will be logged out.',
              { ok: 'Reset', danger: true },
            ))
          )
            return;
          try {
            const r = await api('POST', 'admin/resetpw/' + encodeURIComponent(b.dataset.rpw), {});
            await askText('Temporary password', {
              value: r.password,
              label: 'Send it to ' + b.dataset.rpw + ' and ask them to change it.',
              ok: 'Done',
            });
          } catch (x) {
            toast(x.message);
          }
        }),
    );
    c.querySelectorAll('[data-del]').forEach(
      (b) =>
        (b.onclick = async () => {
          if (
            !(await askConfirm(
              'Delete the account ' + b.dataset.del + '?',
              'Their projects stay on the server.',
              { ok: 'Delete', danger: true },
            ))
          )
            return;
          try {
            await api('DELETE', 'admin/user/' + encodeURIComponent(b.dataset.del));
            b.closest('.inb').remove();
          } catch (x) {
            toast(x.message);
          }
        }),
    );
  });
}
