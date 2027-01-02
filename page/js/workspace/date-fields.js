/*
 * Fields for a day and a time: a button that shows it in words, and our own
 * small month or list of times to choose from. The browser's own fields look
 * different everywhere, and cut the date off when there is little room.
 *
 * The value is in a hidden field that sends 'change' like any other field, so
 * whoever draws the field only has to listen for that.
 */

/* A month as a grid of whole weeks: the names of the weekdays, then the days. `month`: its first
   day. `day(d, out)` draws one day; `out`: it belongs to the month before or after. */
function wsMonthGrid(month, day) {
  const first = WD.weekStart(month),
    last = WD.add(WD.addMonths(month, 1), -1),
    end = WD.add(WD.weekStart(last), 6);
  let h = '';
  for (let i = 0; i < 7; i++)
    h += `<span>${esc(wsFmtD(WD.add(first, i), { weekday: 'narrow' }))}</span>`;
  for (let d = first; d <= end; d = WD.add(d, 1)) h += day(d, d < month || d > last);
  return `<div class="sb-month">${h}</div>`;
}
const wsMonthName = (month) => wsFmtD(month, { month: 'long', year: 'numeric' });
const wsDayName = (d) => wsFmtD(d, { weekday: 'long', day: 'numeric', month: 'long' });

/* the day in words, with the year when it is not this one */
const wsDayText = (d) =>
  wsFmtD(d, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(d.slice(0, 4) !== WD.today().slice(0, 4) ? { year: 'numeric' } : {}),
  });

/* ---------- the fields ---------- */
/* `name`: the data-f of the hidden field. Also in o: label (for screen readers), empty (what it
   says without a day), clear (the name of the button that takes the day away), attrs (more
   attributes for the hidden field) */
function wsWhenHtml(kind, name, value, o) {
  const text = value ? (kind === 'day' ? wsDayText(value) : value) : o.empty || 'Pick a date';
  return (
    `<span class="ws-when ${kind}" data-clear="${esc(o.clear || '')}" ` +
    `data-empty="${esc(o.empty || 'Pick a date')}">` +
    `<input type="hidden" data-f="${name}" value="${esc(value || '')}" ${o.attrs || ''}>` +
    `<button type="button" class="ws-pb${value ? '' : ' none'}" data-a="when-${name}" ` +
    `data-when="${kind}" data-name="${esc(o.label)}" aria-haspopup="dialog" ` +
    `aria-label="${esc(o.label)}: ${esc(text)}"><span>${esc(text)}</span></button></span>`
  );
}
const wsDayField = (name, value, o) => wsWhenHtml('day', name, value, o);
const wsTimeField = (name, value, o) => wsWhenHtml('time', name, value, o);

document.addEventListener('click', async (e) => {
  const btn = e.target.closest && e.target.closest('[data-when]');
  if (!btn) return;
  const kind = btn.dataset.when,
    root = btn.closest('.modal, .wsv') || document.body,
    same = `[data-a="${btn.dataset.a}"]`;
  let box = btn.closest('.ws-when');
  const was = box.querySelector('input').value;
  const v =
    kind === 'day'
      ? await wsPickDay(btn, was, { clear: was && box.dataset.clear })
      : await wsPickTime(btn, was);
  // somebody else's change can have drawn the field again in the meantime
  if (!box.isConnected) {
    const now = root.querySelector(same);
    if (!now) return;
    box = now.closest('.ws-when');
  }
  const field = box.querySelector('input'),
    b = box.querySelector('button');
  b.focus({ preventScroll: true });
  if (v === undefined || (v || '') === field.value) return;
  field.value = v || '';
  const text = v ? (kind === 'day' ? wsDayText(v) : v) : box.dataset.empty;
  b.firstChild.textContent = text;
  b.classList.toggle('none', !v);
  b.setAttribute('aria-label', `${b.dataset.name}: ${text}`);
  field.dispatchEvent(new Event('change', { bubbles: true }));
});

/* ---------- picking ---------- */
/* A month to pick a day from → the day, null for none (only with o.clear: what that button is
   called), or undefined when it was closed. Arrow keys, Page Up, Page Down and Enter work too. */
function wsPickDay(anchor, value, o = {}) {
  return new Promise((res) => {
    const today = WD.today(),
      node = document.createElement('div');
    let at = WD.validDay(value) ? value : today; // the day you are at with the arrow keys
    node.className = 'ws-cal';
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-label', 'Pick a date');
    const arrow = (n, name, ic) =>
      `<button type="button" class="ws-ib" data-month="${n}" title="${name}" ` +
      `aria-label="${name}">${wsIc(ic, 15)}</button>`;
    const draw = () => {
      const month = at.slice(0, 8) + '01';
      node.innerHTML =
        `<div class="sb-mh"><b>${esc(wsMonthName(month))}</b>` +
        `${arrow(-1, 'The month before', 'left')}${arrow(1, 'The next month', 'right')}</div>` +
        wsMonthGrid(month, (d, out) => {
          const cls = (out ? ' out' : '') + (d === value ? ' now' : d === today ? ' today' : '');
          return (
            `<button type="button" class="sb-day${cls}" data-day="${d}" ` +
            `tabindex="${d === at ? 0 : -1}" aria-label="${esc(wsDayName(d))}"` +
            `${d === value ? ' aria-current="date"' : ''}>${+d.slice(8)}</button>`
          );
        }) +
        `<div class="ws-calf"><button type="button" class="wsbtn gh" data-day="${today}">Today` +
        `</button>` +
        (o.clear
          ? `<button type="button" class="wsbtn gh" data-none>${esc(o.clear)}</button>`
          : '') +
        `</div>`;
    };
    const go = (d) => {
      at = d;
      draw();
      fl.place();
      node.querySelector('[tabindex="0"]').focus({ preventScroll: true });
    };
    const pick = (v) => {
      res(v);
      fl.close();
    };
    draw();
    const fl = wsFloat(anchor, node, { minW: 236, maxW: 236, onClose: () => res(undefined) });
    node.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.day) pick(b.dataset.day);
      else if (b.dataset.month) {
        const n = b.dataset.month;
        go(WD.addMonths(at, +n));
        node.querySelector(`[data-month="${n}"]`).focus({ preventScroll: true });
      } else pick(null);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') return fl.close();
      const to = {
        ArrowLeft: () => WD.add(at, -1),
        ArrowRight: () => WD.add(at, 1),
        ArrowUp: () => WD.add(at, -7),
        ArrowDown: () => WD.add(at, 7),
        PageUp: () => WD.addMonths(at, -1),
        PageDown: () => WD.addMonths(at, 1),
      }[e.key];
      if (!to) return;
      e.preventDefault();
      go(to());
    });
    node.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  });
}

/* what somebody typed as a time: 9, 930, 9:30, 9.30 → '09:30' ('' when it is not a time) */
function wsReadTime(s) {
  const m = /^(\d{1,2})(?:[:. ]?(\d\d))?$/.exec(s.trim());
  return m && +m[1] < 24 && +(m[2] || 0) < 60 ? WD.p2(m[1]) + ':' + (m[2] || '00') : '';
}
/* A list with every quarter of an hour, and a field to type any other time in → the time, or
   undefined when it was closed. */
function wsPickTime(anchor, value) {
  return new Promise((res) => {
    const node = document.createElement('div');
    let times = [];
    for (let m = 0; m < 1440; m += 15) times.push(wsFmtT(m));
    if (value && !times.includes(value)) times = [...times, value].sort();
    node.className = 'ws-menu ws-times';
    node.innerHTML =
      `<input class="ws-ms" inputmode="numeric" placeholder="Type a time" ` +
      `aria-label="Type a time, for example 9:30">` +
      `<div class="ws-ml" role="menu">` +
      times
        .map(
          (t) =>
            `<button type="button" role="menuitem" class="ws-mi${t === value ? ' on' : ''}" ` +
            `data-t="${t}"><span class="ws-mt">${t}</span>` +
            `${t === value ? wsIc('check', 15, 'ws-ck') : ''}</button>`,
        )
        .join('') +
      `</div>`;
    const input = node.querySelector('input'),
      list = node.querySelector('.ws-ml'),
      rows = [...list.children];
    let at = -1;
    // mark a time and scroll the list to it
    const show = (i, block) => {
      at = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach((r, n) => r.classList.toggle('hl', n === at));
      const top = rows[at].offsetTop;
      if (block || top < list.scrollTop || top + 34 > list.scrollTop + list.clientHeight)
        list.scrollTop = top - list.clientHeight / 2 + 17;
    };
    const pick = (t) => {
      res(t);
      fl.close();
    };
    const fl = wsFloat(anchor, node, { minW: 130, maxW: 130, onClose: () => res(undefined) });
    show(Math.max(0, times.indexOf(value || '09:00')), true);
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-t]');
      if (b) pick(b.dataset.t);
    });
    input.addEventListener('input', () => {
      const t = wsReadTime(input.value);
      if (t) show(times.findLastIndex((x) => x <= t), true);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') return fl.close();
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      if (e.key !== 'Enter') {
        input.value = '';
        show(at + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (!input.value.trim()) pick(times[at]);
      else if (wsReadTime(input.value)) pick(wsReadTime(input.value));
    });
    // on a phone the keyboard would cover the list
    if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  });
}
