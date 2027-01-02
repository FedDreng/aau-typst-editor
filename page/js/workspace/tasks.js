/*
 * Tasks (WTK): a Kanban board.
 */

const WTK = (function () {
  let host = null,
    drag = null,
    adding = null,
    // the name being changed on a card: {id, v (the text so far), a, b (the selection)}
    ren = null,
    // While the mouse is down the board is not redrawn, because a click on a card that has just
    // been replaced by its new copy is lost. The redraw waits in dirty.
    press = false,
    dirty = false,
    drawing = false,
    touch = false,
    // the mouse went down while a name was being typed: that click only ends the typing
    ending = false,
    many = false,
    suppress = 0;
  // A task that was just ticked stays where it is for a moment, so a wrong tick can be taken back
  // in the same place: task id -> how it was before (from), and the column it is in now (to).
  const held = new Map(),
    HOLD = 1600,
    // so many finished tasks show in a done column, until you ask for the rest
    LAST = 5,
    allDone = new Set();
  const several = () => wsPeopleList().length > 1;
  const mail = () => (me && me.email) || '';
  const mine = () => WS.filter.who.length === 1 && WS.filter.who[0] === mail();
  const people = (it) => {
    const w = it.who || [];
    if (!w.length) return '';
    const avs =
      w
        .slice(0, 3)
        .map((x) => wsAvatar(x, 20))
        .join('') + (w.length > 3 ? `<span class="more">+${w.length - 3}</span>` : '');
    return WS.canEdit()
      ? `<button type="button" class="ws-avs kb-who" data-a="who" title="Who does it"` +
          ` aria-label="Who does it">${avs}</button>`
      : `<span class="ws-avs">${avs}</span>`;
  };
  const quick = (a, ic, name) =>
    `<button type="button" data-a="${a}" title="${name}" aria-label="${name}">` +
    `${wsIc(ic, 15)}</button>`;
  function cardHtml(it) {
    const tags = WSD.cfg().tags,
      can = WS.canEdit(),
      due = wsDue(it),
      cl = it.cl || [],
      dn = cl.filter((x) => x.d).length,
      pri = it.pri | 0,
      prog = it.prog | 0,
      ndeps = (it.deps || []).length,
      natt = (it.att || []).length,
      who = people(it);
    const chips = (it.tags || [])
      .map((t) => tags.find((y) => y.id === t))
      .filter(Boolean)
      .map((t) => `<span class="ws-chip ws-tone" style="${wsTone(t.h)}">${esc(t.n)}</span>`)
      .join('');
    const tag = can ? 'button' : 'span';
    const meta = [
      due
        ? `<${tag}${can ? ' type="button" data-a="due"' : ''} class="cv-tdue ${due.cls}"` +
          ` title="Due ${esc(it.due)}">${esc(due.label)}</${tag}>`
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
      chips,
    ]
      .filter(Boolean)
      .join('');
    const name =
      ren && ren.id === it.id
        ? `<textarea class="kb-ren" rows="1" maxlength="200" enterkeyhint="done"` +
          ` aria-label="Name of the task"></textarea>`
        : `<div class="kb-title"><span class="kb-name">` +
          `${esc(it.title || '(untitled)')}</span></div>`;
    return (
      `<article class="kb-card${it.done ? ' done' : ''}" tabindex="0" ` +
      `data-id="${esc(it.id)}" role="button" aria-label="${esc(it.title || 'Untitled')}">` +
      `<div class="kb-trow"><button type="button" class="kb-chk${it.done ? ' on' : ''}" ` +
      `data-a="check" aria-label="` +
      (it.done ? 'Mark as not done' : 'Mark as done') +
      `" title="${it.done ? 'Completed' : 'Mark complete'}">` +
      `${wsIc('check', 12)}</button>${name}` +
      (can && !(ren && ren.id === it.id)
        ? `<span class="kb-q">` +
          (due ? '' : quick('due', 'clock', 'Give it a date')) +
          (who || !many ? '' : quick('who', 'user', 'Give it to someone')) +
          quick('more', 'more', 'More') +
          `</span>`
        : '') +
      `</div>` +
      (meta || who ? `<div class="kb-meta"><span class="kb-ml">${meta}</span>${who}</div>` : '') +
      (prog > 0 && prog < 100 && !it.done
        ? `<div class="kb-prog"><span style="width:${prog}%"></span></div>`
        : '') +
      `</article>`
    );
  }
  // where a task shows: a ticked one keeps its old place while it is held
  function placed(t) {
    const h = held.get(t.id);
    if (!h) return t;
    if (t.col === h.to && !!t.done === h.on) return { ...t, ...h.from };
    held.delete(t.id); // moved or undone by something else meanwhile
    return t;
  }
  // a done column has the newest on top; what is not ticked off comes before all of them
  const newest = (a, b) =>
    a.done && b.done ? b.done - a.done : (a.done ? 1 : 0) - (b.done ? 1 : 0);
  function board() {
    const cols = WSD.cfg().cols,
      all = WSD.tasks()
        .map(placed)
        .sort((a, b) => (a.ord || 0) - (b.ord || 0)),
      can = WS.canEdit();
    many = several();
    return (
      cols
        .map((col) => {
          const ts = all.filter((t) => WSD.colOf(t).id === col.id),
            shown = ts.filter((t) => (ren && ren.id === t.id) || WS.pass(t));
          let list = shown,
            more = 0;
          if (col.dn) {
            shown.sort(newest);
            const first = shown.filter((t) => !t.done).length + LAST;
            more = WS.filter.q ? 0 : Math.max(0, shown.length - first);
            if (more && !allDone.has(col.id))
              list = shown.filter((t, i) => i < first || (ren && ren.id === t.id));
          }
          return (
            `<section class="kb-col ws-tone" style="${wsTone(col.h)}" data-col="${esc(col.id)}" ` +
            `aria-label="${esc(col.n)}">` +
            `<div class="kb-ch"><span class="kb-cn" title="${esc(col.n)}">${esc(col.n)}</span>` +
            (col.dn
              ? `<i class="kb-dn" title="Tasks here count as done">${wsIc('check', 14)}</i>`
              : '') +
            `<span class="kb-cc">${shown.length}` +
            (shown.length !== ts.length ? '/' + ts.length : '') +
            `</span>` +
            (can
              ? `<button type="button" class="ws-ib" data-a="colmenu" ` +
                `aria-label="Column options">` +
                `${wsIc('more', 16)}</button>`
              : '') +
            `</div>` +
            `<div class="kb-list" data-list="${esc(col.id)}">` +
            list.map((t) => cardHtml(WSD.item(t.id))).join('') +
            `</div>` +
            (more
              ? `<button type="button" class="kb-add" data-a="older" data-col="${esc(col.id)}">` +
                (allDone.has(col.id) ? 'Show fewer' : `Show ${more} more`) +
                `</button>`
              : '') +
            (can
              ? adding === col.id
                ? `<div class="kb-comp">` +
                  `<textarea rows="1" placeholder="What needs to be done?"` +
                  ` aria-label="New task title" data-comp="${esc(col.id)}"></textarea>` +
                  `<small>Enter adds it and starts the next one</small></div>`
                : `<button type="button" class="kb-add" data-a="add" data-col="${esc(col.id)}">` +
                  `${wsIc('plus', 15)}Add task</button>`
              : '') +
            `</section>`
          );
        })
        .join('') +
      (can
        ? `<button type="button" class="kb-newcol" ` +
          `data-a="newcol">${wsIc('plus', 16)}Add column</button>`
        : '')
    );
  }
  const fit = (t) => {
    t.style.height = 'auto';
    if (t.scrollHeight) t.style.height = t.scrollHeight + 2 + 'px';
  };
  function drawBoard() {
    if (!host) return;
    const b = host.querySelector('.kb-board');
    if (!b) return;
    const keepT = b.querySelector('textarea[data-comp]'),
      keepV = keepT ? keepT.value : '';
    const sl = b.scrollLeft,
      lists = [...b.querySelectorAll('.kb-list')].map((l) => [l.dataset.list, l.scrollTop]),
      had = document.activeElement,
      on = had && had.matches('.kb-card') && b.contains(had) ? had.dataset.id : '';
    const empty = !WSD.tasks().length;
    dirty = false;
    drawing = true;
    b.innerHTML = board();
    drawing = false;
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
        fit(t);
        t.focus();
      }
    } else if (ren) {
      const t = b.querySelector('.kb-ren');
      if (t) {
        t.value = ren.v;
        fit(t);
        t.focus();
        t.setSelectionRange(ren.a, ren.b);
      } else ren = null;
    } else if (on) focusCard(on);
    const mb = host.querySelector('[data-a="mine"]');
    if (mb) {
      mb.hidden = !several() && !mine();
      mb.classList.toggle('on', mine());
      mb.setAttribute('aria-pressed', mine());
    }
    const fb = host.querySelector('[data-a="filter"]');
    if (fb) {
      fb.classList.toggle('on', WS.filterActive());
      const d = fb.querySelector('.ws-filtdot');
      if (d) d.hidden = !WS.filterActive();
    }
  }
  function focusCard(id) {
    const c = host.querySelector(`.kb-card[data-id="${CSS.escape(id)}"]`);
    if (c) c.focus({ preventScroll: true });
  }
  function render(h) {
    host = h;
    const can = WS.canEdit();
    h.innerHTML =
      `<div class="ws-bar">` +
      `<h2>Tasks</h2><span class="ws-search">` +
      `${wsIc('search', 15)}` +
      `<input type="search" data-a="q" placeholder="Search tasks" ` +
      `value="${esc(WS.filter.q)}" aria-label="Search tasks"></span>` +
      `<button type="button" class="wsbtn" data-a="mine" title="Show only your tasks" hidden>` +
      `${wsIc('user', 15)}Mine</button>` +
      `<button type="button" class="wsbtn" data-a="filter">` +
      `${wsIc('filter', 15)}Filter<i class="ws-filtdot" hidden></i></button>` +
      `<span class="sp"></span>` +
      `<button type="button" class="wsbtn" data-a="standup" ` +
      `title="Start the stand-up: today's tasks as slides">${wsIc('play', 15)}Stand-up</button>` +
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
    if (!card || e.button > 0 || !WS.canEdit()) return;
    // (a card can be dragged by the buttons that show over it, too)
    if (e.target.closest('button:not(.kb-q button),a,input,textarea')) return;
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
    held.delete(st.id);
    const t = WSD.item(st.id);
    st.done = (t && t.done) || Date.now();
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
    // a done column sorts itself, so there the gap opens where the card will end up
    const dn = (WSD.cfg().cols.find((c) => c.id === col.dataset.col) || {}).dn;
    let before = null;
    for (const c of cards) {
      if (dn) {
        const t = WSD.item(c.dataset.id);
        if (t && t.done && t.done <= drag.done) {
          before = c;
          break;
        }
        continue;
      }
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
      // the nearest card on each side that really is in this column (not one that is still held)
      const near = (el, side) => {
        while (el && !L.some((t) => t.id === el.dataset.id)) el = el[side];
        return el;
      };
      const nx = near(st.el.nextElementSibling, 'nextElementSibling'),
        pv = near(st.el.previousElementSibling, 'previousElementSibling'),
        dn = (WSD.cfg().cols.find((c) => c.id === col) || {}).dn;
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
      if (it && (WSD.colOf(it).id !== col || (!dn && idx !== oldIdx))) {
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
  async function cardMenu(at, id, o) {
    const it = WSD.item(id);
    if (!it) return;
    const cols = WSD.cfg().cols,
      t = WD.today();
    const v = await wsMenu(
      at,
      [
        { v: 'open', t: 'Open', ic: 'task' },
        { v: 'ren', t: 'Rename', ic: 'edit', k: 'F2' },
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
        ...(several() ? [{ v: 'who', t: 'People…', ic: 'user' }] : []),
        { v: 'today', t: 'Due today', ic: 'clock' },
        { v: 'tomorrow', t: 'Due tomorrow', ic: 'clock' },
        { v: 'week', t: 'Due next week', ic: 'clock' },
        { v: 'due', t: 'Another date…', ic: 'event' },
        { sep: 1 },
        { v: 'dup', t: 'Duplicate', ic: 'copy' },
        { v: 'del', t: 'Delete', ic: 'trash', danger: true },
      ],
      { w: 210, ...o },
    );
    if (!v) return;
    WSD.stopUndo();
    if (v === 'open') wsItemDialog(id);
    else if (v === 'ren') rename(id);
    else if (v === 'who') pickWho(at, id);
    else if (v === 'due') pickDue(at, id);
    else if (v === 'done') tick(id);
    else if (v.startsWith('c:')) WSD.moveTask(id, v.slice(2), 1e9);
    else if (v === 'me')
      WSD.setItem(id, {
        who: (it.who || []).includes(me.email)
          ? it.who.filter((w) => w !== me.email)
          : [...(it.who || []), me.email],
      });
    else if (v === 'today') setDue(id, t);
    else if (v === 'tomorrow') setDue(id, WD.add(t, 1));
    else if (v === 'week') setDue(id, WD.add(t, 7 - WD.dow(t)));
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
  /* --- changing a task on its card --- */
  function setDue(id, due) {
    const it = WSD.item(id);
    if (it) WSD.setItem(id, due && it.start && it.start > due ? { due, start: due } : { due });
  }
  async function pickDue(btn, id) {
    const due = await wsPickDue(btn, (WSD.item(id) || {}).due);
    if (due === undefined) return;
    WSD.stopUndo();
    setDue(id, due);
  }
  function pickWho(btn, id) {
    WSD.stopUndo();
    wsPickWho(
      btn,
      () => (WSD.item(id) || {}).who || [],
      (who) => WSD.setItem(id, { who }),
    );
  }
  function tick(id) {
    const it = WSD.item(id),
      h = held.get(id);
    if (!it || !WS.canEdit()) return;
    WSD.stopUndo();
    if (h) {
      clearTimeout(h.timer);
      held.delete(id);
      WSD.setItem(id, h.from);
      return;
    }
    const { col, ord, done = null, prog = null } = it;
    WSD.tick(id);
    const now = WSD.item(id);
    if (!now || now.col === col) return;
    held.set(id, {
      from: { col, ord, done, prog },
      to: now.col,
      on: !!now.done,
      timer: setTimeout(() => {
        held.delete(id);
        redraw();
      }, HOLD),
    });
  }
  function rename(id) {
    const it = WSD.item(id);
    if (!it || !WS.canEdit()) return;
    closeTyping();
    const v = it.title || '';
    ren = { id, v, a: v.length, b: v.length };
    drawBoard();
  }
  // Keeps what is being typed, a new name or a new task, and ends the typing.
  function closeTyping() {
    if (ren) {
      const { id, v } = ren,
        title = v.replace(/\s+/g, ' ').trim();
      ren = null;
      const it = WSD.item(id);
      if (it && title && title !== it.title) {
        WSD.stopUndo();
        WSD.setItem(id, { title });
      }
    }
    if (adding) {
      const t = host.querySelector('textarea[data-comp]');
      if (t) {
        const v = t.value;
        t.value = ''; // first, as a redraw carries over what is in the box
        addTasks(v);
      }
      adding = null;
    }
  }
  // redraws now, or when the mouse button is up again
  function redraw() {
    if (press || (drag && drag.go)) dirty = true;
    else drawBoard();
  }
  function startAdding(col) {
    closeTyping();
    const cols = WSD.cfg().cols;
    adding = col || (cols.find((c) => !c.dn) || cols[0]).id;
    drawBoard();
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
                  `<button type="button" ` +
                  `class="ws-pill ws-tone${f.tags.includes(t.id) ? ' on' : ''}" ` +
                  `style="${wsTone(t.h)}" data-t="${esc(t.id)}">${esc(t.n)}</button>`,
              )
              .join('') +
            `</div></div>`
          : '') +
        (ppl.length > 1
          ? `<div><label>Assigned to</label><div class="row">` +
            ppl
              .map(
                (p) =>
                  `<button type="button" class="ws-pill${f.who.includes(p.email) ? ' on' : ''}" ` +
                  `data-w="${esc(p.email)}">` +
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
              `<button type="button" class="ws-pill${f.pri.includes(+n) ? ' on' : ''}" ` +
              `data-p="${n}">${l}</button>`,
          )
          .join('')}</div></div>` +
        `<label class="ws-ck2" ` +
        `style="display:flex;gap:8px;align-items:center;color:var(--text);font-size:13px;font-weight:500">` +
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
    if (!host || !host.contains(e.target) || WS.tab !== 'tasks') return;
    press = true;
    touch = e.pointerType === 'touch';
    ending = !!(ren || adding);
    ptDown(e);
  });
  // the click comes right after this, and then the board may be drawn again
  const lift = () => {
    if (press)
      setTimeout(() => {
        press = false;
        if (dirty) redraw();
      }, 0);
  };
  document.addEventListener('pointerup', lift);
  document.addEventListener('pointercancel', lift);
  window.addEventListener('blur', lift);
  // the button was let go where the page could not see it
  document.addEventListener('pointermove', (e) => {
    if (press && e.pointerType === 'mouse' && !e.buttons) lift();
  });
  document.addEventListener('focusout', (e) => {
    if (drawing || !host || !host.contains(e.target)) return;
    if (!e.target.matches('.kb-ren,textarea[data-comp]')) return;
    // the whole window lost the focus: the cursor is still here when you come back
    if (document.activeElement === e.target) return;
    closeTyping();
    redraw();
  });
  document.addEventListener('click', async (e) => {
    if (!host || WS.tab !== 'tasks' || !host.contains(e.target)) return;
    const b = e.target.closest('[data-a]'),
      card = e.target.closest('.kb-card');
    if (b && b.dataset.a === 'standup') {
      WSU.open();
      return;
    }
    if (b && b.dataset.a === 'filter') {
      filterPanel(b);
      return;
    }
    if (b && b.dataset.a === 'new') {
      startAdding();
      return;
    }
    if (b && b.dataset.a === 'add') {
      startAdding(b.dataset.col);
      return;
    }
    if (b && b.dataset.a === 'mine') {
      WS.setFilter({ who: mine() ? [] : [mail()] });
      return;
    }
    if (b && b.dataset.a === 'older') {
      const c = b.dataset.col;
      if (!allDone.delete(c)) allDone.add(c);
      drawBoard();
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
      tick(card.dataset.id);
      return;
    }
    if (!card || Date.now() <= suppress) return;
    const id = card.dataset.id;
    if (b && b.dataset.a === 'due') pickDue(b, id);
    else if (b && b.dataset.a === 'who') pickWho(b, id);
    else if (b && b.dataset.a === 'more') cardMenu(b, id, { right: true });
    else if (e.target.closest('button,textarea')) return;
    // A finger opens the task wherever it lands on the card: the name is most of a small card.
    else if (!touch && WS.canEdit() && e.target.closest('.kb-name')) rename(id);
    else if (!ending) wsItemDialog(id);
  });
  // one task for each line
  function addTasks(text) {
    const lines = text
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    if (!lines.length) return false;
    const f = { k: 'task', col: adding };
    // with "Mine" on, a new task is yours: otherwise it would be gone the moment you add it
    if (mine()) f.who = [mail()];
    let ids = [];
    WSD.stopUndo();
    WSD.batch(() => {
      ids = lines.map((l) => WSD.addItem({ ...f, title: l.slice(0, 200) }));
    });
    if (ids.some((id) => id && !WS.pass(WSD.item(id)))) toast('Added, but the filter hides it');
    return true;
  }
  function addFromComposer() {
    const t = host.querySelector('textarea[data-comp]');
    if (!t) return;
    const v = t.value;
    t.value = '';
    if (!addTasks(v)) adding = null;
    drawBoard();
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (!host || WS.tab !== 'tasks') return;
      const t = e.target;
      if (t.matches && t.matches('textarea[data-comp]')) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          addFromComposer();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          adding = null;
          drawBoard();
        }
        return;
      }
      if (ren && t.matches && t.matches('.kb-ren')) {
        if (e.key === 'Enter' && e.isComposing) return;
        if (e.key === 'Enter' || e.key === 'Escape') {
          const { id } = ren;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') ren = null;
          closeTyping();
          drawBoard();
          focusCard(id);
        }
        return;
      }
      if (t.classList && t.classList.contains('kb-card') && e.key === 'F2') {
        e.preventDefault();
        rename(t.dataset.id);
        return;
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
    if (host && host.contains(e.target) && e.target.matches('.kb-ren,textarea[data-comp]')) {
      fit(e.target);
      if (ren && e.target.matches('.kb-ren')) {
        ren.v = e.target.value;
        ren.a = e.target.selectionStart;
        ren.b = e.target.selectionEnd;
      }
    }
  });
  document.addEventListener('selectionchange', () => {
    const t = document.activeElement;
    if (!ren || drawing || !t || !t.matches('.kb-ren')) return;
    ren.a = t.selectionStart;
    ren.b = t.selectionEnd;
  });
  document.addEventListener('contextmenu', (e) => {
    if (!host || WS.tab !== 'tasks' || !WS.canEdit()) return;
    const c = e.target.closest('.kb-card');
    if (!c || !host.contains(c)) return;
    e.preventDefault();
    const x = e.clientX,
      y = e.clientY;
    cardMenu({ left: x, right: x, top: y, bottom: y, width: 0 }, c.dataset.id);
  });
  return {
    render,
    reset() {
      drag = null;
      adding = null;
      ren = null;
      press = false;
      held.forEach((h) => clearTimeout(h.timer));
      held.clear();
      allDone.clear();
    },
    update(ch, h) {
      if (ch.items || ch.cfg || ch.filter || ch.people || ch.undo === undefined) redraw();
    },
    onKey(e) {
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (WS.canEdit()) startAdding();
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
