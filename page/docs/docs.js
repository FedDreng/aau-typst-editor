/* The documentation pages (/docs and /docs/hosting). They render FEATURES.md, GUIDE.md and
   DEPLOY.md
   in the browser, so the docs are always the same as the files in the folder.
   Each "## heading" becomes one page in the sidebar; "### headings" are listed under "On this
   page". */
(() => {
  'use strict';
  const PAGES = [
    { id: 'features', title: 'Features & shortcuts', path: '/docs', src: '/docs/features.md' },
    { id: 'guide', title: 'Using the editor', path: '/docs/guide', src: '/docs/guide.md' },
    { id: 'hosting', title: 'Hosting your own', path: '/docs/hosting', src: '/docs/hosting.md' },
  ];
  const LINK_MAP = {
    'FEATURES.md': '/docs',
    'GUIDE.md': '/docs/guide',
    'README.md': '/docs/guide',
    'DEPLOY.md': '/docs/hosting',
  };
  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const plain = (s) =>
    String(s)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<\/?kbd>/g, '')
      .replace(/[`*]/g, '')
      .trim();

  try {
    const t = localStorage.getItem('aau:theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  } catch {}

  /* ---------- Markdown: the subset these guides use ---------- */
  function inline(src) {
    const keep = [];
    const hold = (h) => '\u0000' + (keep.push(h) - 1) + '\u0000';
    let s = src.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
      const href = linkHref(u);
      return href ? hold('<a href="' + esc(href) + '">' + inline(t) + '</a>') : hold(inline(t));
    });
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, q, c) =>
      hold('<code>' + esc(c.trim() === '' ? c : c.replace(/^ (.*) $/, '$1')) + '</code>'),
    );
    s = esc(s);
    s = s.replace(/&lt;kbd&gt;(.*?)&lt;\/kbd&gt;/g, '<kbd>$1</kbd>'); // keys, written <kbd>Ctrl</kbd> as on GitHub (the text inside is already escaped)
    s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w*])\*([^*\s](?:[^*]*?[^*\s])?)\*(?![\w*])/g, '$1<em>$2</em>');
    s = s.replace(/\bhttps?:\/\/[^\s<]+/g, (u) => {
      const t = /[.,;:!?)]+$/.exec(u),
        tail = t ? t[0] : '',
        url = tail ? u.slice(0, -tail.length) : u;
      return '<a href="' + url + '" rel="noopener" target="_blank">' + url + '</a>' + tail;
    });
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  }
  function linkHref(u) {
    const [file, hash] = u.split('#');
    if (LINK_MAP[file] && (!hash || /^[\w-]+$/.test(hash)))
      return LINK_MAP[file] + (hash ? '#' + hash : '');
    if (/^#[\w-]+$/.test(u) || /^https?:\/\//i.test(u) || /^mailto:/i.test(u)) return u;
    return null;
  }
  const indentOf = (l) => l.search(/\S|$/);
  const RE = {
    fence: /^(\s*)(`{3,}|~{3,})\s*([\w+-]*)\s*$/,
    head: /^(#{1,6})\s+(.*?)\s*#*\s*$/,
    hr: /^\s*([-*_])(\s*\1){2,}\s*$/,
    list: /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/,
    quote: /^\s*>\s?/,
    tsep: /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/,
  };
  const isTable = (ls, i) => /^\s*\|/.test(ls[i]) && i + 1 < ls.length && RE.tsep.test(ls[i + 1]);
  const startsBlock = (ls, i) =>
    RE.fence.test(ls[i]) ||
    RE.head.test(ls[i]) ||
    RE.hr.test(ls[i]) ||
    RE.list.test(ls[i]) ||
    RE.quote.test(ls[i]) ||
    isTable(ls, i);
  const cells = (l) =>
    l
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replace(/\\\|/g, '|'));

  function blocks(ls) {
    const out = [];
    let i = 0,
      m;
    while (i < ls.length) {
      const l = ls[i];
      if (!l.trim()) {
        i++;
        continue;
      }
      if ((m = RE.fence.exec(l))) {
        const ind = m[1].length,
          fence = m[2],
          body = [];
        i++;
        while (
          i < ls.length &&
          !(ls[i].trim().startsWith(fence) && ls[i].trim().replace(/[`~]/g, '') === '')
        ) {
          body.push(ls[i].slice(Math.min(ind, indentOf(ls[i]))));
          i++;
        }
        i++;
        out.push({ t: 'code', text: body.join('\n') });
        continue;
      }
      if ((m = RE.head.exec(l))) {
        out.push({ t: 'h', lv: m[1].length, raw: m[2] });
        i++;
        continue;
      }
      if (RE.hr.test(l)) {
        out.push({ t: 'hr' });
        i++;
        continue;
      }
      if (isTable(ls, i)) {
        const head = cells(l),
          al = cells(ls[i + 1]).map((c) =>
            /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : '',
          );
        i += 2;
        const rows = [];
        while (i < ls.length && /^\s*\|/.test(ls[i])) {
          rows.push(cells(ls[i]));
          i++;
        }
        out.push({ t: 'table', head, al, rows });
        continue;
      }
      if (RE.quote.test(l)) {
        const q = [];
        while (i < ls.length && ls[i].trim() && (RE.quote.test(ls[i]) || q.length)) {
          if (!RE.quote.test(ls[i]) && startsBlock(ls, i)) break;
          q.push(ls[i].replace(RE.quote, ''));
          i++;
        }
        out.push({ t: 'quote', kids: blocks(q) });
        continue;
      }
      if ((m = RE.list.exec(l))) {
        i = list(ls, i, out);
        continue;
      }
      const p = [l.trim()];
      i++;
      while (i < ls.length && ls[i].trim() && !startsBlock(ls, i)) {
        p.push(ls[i].trim());
        i++;
      }
      out.push({ t: 'p', text: p.join(' ') });
    }
    return out;
  }
  function list(ls, i, out) {
    const m0 = RE.list.exec(ls[i]),
      base = m0[1].length,
      ordered = /\d/.test(m0[2]),
      start = ordered ? parseInt(m0[2], 10) : 1,
      items = [];
    let loose = false;
    while (i < ls.length) {
      const m = RE.list.exec(ls[i]);
      if (!m || Math.abs(m[1].length - base) > 1 || /\d/.test(m[2]) !== ordered) break;
      const cIndent = ls[i].length - m[3].length,
        body = [m[3]];
      i++;
      while (i < ls.length) {
        const l = ls[i];
        if (!l.trim()) {
          let j = i;
          while (j < ls.length && !ls[j].trim()) j++;
          if (
            j < ls.length &&
            indentOf(ls[j]) > base &&
            !(RE.list.test(ls[j]) && indentOf(ls[j]) <= base + 1)
          ) {
            for (; i < j; i++) body.push('');
            continue;
          }
          if (j < ls.length) {
            const n = RE.list.exec(ls[j]);
            if (n && Math.abs(n[1].length - base) <= 1 && /\d/.test(n[2]) === ordered) {
              loose = true;
              i = j;
            }
          }
          break;
        }
        const ind = indentOf(l);
        if (ind > base && !(RE.list.test(l) && ind <= base + 1)) {
          body.push(l.slice(Math.min(ind, cIndent)));
          i++;
          continue;
        }
        if (ind <= base && !startsBlock(ls, i) && body[body.length - 1] !== '') {
          body.push(l.trim());
          i++;
          continue;
        }
        break;
      }
      if (body.includes('')) loose = true;
      items.push(blocks(body));
      if (i >= ls.length || !RE.list.test(ls[i])) break;
    }
    out.push({ t: 'list', ordered, start, items, loose });
    return i;
  }

  /* ---------- headings get stable, unique ids ---------- */
  function makeSlugger() {
    const seen = new Map();
    return (s) => {
      let b =
        plain(s)
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-+|-+$/g, '') || 'section';
      const n = seen.get(b) || 0;
      seen.set(b, n + 1);
      return n ? b + '-' + n : b;
    };
  }
  function render(bs) {
    return bs
      .map((b) => {
        switch (b.t) {
          case 'h':
            return (
              `<h${b.lv} id="${esc(b.id)}">${inline(b.raw)}<a class="hash" href="#${esc(b.id)}` +
              `" aria-label="Link to this section">#</a></h${b.lv}>`
            );
          case 'p':
            return `<p>${inline(b.text)}</p>`;
          case 'hr':
            return '<hr>';
          case 'code':
            return (
              `<div class="code"><pre><code>${esc(b.text)}</code></pre>` +
              `<button type="button" class="copy" aria-label="Copy">Copy</button></div>`
            );
          case 'quote':
            return `<blockquote>${render(b.kids)}</blockquote>`;
          case 'table': {
            const al = (k) => (b.al[k] ? ` style="text-align:${b.al[k]}"` : '');
            return (
              `<div class="tbl"><table><thead><tr>` +
              b.head.map((c, k) => `<th${al(k)}>${inline(c)}</th>`).join('') +
              `</tr></thead><tbody>` +
              b.rows
                .map(
                  (r) =>
                    `<tr>` +
                    b.head.map((_, k) => `<td${al(k)}>${inline(r[k] || '')}</td>`).join('') +
                    `</tr>`,
                )
                .join('') +
              `</tbody></table></div>`
            );
          }
          case 'list': {
            const tag = b.ordered ? 'ol' : 'ul',
              st = b.ordered && b.start !== 1 ? ` start="${b.start}"` : '';
            return (
              `<${tag}${st}>` +
              b.items
                .map(
                  (it) =>
                    `<li>` +
                    (!b.loose && it.length && it[0].t === 'p'
                      ? inline(it[0].text) + render(it.slice(1))
                      : render(it)) +
                    `</li>`,
                )
                .join('') +
              `</${tag}>`
            );
          }
        }
        return '';
      })
      .join('');
  }
  const textOf = (bs) =>
    bs
      .map((b) =>
        b.t === 'p'
          ? plain(b.text)
          : b.t === 'h'
            ? plain(b.raw)
            : b.t === 'code'
              ? b.text
              : b.t === 'list'
                ? b.items.map(textOf).join(' ')
                : b.t === 'quote'
                  ? textOf(b.kids)
                  : b.t === 'table'
                    ? [b.head, ...b.rows].map((r) => r.map(plain).join(' ')).join(' ')
                    : '',
      )
      .join(' ');

  /* ---------- a page = the h1 title plus one section per "##" ---------- */
  function buildPage(page, md) {
    const bs = blocks(md.replace(/\r\n?/g, '\n').split('\n')),
      slug = makeSlugger();
    let title = page.title;
    const secs = [];
    let cur = null;
    for (const b of bs) {
      if (b.t === 'h') {
        b.id = slug(b.raw);
        if (b.lv === 1 && !secs.length && !cur) {
          title = plain(b.raw);
          continue;
        }
      }
      if (b.t === 'h' && b.lv === 2) {
        cur = { id: b.id, title: plain(b.raw), head: b, body: [] };
        secs.push(cur);
        continue;
      }
      if (!cur) {
        cur = { id: 'overview', title: 'Overview', head: null, body: [] };
        secs.push(cur);
      }
      cur.body.push(b);
    }
    for (const s of secs) {
      s.subs = s.body
        .filter((b) => b.t === 'h' && b.lv === 3)
        .map((b) => ({ id: b.id, title: plain(b.raw) }));
      s.anchors = new Set(s.body.filter((b) => b.t === 'h').map((b) => b.id));
      // search entries: the section intro, then each ### part
      s.entries = [];
      let e = { id: s.id, title: s.title, bs: [] };
      for (const b of s.body) {
        if (b.t === 'h' && b.lv === 3) {
          s.entries.push(e);
          e = { id: b.id, title: s.title + ' › ' + plain(b.raw), bs: [] };
          continue;
        }
        e.bs.push(b);
      }
      s.entries.push(e);
      for (const x of s.entries) {
        x.text = textOf(x.bs);
        delete x.bs;
      }
    }
    return { page, title, secs };
  }

  /* ---------- the shell ---------- */
  const pageFor = (path) => PAGES.find((p) => p.path === path.replace(/\/+$/, ''));
  let page = pageFor(location.pathname) || PAGES[0],
    doc = null,
    curSec = null;
  const app = $('#app');
  app.innerHTML =
    `<header class="top">` +
    `<button type="button" class="menu" aria-label="Sections" aria-expanded="false">` +
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ` +
    `stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>` +
    `</button>` +
    `<a class="brand" href="/docs">` +
    `<img src="/icons/icon-32.png" alt="" width="22" height="22">` +
    `<span>AAU Typst Editor</span><span class="tag">Docs</span></a>` +
    `<label class="search">` +
    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ` +
    `stroke-linecap="round"><circle cx="11" cy="11" r="7"/>` +
    `<path d="m20 20-3.5-3.5"/></svg>` +
    `<input type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" ` +
    `spellcheck="false"><kbd>/</kbd></label>` +
    `<a class="back" href="/">Open the editor</a></header>` +
    `<div class="wrap"><nav class="side" aria-label="Documentation"></nav>` +
    `<main class="main" tabindex="-1"><p class="load">Loading…</p></main>` +
    `<aside class="toc" aria-label="On this page"></aside></div>` +
    `<div class="scrim" hidden></div>`;
  const side = $('.side'),
    main = $('.main'),
    toc = $('.toc'),
    q = $('.search input'),
    menuBtn = $('.menu'),
    scrim = $('.scrim');

  function drawSide() {
    side.innerHTML = PAGES.map((p) => {
      const on = p === page;
      return (
        `<div class="grp${on ? ' on' : ''}"><a class="gt" href="${p.path}">${esc(p.title)}</a>` +
        (on && doc
          ? `<ul>` +
            doc.secs
              .map(
                (s) =>
                  `<li><a href="#${esc(s.id)}" data-s="${esc(s.id)}"` +
                  (s === curSec ? ' aria-current="page"' : '') +
                  `>${esc(s.title)}</a></li>`,
              )
              .join('') +
            `</ul>`
          : '') +
        `</div>`
      );
    }).join('');
  }
  function drawToc() {
    toc.innerHTML =
      curSec && curSec.subs.length > 1
        ? `<p>On this page</p><ul>` +
          curSec.subs
            .map(
              (s) => `<li><a href="#${esc(s.id)}" data-h="${esc(s.id)}">${esc(s.title)}</a></li>`,
            )
            .join('') +
          `</ul>`
        : '';
    spy();
  }
  function show(sec, anchor) {
    curSec = sec;
    const i = doc.secs.indexOf(sec),
      prev = doc.secs[i - 1],
      next = doc.secs[i + 1],
      other = PAGES[PAGES.indexOf(page) + 1];
    const nav = (cls, lbl, href, t) =>
      `<a class="${cls}" href="${href}"><small>${lbl}</small><span>${esc(t)}</span></a>`;
    main.innerHTML =
      `<article class="doc"><p class="crumb">${esc(page.title)}</p>` +
      (sec.head
        ? render([sec.head])
            .replace('<h2', '<h1')
            .replace(/<\/h2>$/, '</h1>')
        : `<h1 id="overview">${esc(doc.title)}</h1>`) +
      render(sec.body) +
      `</article>` +
      `<nav class="pn">` +
      (prev ? nav('prev', 'Previous', '#' + prev.id, prev.title) : '<span></span>') +
      (next
        ? nav('next', 'Next', '#' + next.id, next.title)
        : other
          ? nav('next', 'Next', other.path, other.title)
          : '') +
      `</nav>`;
    document.title = sec.title + ' · ' + page.title + ' · AAU Typst Editor';
    drawSide();
    drawToc();
    const a = anchor && anchor !== sec.id && document.getElementById(anchor);
    if (a) a.scrollIntoView();
    else window.scrollTo(0, 0);
    const cur = side.querySelector('[aria-current]');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function route(h = decodeURIComponent(location.hash.slice(1))) {
    if (!doc) return;
    const sec =
      doc.secs.find((s) => s.id === h) || doc.secs.find((s) => s.anchors.has(h)) || doc.secs[0];
    if (q.value) {
      q.value = '';
    }
    closeMenu();
    show(sec, h);
  }
  // switching between "Using the editor" and "Hosting your own" happens in place, without reloading
  async function go(p, h, fromHistory) {
    if (!fromHistory)
      try {
        history.pushState(null, '', p.path + (h ? '#' + h : ''));
      } catch {}
    if (p !== page) {
      page = p;
      doc = null;
      curSec = null;
      toc.innerHTML = '';
      main.innerHTML = '<p class="load">Loading…</p>';
      drawSide();
      try {
        doc = await load(p);
      } catch {
        main.innerHTML =
          '<p class="load">The documentation could not be loaded. Reload the page to try again.</p>';
        return;
      }
    }
    route(h);
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/docs"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    const [path, h = ''] = a.getAttribute('href').split('#'),
      p = pageFor(path);
    if (!p) return;
    e.preventDefault();
    go(p, decodeURIComponent(h));
  });
  addEventListener('popstate', () => {
    const p = pageFor(location.pathname);
    if (p && p !== page) go(p, decodeURIComponent(location.hash.slice(1)), true);
  });

  /* ---------- search across both pages ---------- */
  const docs = {};
  async function load(p) {
    if (docs[p.id]) return docs[p.id];
    const r = await fetch(p.src, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (docs[p.id] = buildPage(p, await r.text()));
  }
  function hl(t, terms) {
    let s = esc(t);
    for (const w of terms)
      s = s.replace(
        new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'),
        '<mark>$1</mark>',
      );
    return s;
  }
  async function search() {
    const v = q.value.trim().toLowerCase(),
      terms = v.split(/\s+/).filter((w) => w.length > 1);
    if (!terms.length) {
      if (curSec) show(curSec);
      return;
    }
    const all = await Promise.all(PAGES.map((p) => load(p).catch(() => null)));
    if (q.value.trim().toLowerCase() !== v) return;
    const hits = [];
    for (const d of all) {
      if (!d) continue;
      for (const s of d.secs)
        for (const e of s.entries) {
          const tl = e.title.toLowerCase(),
            xl = e.text.toLowerCase();
          if (!terms.every((w) => tl.includes(w) || xl.includes(w))) continue;
          let score = 0;
          for (const w of terms) {
            if (tl.includes(w)) score += 10;
            let k = -1,
              n = 0;
            while ((k = xl.indexOf(w, k + 1)) >= 0 && n < 20) n++;
            score += n;
          }
          const k = xl.indexOf(terms[0]),
            a = Math.max(0, k - 60);
          hits.push({
            d,
            e,
            score,
            snip:
              (a ? '…' : '') +
              e.text.slice(a, a + 200).trim() +
              (a + 200 < e.text.length ? '…' : ''),
          });
        }
    }
    hits.sort((a, b) => b.score - a.score);
    curSec = null;
    toc.innerHTML = '';
    drawSide();
    main.innerHTML =
      `<div class="results"><h1>Search</h1><p class="count">` +
      (hits.length ? hits.length + ' result' + (hits.length === 1 ? '' : 's') : 'Nothing found') +
      ` for “${esc(q.value.trim())}”</p>` +
      hits
        .slice(0, 40)
        .map(
          (h) =>
            `<a class="hit" href="${h.d.page === page ? '' : h.d.page.path}#${esc(h.e.id)}">` +
            `<small>${esc(h.d.page.title)}</small><b>${hl(h.e.title, terms)}</b>` +
            `<span>${hl(h.snip, terms)}</span></a>`,
        )
        .join('') +
      `</div>`;
  }
  let st = 0;
  q.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(search, 120);
  });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      q.value = '';
      q.blur();
      if (curSec) show(curSec);
      else route();
    }
    if (e.key === 'Enter') {
      const a = main.querySelector('.hit');
      if (a) a.click();
    }
  });
  main.addEventListener('click', (e) => {
    const a = e.target.closest('a.hit');
    if (a && a.getAttribute('href') === location.hash) {
      e.preventDefault();
      route();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)
    ) {
      e.preventDefault();
      q.focus();
      q.select();
    }
  });

  /* ---------- copy buttons, small-screen menu, "on this page" highlight ---------- */
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('.copy');
    if (!b) return;
    try {
      await navigator.clipboard.writeText(b.previousElementSibling.textContent);
      b.textContent = 'Copied';
      setTimeout(() => (b.textContent = 'Copy'), 1400);
    } catch {
      b.textContent = 'Select and copy';
    }
  });
  function closeMenu() {
    document.body.classList.remove('nav-open');
    scrim.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  menuBtn.onclick = () => {
    const o = !document.body.classList.contains('nav-open');
    document.body.classList.toggle('nav-open', o);
    scrim.hidden = !o;
    menuBtn.setAttribute('aria-expanded', String(o));
  };
  scrim.onclick = closeMenu;
  side.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeMenu();
  });
  function spy() {
    const links = [...toc.querySelectorAll('a[data-h]')];
    if (!links.length) return;
    let cur = links[0];
    for (const a of links) {
      const h = document.getElementById(a.dataset.h);
      if (h && h.getBoundingClientRect().top < 120) cur = a;
    }
    for (const a of links) a.classList.toggle('on', a === cur);
  }
  let raf = 0;
  addEventListener(
    'scroll',
    () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          spy();
        });
    },
    { passive: true },
  );
  addEventListener('hashchange', () => route());

  load(page)
    .then((d) => {
      doc = d;
      route();
    })
    .catch(() => {
      main.innerHTML =
        '<p class="load">The documentation could not be loaded. Reload the page to try again.</p>';
    });
})();
