/*
 * Tasks (WTK): a Kanban board.
 */

const WTK = (function () {
  let host = null,
    drag = null,
    adding = null,
    dirty = false,
    suppress = 0;
  const people = (it) => {
    const w = it.who || [];
    return w.length
      ? `<span class="ws-avs">${w
          .slice(0, 3)
          .map((x) => wsAvatar(x, 20))
          .join('')}${w.length > 3 ? `<span class="more">+${w.length - 3}</span>` : ''}</span>`
      : '';
  };
  function cardHtml(it) {
    const tags = WSD.cfg().tags,
      due = wsDue(it),
      cl = it.cl || [],
      dn = cl.filter((x) => x.d).length,
      pri = it.pri | 0,
      ndeps = (it.deps || []).length,
      natt = (it.att || []).length;
    const chips = (it.tags || [])
      .map((t) => tags.find((y) => y.id === t))
      .filter(Boolean)
      .map((t) => `<span class="ws-chip ws-tone" style="${wsTone(t.h)}">${esc(t.n)}</span>`)
      .join('');
    const meta = [
      due
        ? `<span class="kb-m kb-due ${due.cls}" title="Due ${esc(it.due)}">${wsIc('clock', 13)}${esc(due.label)}</span>`
        : '',
      pri
        ? `<span class="kb-m kb-pri p${pri}" title="${esc(WS_PRI[pri][1])} priority">` +
          `${wsIc('flag', 13)}${pri >= 3 ? esc(WS_PRI[pri][1]) : ''}</span>`
        : '',
      cl.length
        ? `<span class="kb-m${dn === cl.length ? ' ok' : ''}" title="Checklist">` +
          `${wsIc('check', 13)}${dn}/${cl.length}</span>`
        : '',
      natt ? `<span class="kb-m" title="Attachments">${wsIc('clip', 13)}${natt}</span>` : '',
      ndeps
        ? `<span class="kb-m" title="Depends on ${ndeps}">${wsIc('dep', 13)}${ndeps}</span>`
        : '',
    ]
      .filter(Boolean)
      .join('');
    return (
      `<article class="kb-card${it.done ? ' done' : ''}" tabindex="0" data-id="${esc(it.id)}` +
      `" role="button" aria-label="${esc(it.title || 'Untitled')}">` +
      (chips ? `<div class="kb-tags">${chips}</div>` : '') +
      `<div class="kb-trow"><button type="button" class="kb-chk${it.done ? ' on' : ''}" data-a="check" aria-label="` +
      (it.done ? 'Mark as not done' : 'Mark as done') +
      `" title="${it.done ? 'Completed' : 'Mark complete'}">` +
      `${wsIc('check', 12)}</button><div class="kb-title">` +
      `${esc(it.title || '(untitled)')}</div></div>` +
      (meta || (it.who || []).length
        ? `<div class="kb-meta"><span class="kb-ml">${meta}</span>${people(it)}</div>`
        : '') +
      ((it.prog | 0) > 0 && (it.prog | 0) < 100 && !it.done
        ? `<div class="kb-prog"><span style="width:${it.prog | 0}%"></span></div>`
        : '') +
      `</article>`
    );
  }
  function board() {
    const cols = WSD.cfg().cols,
      all = WSD.tasks(),
      can = WS.canEdit(),
      wip = WSD.cfg().wip || {};
    return (
      cols
        .map((col) => {
          const ts = all.filter((t) => WSD.colOf(t).id === col.id),
            shown = ts.filter(WS.pass);
          return (
            `<section class="kb-col ws-tone" style="${wsTone(col.h)}" data-col="${esc(col.id)}" aria-label="${esc(col.n)}">` +
            `<div class="kb-ch"><i class="ws-dot"></i><span class="kb-cn" title="${esc(col.n)}">` +
            `${esc(col.n)}` +
            (col.dn ? `<em title="Tasks here count as done">done</em>` : '') +
            `</span><span class="kb-cc">${shown.length}` +
            (shown.length !== ts.length ? '/' + ts.length : '') +
            `</span>` +
            (can
              ? `<button type="button" class="ws-ib" data-a="colmenu" aria-label="Column options">` +
                `${wsIc('more', 16)}</button>`
              : '') +
            `</div>` +
            `<div class="kb-list" data-list="${esc(col.id)}">${shown.map(cardHtml).join('')}</div>` +
            (can
              ? adding === col.id
                ? `<div class="kb-comp">` +
                  `<textarea rows="2" placeholder="What needs to be done?" aria-label="New task title" data-comp="${esc(col.id)}">` +
                  `</textarea><div class="row">` +
                  `<button type="button" class="wsbtn pri" data-a="compadd">Add task</button>` +
                  `<button type="button" class="wsbtn gh" data-a="compx">Cancel</button>` +
                  `</div></div>`
                : `<button type="button" class="kb-add" data-a="add" data-col="${esc(col.id)}">` +
                  `${wsIc('plus', 15)}Add task</button>`
              : '') +
            `</section>`
          );
        })
        .join('') +
      (can
        ? `<button type="button" class="kb-newcol" data-a="newcol">${wsIc('plus', 16)}Add column</button>`
        : '')
    );
  }
  function drawBoard() {
    if (!host) return;
    const b = host.querySelector('.kb-board');
    if (!b) return;
    const keepT = b.querySelector('textarea[data-comp]'),
      keepV = keepT ? keepT.value : '';
    const sl = b.scrollLeft,
      lists = [...b.querySelectorAll('.kb-list')].map((l) => [l.dataset.list, l.scrollTop]);
    const empty = !WSD.tasks().length;
    b.innerHTML = board();
    b.scrollLeft = sl;
    lists.forEach(([c, t]) => {
      const l = b.querySelector('.kb-list[data-list="' + CSS.escape(c) + '"]');
      if (l) l.scrollTop = t;
    });
    host.querySelector('.kb-hint').hidden = !empty || !!adding;
    fillAvatars(b);
    if (adding) {
      const t = b.querySelector('textarea[data-comp]');
      if (t) {
        t.value = keepV;
        t.focus();
      }
    }
    const fb = host.querySelector('[data-a="filter"]');
    if (fb) {
      fb.classList.toggle('on', WS.filterActive());
      const d = fb.querySelector('.ws-filtdot');
      if (d) d.hidden = !WS.filterActive();
    }
  }
  function render(h) {
    host = h;
    const can = WS.canEdit();
    h.innerHTML =
      `<div class="ws-bar">` +
      `<button type="button" class="wsbtn gh sq ws-sidebtn" data-a="side" aria-label="Show sidebar">` +
      `${wsIc('menu')}</button><h2>Tasks</h2><span class="ws-search">` +
      `${wsIc('search', 15)}` +
      `<input type="search" data-a="q" placeholder="Search tasks" value="${esc(WS.filter.q)}` +
      `" aria-label="Search tasks"></span>` +
      `<button type="button" class="wsbtn" data-a="filter">` +
      `${wsIc('filter', 15)}Filter<i class="ws-filtdot" hidden></i></button>` +
      `<span class="sp"></span>` +
      (can
        ? `<button type="button" class="wsbtn pri" data-a="new">${wsIc('plus', 15)}` +
          `New task</button>`
        : '') +
      `</div>` +
      `<div class="kb-hint" hidden><b>Plan the work</b>` +
      `<p>Add tasks, give them a due date and they appear in the Timeline and the ` +
      `Calendar. Drag cards between columns as you go. Press <kbd>N</kbd> to add ` +
      `one quickly.</p></div><div class="kb-board" tabindex="-1"></div>`;
    drawBoard();
  }
  /* --- dragging cards between columns --- */
  function ptDown(e) {
    const card = e.target.closest('.kb-card');
    if (!card || e.button > 0 || !WS.canEdit() || adding) return;
    if (e.target.closest('button,a,input,textarea')) return;
    const st = {
      id: card.dataset.id,
      x: e.clientX,
      y: e.clientY,
      el: card,
      go: false,
      touch: e.pointerType !== 'mouse',
      pid: e.pointerId,
    };
    if (st.touch)
      st.timer = setTimeout(() => {
        if (drag === st) begin(st);
      }, 330);
    drag = st;
  }
  function begin(st) {
    if (st.go) return;
    st.go = true;
    const r = st.el.getBoundingClientRect();
    st.dx = st.x - r.left;
    st.dy = st.y - r.top;
    const g = st.el.cloneNode(true);
    g.classList.add('kb-ghost');
    g.style.width = r.width + 'px';
    g.style.left = r.left + 'px';
    g.style.top = r.top + 'px';
    document.body.appendChild(g);
    st.ghost = g;
    st.el.classList.add('kb-ph');
    document.body.classList.add('kb-dragging');
    if (navigator.vibrate)
      try {
        navigator.vibrate(8);
      } catch {}
  }
  function ptMove(e) {
    if (!drag) return;
    if (!drag.go) {
      const d = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
      if (drag.touch) {
        if (d > 9) {
          clearTimeout(drag.timer);
          drag = null;
        }
        return;
      }
      if (d > 5) begin(drag);
      else return;
    }
    e.preventDefault();
    drag.px = e.clientX;
    drag.py = e.clientY;
    drag.ghost.style.left = e.clientX - drag.dx + 'px';
    drag.ghost.style.top = e.clientY - drag.dy + 'px';
    place();
    autoscroll();
  }
  function place() {
    const b = host.querySelector('.kb-board'),
      cols = [...b.querySelectorAll('.kb-col')];
    if (!cols.length) return;
    let col = cols.find((c) => {
      const r = c.getBoundingClientRect();
      return drag.px >= r.left && drag.px <= r.right;
    });
    if (!col) {
      let best = 1e9;
      for (const c of cols) {
        const r = c.getBoundingClientRect(),
          dd = Math.min(Math.abs(drag.px - r.left), Math.abs(drag.px - r.right));
        if (dd < best) {
          best = dd;
          col = c;
        }
      }
    }
    const list = col.querySelector('.kb-list'),
      cards = [...list.querySelectorAll('.kb-card:not(.kb-ph)')];
    let before = null;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (drag.py < r.top + r.height / 2) {
        before = c;
        break;
      }
    }
    if (
      drag.el.parentElement !== list ||
      (before ? drag.el.nextElementSibling !== before : drag.el.nextElementSibling !== null)
    )
      list.insertBefore(drag.el, before);
    b.querySelectorAll('.kb-col.over').forEach((x) => x !== col && x.classList.remove('over'));
    col.classList.add('over');
  }
  function autoscroll() {
    cancelAnimationFrame(drag.raf);
    const step = () => {
      if (!drag || !drag.go) return;
      const b = host.querySelector('.kb-board'),
        r = b.getBoundingClientRect();
      let moved = false;
      if (drag.px < r.left + 70) {
        b.scrollLeft -= 14;
        moved = true;
      } else if (drag.px > r.right - 70) {
        b.scrollLeft += 14;
        moved = true;
      }
      const l = drag.el.parentElement,
        lr = l.getBoundingClientRect();
      if (drag.py < lr.top + 50) {
        l.scrollTop -= 12;
        moved = true;
      } else if (drag.py > lr.bottom - 50) {
        l.scrollTop += 12;
        moved = true;
      }
      if (moved) {
        place();
        drag.raf = requestAnimationFrame(step);
      }
    };
    drag.raf = requestAnimationFrame(step);
  }
  function ptUp(e) {
    if (!drag) return;
    const st = drag;
    drag = null;
    clearTimeout(st.timer);
    cancelAnimationFrame(st.raf);
    if (!st.go) return;
    suppress = Date.now() + 250;
    document.body.classList.remove('kb-dragging');
    if (st.ghost) st.ghost.remove();
    const list = st.el.parentElement,
      col = list && list.dataset.list;
    if (col) {
      const it = WSD.item(st.id),
        L = WSD.colTasks(col).filter((t) => t.id !== st.id && WS.pass(t));
      const nx = st.el.nextElementSibling,
        pv = st.el.previousElementSibling;
      let idx;
      if (nx && nx.dataset.id) {
        idx = L.findIndex((t) => t.id === nx.dataset.id);
        if (idx < 0) idx = L.length;
      } else if (pv && pv.dataset.id) {
        idx = L.findIndex((t) => t.id === pv.dataset.id) + 1;
        if (idx < 1) idx = L.length;
      } else idx = L.length;
      const oldIdx = WSD.colTasks(col)
        .filter(WS.pass)
        .findIndex((t) => t.id === st.id);
      if (it && (WSD.colOf(it).id !== col || idx !== oldIdx)) {
        /* a filtered board hides some cards: translate the visible position into a position in the
           full column */
        const full = WSD.colTasks(col).filter((t) => t.id !== st.id),
          vis = full.filter(WS.pass),
          anchor = vis[idx];
        WSD.moveTask(st.id, col, anchor ? full.indexOf(anchor) : full.length);
      }
    }
    st.el.classList.remove('kb-ph');
    host.querySelectorAll('.kb-col.over').forEach((x) => x.classList.remove('over'));
    drawBoard();
  }
  function ptCancel() {
    if (!drag) return;
    const st = drag;
    drag = null;
    clearTimeout(st.timer);
    cancelAnimationFrame(st.raf);
    document.body.classList.remove('kb-dragging');
    if (st.ghost) st.ghost.remove();
    if (st.el) st.el.classList.remove('kb-ph');
    drawBoard();
  }
  document.addEventListener('pointermove', ptMove, { passive: false });
  document.addEventListener('pointerup', ptUp);
  document.addEventListener('pointercancel', ptCancel);
  document.addEventListener(
    'touchmove',
    (e) => {
      if (drag && drag.go) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && drag && drag.go) {
        ptCancel();
      }
    },
    true,
  );
  /* --- column menu --- */
  async function colMenu(btn, colId) {
    const cfg = WSD.cfg(),
      cols = cfg.cols,
      i = cols.findIndex((c) => c.id === colId),
      col = cols[i];
    if (!col) return;
    const v = await wsMenu(
      btn,
      [
        { v: 'rename', t: 'Rename', ic: 'text' },
        { v: 'color', t: 'Colour', ic: 'grid' },
        {
          v: 'done',
          t: col.dn ? 'Not a "done" column' : 'Tasks here count as done',
          ic: 'check',
          on: !!col.dn,
        },
        { sep: 1 },
        ...(i > 0 ? [{ v: 'left', t: 'Move left', ic: 'left' }] : []),
        ...(i < cols.length - 1 ? [{ v: 'right', t: 'Move right', ic: 'right' }] : []),
        { sep: 1 },
        { v: 'delete', t: 'Delete column', ic: 'trash', danger: true, disabled: cols.length < 2 },
      ],
      { w: 220, right: true },
    );
    const save = (cs) => WSD.setCfg({ cols: cs });
    if (v === 'rename') {
      const n = await askText('Rename column', { value: col.n, ok: 'Save' });
      if (n) save(cols.map((c) => (c.id === colId ? { ...c, n: n.trim().slice(0, 40) } : c)));
    } else if (v === 'color') {
      const h = await wsMenu(
        btn,
        WS_HUES.map((x) => ({
          v: String(x),
          t:
            x < 0
              ? 'Grey'
              : ['Red', 'Orange', 'Amber', 'Green', 'Teal', 'Blue', 'Indigo', 'Purple', 'Pink'][
                  WS_HUES.indexOf(x)
                ],
          dot: x,
          on: col.h === x,
        })),
        { w: 170, right: true },
      );
      if (h !== undefined) save(cols.map((c) => (c.id === colId ? { ...c, h: +h } : c)));
    } else if (v === 'done')
      save(cols.map((c) => (c.id === colId ? { ...c, dn: c.dn ? undefined : true } : c)));
    else if (v === 'left' || v === 'right') {
      const j = v === 'left' ? i - 1 : i + 1,
        n = [...cols];
      [n[i], n[j]] = [n[j], n[i]];
      save(n);
    } else if (v === 'delete') {
      const ts = WSD.tasks().filter((t) => t.col === colId),
        dest = cols[i > 0 ? i - 1 : 1];
      if (
        !(await askConfirm(
          'Delete "' + col.n + '"?',
          ts.length
            ? ts.length + ' task' + (ts.length === 1 ? '' : 's') + ' will move to "' + dest.n + '".'
            : 'The column is empty.',
          { ok: 'Delete column', danger: true },
        ))
      )
        return;
      WSD.batch(() => {
        ts.forEach((t) => WSD.moveTask(t.id, dest.id, 1e9));
        save(cols.filter((c) => c.id !== colId));
      });
    }
  }
  async function newCol() {
    const n = await askText('New column', { placeholder: 'Review, Blocked, Ideas…', ok: 'Add' });
    if (!n) return;
    const cols = WSD.cfg().cols,
      used = new Set(cols.map((c) => c.h)),
      h = WS_HUES.find((x) => x >= 0 && !used.has(x));
    WSD.setCfg({
      cols: [...cols, { id: wsId(), n: n.trim().slice(0, 40), h: h == null ? 212 : h }],
    });
  }
  async function cardMenu(x, y, id) {
    const it = WSD.item(id);
    if (!it) return;
    const cols = WSD.cfg().cols,
      t = WD.today();
    const v = await wsMenu(
      { left: x, right: x, top: y, bottom: y, width: 0 },
      [
        { v: 'open', t: 'Open', ic: 'task' },
        { v: 'done', t: it.done ? 'Mark as not done' : 'Mark complete', ic: 'check' },
        { sep: 1 },
        { hdr: 1, t: 'Move to' },
        ...cols.filter((c) => c.id !== it.col).map((c) => ({ v: 'c:' + c.id, t: c.n, dot: c.h })),
        { sep: 1 },
        {
          v: 'me',
          t: (it.who || []).includes(me.email) ? 'Unassign me' : 'Assign to me',
          ic: 'user',
        },
        { v: 'today', t: 'Due today', ic: 'clock' },
        { v: 'tomorrow', t: 'Due tomorrow', ic: 'clock' },
        { v: 'week', t: 'Due next week', ic: 'clock' },
        { sep: 1 },
        { v: 'dup', t: 'Duplicate', ic: 'copy' },
        { v: 'del', t: 'Delete', ic: 'trash', danger: true },
      ],
      { w: 210 },
    );
    if (!v) return;
    if (v === 'open') wsItemDialog(id);
    else if (v === 'done') {
      const dc = cols.find((c) => c.dn);
      if (it.done) WSD.moveTask(id, (cols.find((c) => !c.dn) || cols[0]).id, 1e9);
      else if (dc) WSD.moveTask(id, dc.id, 1e9);
      else WSD.setItem(id, { done: Date.now(), prog: 100 });
    } else if (v.startsWith('c:')) WSD.moveTask(id, v.slice(2), 1e9);
    else if (v === 'me')
      WSD.setItem(id, {
        who: (it.who || []).includes(me.email)
          ? it.who.filter((w) => w !== me.email)
          : [...(it.who || []), me.email],
      });
    else if (v === 'today') WSD.setItem(id, { due: t });
    else if (v === 'tomorrow') WSD.setItem(id, { due: WD.add(t, 1) });
    else if (v === 'week') WSD.setItem(id, { due: WD.add(t, 7 - WD.dow(t)) });
    else if (v === 'dup') {
      const cp = { ...it };
      delete cp.id;
      delete cp.done;
      delete cp.ord;
      cp.title = (it.title || '') + ' (copy)';
      WSD.addItem(cp);
    } else if (v === 'del') {
      if (
        await askConfirm('Delete this task?', 'You can undo it with ' + wsKbd('Ctrl') + '+Z.', {
          ok: 'Delete',
          danger: true,
        })
      )
        WSD.delItem(id);
    }
  }
  /* --- the filter panel (shared by Tasks, Timeline and Calendar) --- */
  function filterPanel(btn) {
    const node = document.createElement('div');
    node.className = 'ws-form';
    const draw = () => {
      const f = WS.filter,
        tags = WSD.cfg().tags,
        ppl = wsPeopleList();
      node.innerHTML =
        (tags.length
          ? `<div><label>Tags</label><div class="row">` +
            tags
              .map(
                (t) =>
                  `<button type="button" class="ws-pill ws-tone${f.tags.includes(t.id) ? ' on' : ''}" style="${wsTone(t.h)}` +
                  `" data-t="${esc(t.id)}">${esc(t.n)}</button>`,
              )
              .join('') +
            `</div></div>`
          : '') +
        (ppl.length > 1
          ? `<div><label>Assigned to</label><div class="row">` +
            ppl
              .map(
                (p) =>
                  `<button type="button" class="ws-pill${f.who.includes(p.email) ? ' on' : ''}" data-w="${esc(p.email)}">` +
                  `${esc(p.name.split(' ')[0])}` +
                  (p.email === (me && me.email) ? ' (you)' : '') +
                  `</button>`,
              )
              .join('') +
            `</div></div>`
          : '') +
        `<div><label>Priority</label><div class="row">${WS_PRI.slice(1)
          .map(
            ([n, l]) =>
              `<button type="button" class="ws-pill${f.pri.includes(+n) ? ' on' : ''}" data-p="${n}">${l}</button>`,
          )
          .join('')}</div></div>` +
        `<label class="ws-ck2" style="display:flex;gap:8px;align-items:center;color:var(--text);font-size:13px;font-weight:500">` +
        `<input type="checkbox" data-h ${f.hideDone ? 'checked' : ''}` +
        `> Hide completed</label>` +
        `<div class="row" style="justify-content:space-between">` +
        `<button type="button" class="wsbtn gh" data-clear ` +
        `${WS.filterActive() ? '' : 'disabled'}>Clear filters</button>` +
        `<button type="button" class="wsbtn pri" data-ok>Done</button></div>`;
    };
    node.addEventListener('click', (e) => {
      const f = WS.filter,
        t = e.target.closest('[data-t]'),
        w = e.target.closest('[data-w]'),
        p = e.target.closest('[data-p]');
      const tog = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
      if (t) WS.setFilter({ tags: tog(f.tags, t.dataset.t) });
      else if (w) WS.setFilter({ who: tog(f.who, w.dataset.w) });
      else if (p) WS.setFilter({ pri: tog(f.pri, +p.dataset.p) });
      else if (e.target.closest('[data-clear]'))
        WS.setFilter({ q: '', tags: [], who: [], pri: [], hideDone: false });
      else if (e.target.closest('[data-ok]')) {
        wsFloatClose();
        return;
      } else return;
      const q = document.querySelector('.wsv:not([hidden]) input[data-a="q"]');
      if (q) q.value = WS.filter.q;
      draw();
    });
    node.addEventListener('change', (e) => {
      if (e.target.matches('[data-h]')) {
        WS.setFilter({ hideDone: e.target.checked });
        draw();
      }
    });
    draw();
    wsFloat(btn, node, { minW: 280, maxW: 340 });
  }
  window.wsFilterPanel = filterPanel;
  /* --- events --- */
  document.addEventListener('pointerdown', (e) => {
    if (host && host.contains(e.target) && WS.tab === 'tasks') ptDown(e);
  });
  document.addEventListener('click', async (e) => {
    if (!host || WS.tab !== 'tasks' || !host.contains(e.target)) return;
    const b = e.target.closest('[data-a]'),
      card = e.target.closest('.kb-card');
    if (b && b.dataset.a === 'side') {
      $('wsroot').classList.toggle('side-open');
      return;
    }
    if (b && b.dataset.a === 'filter') {
      filterPanel(b);
      return;
    }
    if (b && b.dataset.a === 'new') {
      wsItemDialog(null, { k: 'task' });
      return;
    }
    if (b && b.dataset.a === 'add') {
      adding = b.dataset.col;
      drawBoard();
      return;
    }
    if (b && b.dataset.a === 'compx') {
      adding = null;
      drawBoard();
      return;
    }
    if (b && b.dataset.a === 'compadd') {
      addFromComposer();
      return;
    }
    if (b && b.dataset.a === 'newcol') {
      newCol();
      return;
    }
    if (b && b.dataset.a === 'colmenu') {
      colMenu(b, b.closest('.kb-col').dataset.col);
      return;
    }
    if (b && b.dataset.a === 'check' && card) {
      const it = WSD.item(card.dataset.id),
        cols = WSD.cfg().cols,
        dc = cols.find((c) => c.dn);
      if (!it) return;
      if (it.done) WSD.moveTask(it.id, (cols.find((c) => !c.dn) || cols[0]).id, 1e9);
      else if (dc) WSD.moveTask(it.id, dc.id, 1e9);
      else WSD.setItem(it.id, { done: Date.now(), prog: 100 });
      return;
    }
    if (card && Date.now() > suppress && !e.target.closest('button')) wsItemDialog(card.dataset.id);
  });
  function addFromComposer() {
    const t = host.querySelector('textarea[data-comp]');
    if (!t) return;
    const v = t.value.trim();
    if (!v) {
      adding = null;
      drawBoard();
      return;
    }
    const lines = v
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    WSD.batch(() => {
      lines.forEach((l) => WSD.addItem({ k: 'task', title: l.slice(0, 200), col: adding }));
    });
    t.value = '';
    drawBoard();
    const n = host.querySelector('textarea[data-comp]');
    if (n) n.focus();
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (!host || WS.tab !== 'tasks') return;
      const t = e.target;
      if (t.matches && t.matches('textarea[data-comp]')) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          addFromComposer();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          adding = null;
          drawBoard();
        }
      }
      if (t.classList && t.classList.contains('kb-card') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        wsItemDialog(t.dataset.id);
      }
    },
    true,
  );
  document.addEventListener('input', (e) => {
    if (host && e.target.matches && e.target.matches('input[data-a="q"]') && WS.tab === 'tasks')
      WS.setFilter({ q: e.target.value });
  });
  document.addEventListener('contextmenu', (e) => {
    if (!host || WS.tab !== 'tasks' || !WS.canEdit()) return;
    const c = e.target.closest('.kb-card');
    if (!c || !host.contains(c)) return;
    e.preventDefault();
    cardMenu(e.clientX, e.clientY, c.dataset.id);
  });
  return {
    render,
    reset() {
      drag = null;
      adding = null;
    },
    update(ch, h) {
      if (drag && drag.go) {
        dirty = true;
        return;
      }
      if (ch.items || ch.cfg || ch.filter || ch.people || ch.undo === undefined) drawBoard();
    },
    onKey(e) {
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        wsItemDialog(null, { k: 'task' });
        return true;
      }
      if (e.key === '/') {
        const q = host && host.querySelector('input[data-a="q"]');
        if (q) {
          q.focus();
          return true;
        }
      }
      return false;
    },
  };
})();
WS.register({
  id: 'tasks',
  render: WTK.render,
  update: WTK.update,
  onKey: WTK.onKey,
  reset: WTK.reset,
});
WS.register({ id: 'docs' });
