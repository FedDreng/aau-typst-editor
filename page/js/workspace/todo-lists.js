/*
 * To-do lists on the canvas (WTD): what is in a list, and drawing and editing it on its card.
 *
 * An item is only a line of text until it gets a date or a person. Then it becomes a real task:
 * it shows in Tasks, Timeline and Calendar, and the list shows that task.
 *
 * A list is a canvas card of type 'todo'. Its title is the card's `label`. Each item is kept under
 * a key of its own on the card, 'r:' + its id, so two people can change the same list at once:
 *   { t: the text, d: 1 when done, o: its place (a number), ref: the id of the task it is }
 * For an item that is a task, the task decides the text and whether it is done. Older lists have
 * their items in one array, `todos`. That stays as it is, and what changes is kept under the keys.
 */

const WTD = (function () {
  const KEY = 'r:',
    STEP = 1024;
  const clean = (s) =>
    String(s || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);

  /* ---- what is in a list ---- */
  // The items of an older list. An item's id comes from its text (and which one it is of those with
  // the same text), so it is the same on everybody's page.
  function oldRows(c) {
    const out = {},
      n = {};
    (Array.isArray(c.todos) ? c.todos : []).forEach((x, i) => {
      if (!x || typeof x.t !== 'string') return;
      let h = 7;
      for (const ch of x.t) h = (h * 31 + ch.codePointAt(0)) >>> 0;
      n[h] = (n[h] || 0) + 1;
      out[KEY + 'L' + h.toString(36) + '-' + n[h]] = {
        t: x.t,
        ...(x.d ? { d: 1 } : {}),
        o: (i + 1) * STEP,
      };
    });
    return out;
  }
  // → the items in order: { id, t, d, o, ref, it: the task }
  function rows(c) {
    const all = { ...oldRows(c), ...c },
      out = [];
    for (const k in all) {
      const r = all[k];
      if (!k.startsWith(KEY) || !r || typeof r !== 'object') continue;
      const it = r.ref ? WSD.item(r.ref) : null;
      out.push({
        id: k.slice(KEY.length),
        t: it ? it.title || '' : String(r.t || ''),
        d: it ? !!it.done : !!r.d,
        o: +r.o || 0,
        ref: it ? r.ref : null,
        it,
      });
    }
    return out.sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  }
  const row = (cid, rid) => {
    const c = WSD.card(cid);
    return c ? rows(c).find((r) => r.id === rid) : null;
  };
  // Changes items of a list: { id: its new fields, or null to take it out }.
  function put(cid, ch) {
    const c = WSD.card(cid);
    if (!c) return;
    const p = {},
      old = oldRows(c);
    for (const id in ch) {
      const f = ch[id];
      p[KEY + id] = f
        ? { t: clean(f.t), o: f.o, ...(f.d ? { d: 1 } : {}), ...(f.ref ? { ref: f.ref } : {}) }
        : old[KEY + id]
          ? 0 // it is still in `todos`, so it has to say that it is gone
          : null;
    }
    WSD.setCard(cid, p);
  }
  // The places for n items that go right before item `before` (or last). Makes room when the
  // numbers there have come too close together.
  function places(cid, before, n) {
    const L = rows(WSD.card(cid)),
      i = before ? L.findIndex((r) => r.id === before) : -1,
      at = i < 0 ? L.length : i,
      a = at ? L[at - 1].o : 0,
      b = at < L.length ? L[at].o : a + STEP * (n + 1),
      gap = (b - a) / (n + 1);
    if (gap > 1e-3) return Array.from({ length: n }, (_, k) => a + gap * (k + 1));
    const ch = {};
    L.forEach((r, k) => (ch[r.id] = { ...r, o: (k < at ? k + 1 : k + 1 + n) * STEP }));
    put(cid, ch);
    return Array.from({ length: n }, (_, k) => (at + k + 1) * STEP);
  }
  // Adds items ({ t, d }) right before item `before`, or last. → their ids
  function insert(cid, before, items) {
    const ids = items.map(() => wsId());
    WSD.batch(() => {
      const o = places(cid, before, items.length),
        ch = {};
      items.forEach((x, i) => (ch[ids[i]] = { ...x, ref: null, o: o[i] }));
      put(cid, ch);
    });
    return ids;
  }
  function setText(cid, rid, t) {
    const r = row(cid, rid);
    t = clean(t);
    if (!r || r.t === t) return;
    WSD.batch(() => {
      if (r.ref) WSD.setItem(r.ref, { title: t });
      put(cid, { [rid]: { ...r, t } });
    });
  }
  function toggle(cid, rid) {
    const r = row(cid, rid);
    if (!r) return;
    if (r.ref) WSD.tick(r.ref);
    else put(cid, { [rid]: { ...r, d: !r.d } });
  }

  /* ---- items that are tasks ---- */
  // Is this list the only place that shows the task?
  const onlyHere = (cid, rid, ref) =>
    !WSD.cards().some(
      (c) =>
        (c.type === 'item' && c.ref === ref) ||
        (c.type === 'todo' && rows(c).some((r) => r.ref === ref && (c.id !== cid || r.id !== rid))),
    );
  // Does the task hold nothing that would be lost with it: no description, tags, checklist…?
  const OWN = ['id', 'k', 'title', 'col', 'ord', 'by', 'at', 'done', 'prog', 'due', 'who'];
  function simple(it) {
    const cols = WSD.cfg().cols,
      col = WSD.colOf(it);
    if (!it.done && (it.prog | 0) > 0) return false;
    return (
      (col === cols[0] || !!col.dn) &&
      Object.keys(it).every(
        (k) => OWN.includes(k) || !it[k] || (Array.isArray(it[k]) && !it[k].length),
      )
    );
  }
  // Changes the task an item is, and makes it a task first when it is not one yet. → its id
  function setTask(cid, rid, f) {
    const r = row(cid, rid);
    if (!r) return null;
    if (r.ref) {
      WSD.setItem(r.ref, f);
      return r.ref;
    }
    let ref = null;
    WSD.batch(() => {
      const dc = r.d && WSD.cfg().cols.find((c) => c.dn);
      ref = WSD.addItem({
        k: 'task',
        title: r.t,
        ...(r.d ? { done: Date.now(), prog: 100 } : {}),
        ...(dc ? { col: dc.id } : {}),
        ...f,
      });
      if (ref) put(cid, { [rid]: { ...r, ref } });
    });
    return ref;
  }
  // A task that lost its date and people, and holds nothing else, is only a line of text again.
  function settle(cid, rid) {
    const r = row(cid, rid);
    if (!r || !r.it || r.it.due || (r.it.who || []).length) return;
    if (!simple(r.it) || !onlyHere(cid, rid, r.ref)) return;
    WSD.batch(() => {
      put(cid, { [rid]: { ...r, ref: null } });
      WSD.delItem(r.ref);
    });
  }
  // Takes an item out. Its task goes too, unless it holds more than the list shows or is on the
  // canvas somewhere else as well.
  function remove(cid, rid) {
    const r = row(cid, rid);
    if (!r) return;
    const gone = r.ref && simple(r.it) && onlyHere(cid, rid, r.ref);
    WSD.batch(() => {
      put(cid, { [rid]: null });
      if (gone) WSD.delItem(r.ref);
    });
    if (r.ref)
      toast(
        gone
          ? 'Deleted, also from Tasks. ' + wsKbd('Ctrl') + '+Z brings it back'
          : 'Taken off the list. The task is still in Tasks',
      );
  }
  // Moves an item before `before` (or last) in the same list or another one.
  function move(cid, rid, to, before) {
    const r = row(cid, rid);
    if (!r || !WSD.card(to) || before === rid) return;
    WSD.batch(() => {
      const [o] = places(to, before, 1);
      if (cid !== to) put(cid, { [rid]: null });
      put(to, { [rid]: { ...r, o } });
    });
  }
  // The fields of a list as they are now, to copy it. A copy shows a task only if no list on the
  // canvas shows it any more (cut and paste), else the item is only text there.
  function snapshot(c) {
    if (c.type !== 'todo') return { ...c };
    const f = { ...c };
    delete f.todos;
    for (const k in f) if (k.startsWith(KEY)) delete f[k];
    for (const r of rows(c))
      f[KEY + r.id] = {
        t: r.t,
        o: r.o,
        ...(r.d ? { d: 1 } : {}),
        ...(r.ref ? { ref: r.ref } : {}),
      };
    return f;
  }
  function forCopy(f) {
    if (f.type !== 'todo') return f;
    for (const k in f)
      if (k.startsWith(KEY) && f[k] && f[k].ref)
        if (!WSD.item(f[k].ref) || !onlyHere('', '', f[k].ref)) {
          f[k] = { ...f[k] };
          delete f[k].ref;
        }
    return f;
  }
  // One line of a pasted list → { t, d }: bullets and numbers are dropped, [ ] and [x] understood
  const parse = (line) => {
    const m = /^\s*(?:[-*•+]|\d+[.)])?\s*(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
    return { t: clean(m[2]), d: /x/i.test(m[1] || '') };
  };
  const parseAll = (text) =>
    String(text || '')
      .split(/\r?\n/)
      .map(parse)
      .filter((x) => x.t);
  // a list as Markdown: its title, then "- [ ] item" / "- [x] item"
  const md = (c) =>
    (c.label ? c.label + '\n' : '') +
    rows(c)
      .map((r) => (r.d ? '- [x] ' : '- [ ] ') + r.t)
      .join('\n');

  /* ---- on the card ----
     Every item is drawn as text; only the one with the cursor in it is a text field. So there is
     no separate editing mode: click any text and type, and what others change still shows. */
  const open = new Set(), // lists that show their finished items
    fresh = new Set(); // items ticked off a moment ago, they stay in place for a moment
  // `cv`: what the canvas lends us, see view() at the end
  let cv = null,
    act = null; // where the cursor is: { cid, rid }, rid can also be TITLE or ADD
  const TITLE = '__title',
    ADD = '__add';
  const several = () => wsPeopleList().length > 1;

  const sig = (c) =>
    JSON.stringify([
      rows(c).map((r) => [
        r.id,
        r.t,
        r.d,
        r.it && [r.it.due, r.it.who, r.it.col, fresh.has(r.id)],
        fresh.has(r.id),
      ]),
      open.has(c.id),
      WD.today(),
      several(),
      WS.canEdit(),
      WSD.cfg().cols.map((x) => [x.id, x.h, x.n]),
    ]);
  function sideHtml(r) {
    const it = r.it,
      can = WS.canEdit(),
      due = it && wsDue(it),
      who = (it && it.who) || [],
      col = it && WSD.colOf(it),
      dis = can ? '' : ' disabled';
    let h = '';
    if (col && !col.dn && col !== WSD.cfg().cols[0])
      h +=
        `<i class="ws-dot ws-tone" style="${wsTone(col.h)}" ` +
        `title="In the column ${esc(col.n)}"></i>`;
    if (due)
      h +=
        `<button type="button" class="cv-tdue ${due.cls}" data-a="tddue" ` +
        `title="Due ${esc(it.due)}"${dis}>${esc(due.label)}</button>`;
    if (who.length)
      h +=
        `<button type="button" class="cv-tdwho ws-avs" data-a="tdwho" ` +
        `title="${esc(who.map((w) => wsPerson(w).name).join(', '))}"${dis}>` +
        who
          .slice(0, 3)
          .map((w) => wsAvatar(w, 18))
          .join('') +
        `</button>`;
    return h;
  }
  const toolsHtml = (r) => {
    const b = (a, ic, t) =>
      `<button type="button" data-a="${a}" title="${t}" aria-label="${t}">${wsIc(ic, 15)}</button>`;
    // next to a date or people there is only room for one button: the menu has the others
    return (
      (r.ref
        ? ''
        : b('tddue', 'clock', 'Give it a date') +
          (several() ? b('tdwho', 'user', 'Give it to someone') : '')) + b('tdmore', 'more', 'More')
    );
  };
  const field = (cls, label) => {
    const t = document.createElement('textarea');
    t.className = 'cv-ta ' + cls;
    t.rows = 1;
    t.setAttribute('aria-label', label);
    return t;
  };
  const grow = (ta) => {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
    cv.later();
  };
  // Shows `text` in `box`, as a text field when the cursor belongs there.
  function put1(box, text, on, label, hint) {
    const ta = box.querySelector('textarea');
    if (on) {
      if (ta) return; // somebody is typing in it: theirs wins
      const t = field('cv-tdta', label);
      t.value = text;
      t.placeholder = hint;
      box.replaceChildren(t);
      return;
    }
    const s = document.createElement('span');
    s.textContent = text || hint;
    s.className = text ? '' : 'cv-ph';
    box.replaceChildren(s);
  }
  function draw(el, c) {
    const can = WS.canEdit(),
      all = rows(c),
      nd = all.filter((r) => r.d).length,
      at = act && act.cid === c.id ? act.rid : null,
      stays = (r) => !r.d || fresh.has(r.id) || r.id === at,
      shown = all.filter(stays),
      done = open.has(c.id) ? all.filter((r) => !stays(r)) : [];
    if (!el.querySelector(':scope > .cv-tdh'))
      el.innerHTML =
        `<div class="cv-tdh"><div class="cv-tdt" data-r="${TITLE}"></div>` +
        `<span class="cv-tdn"></span></div><div class="cv-tdp"><i></i></div>` +
        `<div class="cv-tdl" role="list"></div>` +
        `<div class="cv-tdr add" data-r="${ADD}">${wsIc('plus', 15)}` +
        `<div class="cv-tdx"></div></div>` +
        `<button type="button" class="cv-tdd" data-a="tddone"></button>` +
        `<div class="cv-tdl old" role="list"></div>`;
    const q = (s) => el.querySelector(':scope > ' + s),
      [list, old] = el.querySelectorAll(':scope > .cv-tdl');
    put1(el.querySelector('.cv-tdt'), c.label || '', at === TITLE, 'Title of the list', 'To-do');
    el.querySelector('.cv-tdn').textContent = all.length ? nd + '/' + all.length : '';
    q('.cv-tdp').firstChild.style.width = (all.length ? (100 * nd) / all.length : 0) + '%';
    // items keep their element, so the text field somebody is typing in stays
    const have = new Map(
      [...el.querySelectorAll('.cv-tdl > .cv-tdr')].map((x) => [x.dataset.r, x]),
    );
    const fill = (box, L) =>
      L.forEach((r, i) => {
        let x = have.get(r.id);
        have.delete(r.id);
        if (!x) {
          x = document.createElement('div');
          x.className = 'cv-tdr';
          x.dataset.r = r.id;
          x.setAttribute('role', 'listitem');
          x.innerHTML =
            (can ? `<i class="cv-tdg" data-tdg title="Drag to move">${wsIc('grip', 15)}</i>` : '') +
            `<button type="button" class="cv-tdc" data-a="tdck" role="checkbox"` +
            `${can ? '' : ' disabled'}></button>` +
            `<div class="cv-tdm"><div class="cv-tdx"></div><span class="cv-tds"></span></div>` +
            (can ? `<span class="cv-tdq"></span>` : '');
        }
        x.classList.toggle('done', r.d);
        x.classList.toggle('task', !!r.ref);
        const ck = x.querySelector('.cv-tdc');
        ck.setAttribute('aria-checked', String(r.d));
        ck.setAttribute('aria-label', 'Done: ' + r.t);
        ck.innerHTML = r.d ? wsIc('check', 12) : '';
        put1(x.querySelector('.cv-tdx'), r.t, at === r.id, 'Item', 'Empty');
        x.querySelector('.cv-tds').innerHTML = sideHtml(r);
        if (can) x.querySelector('.cv-tdq').innerHTML = toolsHtml(r);
        if (box.children[i] !== x) box.insertBefore(x, box.children[i] || null);
      });
    fill(list, shown);
    fill(old, done);
    for (const x of have.values()) x.remove();
    q('.add').hidden = !can;
    put1(q('.add').querySelector('.cv-tdx'), '', at === ADD, 'New item', 'Add an item');
    const n = nd - (shown.length - all.filter((r) => !r.d).length),
      b = q('.cv-tdd');
    b.hidden = !n;
    b.textContent = (open.has(c.id) ? 'Hide ' : 'Show ') + n + ' done';
    if (typeof fillAvatars === 'function') fillAvatars(el);
  }

  /* ---- typing ---- */
  const taNow = () => {
    const el = act && cv.el(act.cid);
    return el ? el.querySelector('textarea.cv-tdta') : null;
  };
  let saveT = 0;
  // Writes what is in the text field to the list. `last`: the cursor leaves it, so an empty item
  // goes away and a new item is made of what was typed in "Add an item".
  function save(last) {
    clearTimeout(saveT);
    const ta = taNow();
    if (!ta || !WSD.card(act.cid)) return;
    const { cid, rid } = act,
      v = clean(ta.value);
    if (rid === TITLE) {
      if (v !== (WSD.card(cid).label || '')) WSD.setCard(cid, { label: v.slice(0, 80) || null });
    } else if (rid === ADD) {
      if (last && v) insert(cid, null, [parse(v)]);
    } else if (v) setText(cid, rid, v);
    else if (last) remove(cid, rid);
  }
  // Puts the cursor in an item (rid), the title or "Add an item"; `pos`: before which letter.
  function focus(cid, rid, pos) {
    if (act) save(!(act.cid === cid && act.rid === rid));
    const el = cv.el(cid);
    act = { cid, rid };
    if (rid !== TITLE && rid !== ADD && !row(cid, rid)) act.rid = ADD;
    const old = el.querySelector('textarea.cv-tdta');
    if (old) old.remove();
    draw(el, WSD.card(cid));
    const ta = taNow();
    if (!ta) return;
    wire(ta);
    grow(ta);
    ta.focus({ preventScroll: true });
    const p = pos == null ? ta.value.length : Math.min(pos, ta.value.length);
    ta.setSelectionRange(p, p);
  }
  // The cursor leaves the list.
  function leave() {
    if (!act) return;
    save(true);
    const { cid } = act,
      el = cv.el(cid);
    act = null;
    const ta = el && el.querySelector('textarea.cv-tdta');
    if (ta) ta.remove();
  }
  function wire(ta) {
    const { cid, rid } = act;
    ta.addEventListener('input', () => {
      grow(ta);
      clearTimeout(saveT);
      saveT = setTimeout(() => act && act.rid === rid && save(false), 600);
    });
    ta.addEventListener('keydown', (e) => keys(e, ta, cid, rid));
    ta.addEventListener('paste', (e) => {
      const L = parseAll(e.clipboardData && e.clipboardData.getData('text/plain'));
      if (L.length < 2 || rid === TITLE) return;
      e.preventDefault();
      WSD.stopUndo();
      const before = ta.value.slice(0, ta.selectionStart),
        rest = clean(ta.value.slice(ta.selectionEnd));
      if (clean(before)) L.unshift({ t: before });
      if (rest) L.push({ t: rest });
      if (rid === ADD) {
        ta.value = '';
        insert(cid, null, L);
        focus(cid, ADD);
        return;
      }
      ta.value = L[0].t; // the item with the cursor takes the first line, the rest go under it
      save(false);
      const ids = insert(cid, below(cid, rid), L.slice(1));
      focus(cid, ids[ids.length - 1]);
    });
    ta.addEventListener('focusout', () => setTimeout(cv.blurred, 80));
  }
  // the item under this one, and the items you can see, top to bottom
  const below = (cid, rid) => {
    const L = rows(WSD.card(cid)),
      i = L.findIndex((r) => r.id === rid);
    return i >= 0 && L[i + 1] ? L[i + 1].id : null;
  };
  const seen = (cid) =>
    [...cv.el(cid).querySelectorAll('.cv-tdl > .cv-tdr')].map((x) => x.dataset.r);
  function keys(e, ta, cid, rid) {
    const a = ta.selectionStart,
      b = ta.selectionEnd,
      v = ta.value,
      L = seen(cid),
      i = L.indexOf(rid),
      stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
    const up = rid === ADD ? L[L.length - 1] || TITLE : rid === TITLE ? null : L[i - 1] || TITLE,
      down = rid === TITLE ? L[0] || ADD : rid === ADD ? null : L[i + 1] || ADD;
    if (e.isComposing) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      stop();
      cv.finish();
    } else if (e.key === 'Enter') {
      stop();
      WSD.stopUndo();
      if (rid === TITLE) focus(cid, L.length ? L[0] : ADD, L.length ? 0 : null);
      else if (!clean(v)) cv.finish();
      else if (rid === ADD) {
        ta.value = '';
        insert(cid, null, [parse(v)]);
        focus(cid, ADD);
      } else {
        // the text after the cursor goes to a new item under this one (above it when the cursor is
        // at the start, so an item keeps its date)
        const r = row(cid, rid);
        if (a === 0 && b === 0 && r) {
          const ids = insert(cid, rid, [{ t: '' }]);
          focus(cid, ids[0]);
          return;
        }
        ta.value = v.slice(0, a);
        save(false);
        focus(cid, insert(cid, below(cid, rid), [{ t: v.slice(b) }])[0], 0);
      }
    } else if (e.key === 'Backspace' && !a && !b && rid !== TITLE && up) {
      stop();
      WSD.stopUndo();
      const r = row(cid, rid),
        pr = up !== TITLE && row(cid, up);
      // joins it to the item above; an item with a date is only left, its date would be lost
      if (pr && clean(v) && rid !== ADD && r && !r.ref) {
        const n = pr.t.length;
        ta.value = '';
        WSD.batch(() => {
          setText(cid, up, pr.t + ' ' + v);
          remove(cid, rid);
        });
        focus(cid, up, n + 1);
      } else focus(cid, up);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && i >= 0) {
      stop();
      save(false);
      WSD.stopUndo();
      if (e.key === 'ArrowUp' ? i > 0 : i < L.length - 1) {
        move(cid, rid, cid, e.key === 'ArrowUp' ? L[i - 1] : L[i + 2] || below(cid, L[i + 1]));
        focus(cid, rid, a);
      }
    } else if (e.key === 'ArrowUp' && !a && !b && up) {
      stop();
      focus(cid, up);
    } else if (e.key === 'ArrowDown' && a === v.length && b === a && down) {
      stop();
      focus(cid, down, 0);
    }
  }
  // What a press on the card is on: { cid, rid, pos } for text you can type in, else null.
  function hit(t, e, cid) {
    const x = t.closest('.cv-tdx,.cv-tdt'),
      r = t.closest('[data-r]');
    if (!r || !WS.canEdit() || !(x || r.dataset.r === ADD)) return null;
    let pos = null;
    const p =
      document.caretPositionFromPoint && document.caretPositionFromPoint(e.clientX, e.clientY);
    const cr =
      !p && document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
    const node = p ? p.offsetNode : cr && cr.startContainer;
    if (node && node.nodeType === 3 && r.contains(node) && !node.parentNode.matches('.cv-ph'))
      pos = p ? p.offset : cr.startOffset;
    return { cid, rid: r.dataset.r, pos };
  }

  /* ---- the buttons ---- */
  function click(e, cid) {
    const b = e.target.closest('[data-a^="td"]');
    if (!b) return false;
    const a = b.dataset.a,
      x = b.closest('[data-r]'),
      rid = x && x.dataset.r;
    if (a === 'tddone') {
      open.has(cid) ? open.delete(cid) : open.add(cid);
      cv.redraw(cid);
      return true;
    }
    if (!WS.canEdit()) return true;
    if (act && act.cid === cid) save(false);
    if (a === 'tdck') {
      const r = row(cid, rid);
      if (r && !r.d) {
        // stays where it is for a moment, so a wrong tick can be taken back
        fresh.add(rid);
        setTimeout(() => {
          fresh.delete(rid);
          cv.redraw(cid);
        }, 1200);
      } else fresh.delete(rid);
      toggle(cid, rid);
    } else if (a === 'tddue') pickDue(b, cid, rid);
    else if (a === 'tdwho') pickWho(b, cid, rid);
    else if (a === 'tdmore') more(b, cid, rid);
    return true;
  }
  async function pickDue(b, cid, rid) {
    const r = row(cid, rid),
      due = await wsPickDue(b, r && r.it && r.it.due);
    if (due === undefined) return;
    WSD.stopUndo();
    setTask(cid, rid, { due });
    if (!due) settle(cid, rid);
  }
  async function pickWho(b, cid, rid) {
    const who = () => {
      const r = row(cid, rid);
      return (r && r.it && r.it.who) || [];
    };
    WSD.stopUndo();
    await wsPickWho(b, who, (w) => setTask(cid, rid, { who: w }));
    settle(cid, rid);
  }
  async function more(b, cid, rid) {
    const r = row(cid, rid);
    if (!r) return;
    const v = await wsMenu(
      b,
      [
        { v: 'due', t: 'Date…', ic: 'clock' },
        ...(several() ? [{ v: 'who', t: 'Person…', ic: 'user' }] : []),
        { v: 'open', t: 'Open details', sub: r.ref ? '' : 'Makes it a task', ic: 'open' },
        { sep: 1 },
        { v: 'del', t: 'Delete', ic: 'trash', danger: true },
      ],
      { w: 190, right: true },
    );
    WSD.stopUndo();
    if (v === 'del') remove(cid, rid);
    else if (v === 'due') pickDue(b, cid, rid);
    else if (v === 'who') pickWho(b, cid, rid);
    else if (v === 'open') {
      const id = setTask(cid, rid, {});
      if (!id) return;
      await wsItemDialog(id);
      settle(cid, rid);
    }
  }

  /* ---- dragging an item, in its list or to another ---- */
  function dragStart(d) {
    const el = cv.el(d.cid),
      x = el && [...el.querySelectorAll('.cv-tdl > .cv-tdr')].find((q) => q.dataset.r === d.rid);
    if (!x) return;
    const r = x.getBoundingClientRect(),
      g = x.cloneNode(true),
      z = cv.zoom();
    g.className += ' cv-tdghost';
    g.style.cssText =
      `left:${r.left}px;top:${r.top}px;width:${r.width / z}px;` +
      `transform:scale(${z});transform-origin:0 0`;
    document.body.appendChild(g);
    Object.assign(d, { x, g, gx: d.sx - r.left, gy: d.sy - r.top });
    x.classList.add('mv');
  }
  function dragMove(d, e) {
    if (!d.g) return;
    d.g.style.left = e.clientX - d.gx + 'px';
    d.g.style.top = e.clientY - d.gy + 'px';
    const u = document.elementFromPoint(e.clientX, e.clientY),
      card = u && u.closest('.cv-todo');
    if (d.over && d.over !== card) d.over.classList.remove('cv-drop');
    d.over = card;
    if (!card) return;
    card.classList.add('cv-drop');
    const list = card.querySelector('.cv-tdl:not(.old)');
    const before = [...list.children].find((x) => {
      const r = x.getBoundingClientRect();
      return x !== d.x && e.clientY < r.top + r.height / 2;
    });
    if (d.x.parentNode !== list || d.x.nextElementSibling !== (before || null))
      list.insertBefore(d.x, before || null);
  }
  function dragEnd(d) {
    if (!d.g) return;
    d.g.remove();
    const to = d.over && d.over.dataset.id,
      nx = d.x.nextElementSibling;
    if (d.over) d.over.classList.remove('cv-drop');
    d.x.remove(); // the lists are drawn again from what is stored
    if (to) {
      // at the end of what you see: before the first item that comes after the last one you see
      const L = to && rows(WSD.card(to)).filter((r) => r.id !== d.rid && !r.d);
      const last = L[L.length - 1];
      let before = nx ? nx.dataset.r : null;
      if (!nx && last) before = below(to, last.id);
      if (before === d.rid) before = below(to, d.rid);
      move(d.cid, d.rid, to, before);
    }
    cv.redraw(d.cid);
    if (to && to !== d.cid) cv.redraw(to);
  }

  return {
    TITLE,
    ADD,
    rows,
    insert,
    setTask,
    toggle,
    remove,
    move,
    snapshot,
    forCopy,
    parseAll,
    md,
    sig,
    draw,
    focus,
    leave,
    hit,
    click,
    dragStart,
    dragMove,
    dragEnd,
    // The canvas gives: el(card id), later() (redraw lines and handles), redraw(card id), zoom(),
    // finish() (stop editing) and blurred() (stop editing when the cursor has left the card).
    view(api) {
      cv = api;
    },
    reset() {
      clearTimeout(saveT);
      act = null;
      open.clear();
      fresh.clear();
    },
  };
})();
