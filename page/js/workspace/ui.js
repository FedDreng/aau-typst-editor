/*
 * Small parts the workspace views share: floating panels, menus, dialogs, and
 * how dates, times and short Markdown are shown.
 */

let wsFloatCur = null;
function wsFloatClose() {
  if (wsFloatCur) {
    const f = wsFloatCur;
    wsFloatCur = null;
    f.close();
  }
}
function wsFloat(anchor, node, o = {}) {
  wsFloatClose();
  const box = document.createElement('div');
  box.className = 'ws-pop' + (o.cls ? ' ' + o.cls : '');
  box.appendChild(node);
  document.body.appendChild(box);
  // Where the anchor is. A view that redraws (a task dialog after a tag is picked) replaces the
  // anchor with a copy, and a detached element measures 0,0, so the panel would jump to the top
  // left corner: then it stays where the anchor last was.
  let last = null;
  const rect = () => {
    if (!anchor.getBoundingClientRect) return anchor;
    if (anchor.isConnected || !last) last = anchor.getBoundingClientRect();
    return last;
  };
  const place = () => {
    const r = rect();
    box.style.minWidth = Math.max(o.minW || 180, Math.min(r.width || 0, o.maxW || 360)) + 'px';
    const bw = box.offsetWidth,
      bh = box.offsetHeight;
    let left = o.right ? r.right - bw : r.left;
    left = Math.max(8, Math.min(left, innerWidth - bw - 8));
    let top = r.bottom + 6;
    if (top + bh > innerHeight - 8) {
      if (r.top - bh - 6 >= 8) top = r.top - bh - 6;
      else {
        top = Math.max(8, innerHeight - bh - 8);
      }
    }
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.maxHeight = Math.max(160, innerHeight - 16) + 'px';
  };
  place();
  let closed = false;
  const close = (v) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('pointerdown', pd, true);
    window.removeEventListener('keydown', kd, true);
    window.removeEventListener('resize', rs);
    document.removeEventListener('scroll', sc, true);
    box.remove();
    if (wsFloatCur === api2) wsFloatCur = null;
    if (o.onClose) o.onClose(v);
  };
  const pd = (e) => {
    if (box.contains(e.target) || (anchor.contains && anchor.contains(e.target))) return;
    close();
  };
  const kd = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  const rs = () => close(),
    sc = (e) => {
      if (box.contains(e.target)) return;
      // the view was redrawn under the panel and put its scroll position back
      if (anchor.nodeType === 1 && !anchor.isConnected) return;
      if (e.target && e.target.contains && anchor.nodeType === 1 && e.target.contains(anchor)) {
        place();
        return;
      }
      close();
    };
  document.addEventListener('pointerdown', pd, true);
  window.addEventListener('keydown', kd, true);
  window.addEventListener('resize', rs);
  document.addEventListener('scroll', sc, true);
  const api2 = { close, place, el: box };
  wsFloatCur = api2;
  return api2;
}
/* a list of choices; items: [{v,t,sub,dot(hue),ic,on,danger,sep,hdr,k}] or a function returning
   them */
function wsMenu(anchor, items, o = {}) {
  return new Promise((res) => {
    let q = '',
      idx = -1,
      cur = [];
    const get = () => (typeof items === 'function' ? items() : items);
    const node = document.createElement('div');
    node.className = 'ws-menu';
    let input = null;
    if (o.search) {
      input = document.createElement('input');
      input.className = 'ws-ms';
      input.placeholder = o.search === true ? 'Search…' : o.search;
      input.setAttribute('aria-label', 'Search');
      node.appendChild(input);
    }
    const ul = document.createElement('div');
    ul.className = 'ws-ml';
    ul.setAttribute('role', 'menu');
    node.appendChild(ul);
    const pick = (it) => {
      if (!it || it.disabled || it.sep || it.hdr) return;
      if (o.multi) {
        if (o.onPick) o.onPick(it.v, it);
        draw();
        fl.place();
      } else {
        res(it.v);
        fl.close();
      }
    };
    function draw() {
      let L = get();
      if (q)
        L = L.filter(
          (i) =>
            !i.sep &&
            !i.hdr &&
            (String(i.t).toLowerCase().includes(q) ||
              String(i.sub || '')
                .toLowerCase()
                .includes(q)),
        );
      cur = L;
      const sel = L.map((i, k) => k).filter((k) => !L[k].sep && !L[k].hdr && !L[k].disabled);
      if (idx < 0 || !sel.includes(idx)) idx = q ? (sel[0] ?? -1) : -1;
      ul.innerHTML = L.length
        ? L.map((it, i) =>
            it.sep
              ? '<hr>'
              : it.hdr
                ? `<div class="ws-mh">${esc(it.t)}</div>`
                : `<button type="button" role="menuitem" class="ws-mi${it.on ? ' on' : ''}${it.danger ? ' dg' : ''}` +
                  `${i === idx ? ' hl' : ''}" data-i="${i}"` +
                  `${it.disabled ? ' disabled' : ''}>` +
                  (it.dot != null
                    ? `<i class="ws-dot ws-tone" style="${wsTone(it.dot)}"></i>`
                    : '') +
                  `${it.lead || (it.ic ? wsIc(it.ic) : '')}<span class="ws-mt">${esc(it.t)}` +
                  (it.sub ? `<small>${esc(it.sub)}</small>` : '') +
                  `</span>` +
                  ((o.multi || it.on) && it.on ? wsIc('check', 15, 'ws-ck') : '') +
                  `${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}</button>`,
          ).join('')
        : '<div class="ws-mh">Nothing found</div>';
      if (typeof fillAvatars === 'function') fillAvatars(ul);
      const h = ul.querySelector('.hl');
      if (h) h.scrollIntoView({ block: 'nearest' });
    }
    const fl = wsFloat(anchor, node, {
      minW: o.w || 190,
      right: o.right,
      onClose: () => res(undefined),
      cls: o.cls,
    });
    draw();
    fl.place();
    ul.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) pick(cur[+b.dataset.i]);
    });
    ul.addEventListener('pointermove', (e) => {
      const b = e.target.closest('[data-i]');
      if (b && +b.dataset.i !== idx) {
        idx = +b.dataset.i;
        ul.querySelectorAll('.hl').forEach((x) => x.classList.remove('hl'));
        b.classList.add('hl');
      }
    });
    const move = (d) => {
      const sel = cur
        .map((i, k) => k)
        .filter((k) => !cur[k].sep && !cur[k].hdr && !cur[k].disabled);
      if (!sel.length) return;
      let p = sel.indexOf(idx);
      p = p < 0 ? (d > 0 ? 0 : sel.length - 1) : (p + d + sel.length) % sel.length;
      idx = sel[p];
      draw();
    };
    node.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        move(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (idx >= 0) pick(cur[idx]);
      }
    });
    if (input)
      input.addEventListener('input', () => {
        q = input.value.trim().toLowerCase();
        idx = -1;
        draw();
        fl.place();
      });
    (input || node).tabIndex = -1;
    setTimeout(() => {
      (input || node).focus({ preventScroll: true });
    }, 0);
  });
}
function wsDlg(build, cls) {
  return modal((c, done) => {
    c.classList.add('ws-dlg');
    if (cls) cls.split(' ').forEach((x) => c.classList.add(x));
    build(c, done);
  });
}
const wsFmtD = (s, o) => {
  try {
    return new Intl.DateTimeFormat(
      undefined,
      o || { weekday: 'short', day: 'numeric', month: 'short' },
    ).format(new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)));
  } catch {
    return s;
  }
};
const wsFmtT = (m) => WD.p2(Math.floor(m / 60)) + ':' + WD.p2(m % 60);
function wsRel(s) {
  const t = WD.today(),
    d = WD.diff(t, WD.day(s));
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d > 1 && d < 7) return wsFmtD(s, { weekday: 'long' });
  return wsFmtD(s, {
    day: 'numeric',
    month: 'short',
    ...(WD.day(s).slice(0, 4) !== t.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}
/* a little Markdown for notes and descriptions: **bold**, *italic*, `code`, - lists, 1. lists,
   # headings, links */
function wsMd(src) {
  const inl = (s) =>
    esc(s)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
      .replace(
        /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>',
      );
  const out = [],
    lists = []; // the lists we are in, outermost first: { tag, ind: how far it is indented }
  const end = () => out.push(`</li></${lists.pop().tag}>`);
  for (const ln of String(src || '').split('\n')) {
    let m;
    if ((m = /^(\s*)([-*]|(\d{1,3})[.)])\s+(.*)$/.exec(ln))) {
      const ind = m[1].replace(/\t/g, '  ').length,
        tag = m[3] ? 'ol' : 'ul';
      const top = () => lists[lists.length - 1] || { ind: -1 };
      while (top().ind > ind) end();
      if (top().ind === ind && top().tag !== tag) end();
      if (top().ind === ind) out.push('</li>');
      else {
        lists.push({ tag, ind });
        out.push(m[3] && +m[3] !== 1 ? `<ol start="${+m[3]}">` : `<${tag}>`);
      }
      out.push('<li>' + inl(m[4]));
      continue;
    }
    while (lists.length) end();
    if ((m = /^(#{1,3})\s+(.*)$/.exec(ln))) out.push('<h4>' + inl(m[2]) + '</h4>');
    else if (!ln.trim()) out.push('<br>');
    else out.push('<p>' + inl(ln) + '</p>');
  }
  while (lists.length) end();
  return out.join('');
}
