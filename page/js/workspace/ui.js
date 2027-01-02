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
   them (sep: a line between them, hdr: a heading, k: its keys) */
const wsCanPick = (it) => !!it && !it.sep && !it.hdr && !it.disabled;
// `hl`: it is the one you are at with the arrow keys
function wsMenuItemHtml(it, i, hl) {
  if (it.sep) return '<hr>';
  if (it.hdr) return `<div class="ws-mh">${esc(it.t)}</div>`;
  return (
    `<button type="button" role="menuitem" ` +
    `class="ws-mi${it.on ? ' on' : ''}${it.danger ? ' dg' : ''}${hl ? ' hl' : ''}" ` +
    `data-i="${i}"${it.disabled ? ' disabled' : ''}>` +
    (it.dot != null ? `<i class="ws-dot ws-tone" style="${wsTone(it.dot)}"></i>` : '') +
    `${it.lead || (it.ic ? wsIc(it.ic) : '')}<span class="ws-mt">${esc(it.t)}` +
    `${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>` +
    (it.on ? wsIc('check', 15, 'ws-ck') : '') +
    `${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}</button>`
  );
}
// → the chosen item's v, or undefined. With o.multi the menu stays open and calls o.onPick for
// each one. Also in o: search (true, or the text in the empty field), w (width), right, cls
function wsMenu(anchor, items, o = {}) {
  return new Promise((res) => {
    let q = '',
      idx = -1, // the item you are at with the arrow keys
      cur = []; // the items on the page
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

    const found = (it) =>
      !it.sep && !it.hdr && [it.t, it.sub || ''].some((x) => String(x).toLowerCase().includes(q));
    const draw = () => {
      cur = typeof items === 'function' ? items() : items;
      if (q) cur = cur.filter(found);
      if (!wsCanPick(cur[idx])) idx = q ? cur.findIndex(wsCanPick) : -1;
      ul.innerHTML =
        cur.map((it, i) => wsMenuItemHtml(it, i, i === idx)).join('') ||
        '<div class="ws-mh">Nothing found</div>';
      fillAvatars(ul);
      const h = ul.querySelector('.hl');
      if (h) h.scrollIntoView({ block: 'nearest' });
    };
    const pick = (it) => {
      if (!wsCanPick(it)) return;
      if (o.multi) {
        if (o.onPick) o.onPick(it.v, it);
        draw();
        fl.place();
      } else {
        res(it.v);
        fl.close();
      }
    };
    // to the next (d = 1) or previous (d = -1) item, round and round
    const move = (d) => {
      const can = cur.map((_, i) => i).filter((i) => wsCanPick(cur[i])),
        at = can.indexOf(idx);
      if (!can.length) return;
      if (at < 0) idx = d > 0 ? can[0] : can[can.length - 1];
      else idx = can[(at + d + can.length) % can.length];
      draw();
    };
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
      if (!b || +b.dataset.i === idx) return;
      idx = +b.dataset.i;
      ul.querySelectorAll('.hl').forEach((x) => x.classList.remove('hl'));
      b.classList.add('hl');
    });
    node.addEventListener('keydown', (e) => {
      const act = {
        ArrowDown: () => move(1),
        ArrowUp: () => move(-1),
        Enter: () => pick(cur[idx]),
      }[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    });
    if (input)
      input.addEventListener('input', () => {
        q = input.value.trim().toLowerCase();
        idx = -1;
        draw();
        fl.place();
      });
    const first = input || node;
    first.tabIndex = -1;
    setTimeout(() => first.focus({ preventScroll: true }), 0);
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
