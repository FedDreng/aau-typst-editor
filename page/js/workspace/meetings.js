/*
 * The meeting log (WSMT): the agenda of every meeting in the calendar and what
 * was said, in one list (Calendar, Meetings), and in one file of a project that
 * keeps itself up to date.
 *
 * The notes are part of the event (see server/meeting-log.js, which makes the
 * file): `desc` is the agenda and `log` what was said. A meeting that repeats
 * has them for each day: `ag:2026-01-12` and `log:2026-01-12`. A day without an
 * agenda of its own shows the one in `desc`.
 */
const WSMT = (function () {
  const has = (s) => !!String(s || '').trim(),
    dated = (k) => /^(ag|log):/.test(k),
    repeats = (it) => !!(it.rr && it.rr.f),
    isMeeting = (it) =>
      it.k === 'ev' && (it.ek === 'meeting' || days(it).length > 0 || has(it.log));
  // the days of a repeating meeting that have notes of their own
  const days = (it) => [
    ...new Set(
      Object.keys(it)
        .filter((k) => dated(k) && has(it[k]))
        .map((k) => k.replace(/^\w+:/, '')),
    ),
  ];
  // where the agenda and the notes of a day are kept
  const keys = (day) => (day ? { ag: 'ag:' + day, log: 'log:' + day } : { ag: 'desc', log: 'log' });
  const agenda = (it, day) => (day && it['ag:' + day] != null ? it['ag:' + day] : it.desc) || '';
  const log = (it, day) => it[keys(day).log] || '';
  // everything written in it, for the search
  const words = (it) =>
    Object.keys(it)
      .filter((k) => k === 'log' || dated(k))
      .map((k) => it[k])
      .join(' ');

  /* ---- days of a repeating meeting ---- */
  const times = (it, a, b) =>
    WSL.occurrences([it], a, b)
      .filter((e) => e.rid)
      .map((e) => e.rid)
      .sort();
  // the time to show when nobody said which: the next one, else the last
  function near(it) {
    if (!repeats(it)) return null;
    const t = WD.today();
    return (
      times(it, t, WD.add(t, 400))[0] ||
      times(it, WD.add(t, -400), t).pop() ||
      WD.day(it.start)
    );
  }
  // the time before (-1) or after (1) a day
  function step(it, day, n) {
    const a = WD.add(day, n > 0 ? 1 : -400),
      b = WD.add(day, n > 0 ? 400 : -1),
      L = [...new Set([...times(it, a, b), ...days(it).filter((d) => d >= a && d <= b)])].sort();
    return n > 0 ? L[0] : L[L.length - 1];
  }

  /* ---- keeping the notes with their meeting when it changes ---- */
  // one day of a series becomes an event of its own (`cp`); gives what the series loses
  function split(it, day, cp) {
    for (const k of Object.keys(cp)) if (dated(k)) delete cp[k];
    cp.desc = agenda(it, day);
    cp.log = log(it, day);
    return { ['ag:' + day]: null, ['log:' + day]: null };
  }
  // the series moves by some days: so do the notes for the days to come
  function shift(it, n) {
    const p = {};
    const L = Object.keys(it).filter((k) => dated(k) && k.replace(/^\w+:/, '') >= WD.today());
    if (n) L.forEach((k) => (p[k] = null));
    if (n) L.forEach((k) => (p[k.replace(/:.*/, ':') + WD.add(k.replace(/^\w+:/, ''), n)] = it[k]));
    return p;
  }
  // it starts or stops repeating: the notes move to, or back from, its first day
  function repeat(it, on) {
    const d = WD.day(it.start);
    if (on && !repeats(it) && has(it.log)) return { ['log:' + d]: it.log, log: null };
    if (!on && has(it['log:' + d]))
      return { log: it['log:' + d], ['log:' + d]: null, desc: agenda(it, d), ['ag:' + d]: null };
    return {};
  }
  // a copy of an event starts without notes
  function blank(cp) {
    for (const k of Object.keys(cp)) if (k === 'log' || dated(k)) delete cp[k];
    return cp;
  }

  /* ---- the list ---- */
  function list() {
    const t = WD.today(),
      out = [];
    for (const it of WSD.items()) {
      if (it.k !== 'ev' || !isMeeting(it) || !WS.pass(it)) continue;
      const own = new Set(days(it));
      if (!repeats(it)) out.push({ it, day: WD.day(it.start), rid: null });
      else {
        // (the last two weeks too, for what still has to be written down)
        const next = times(it, t, WD.add(t, 400))[0];
        if (next) own.add(next);
        times(it, WD.add(t, -14), WD.add(t, -1)).forEach((d) => own.add(d));
      }
      own.forEach((d) => out.push({ it, day: d, rid: d }));
    }
    const at = (m) => m.day + (WD.time(m.it.start) || '') + m.it.id;
    out.sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
    return { next: out.filter((m) => m.day >= t).reverse(), past: out.filter((m) => m.day < t) };
  }
  const when = (it) => {
    const a = it.allday ? '' : WD.time(it.start),
      b = it.allday ? '' : WD.time(it.end);
    return a && b && a !== b ? a + '–' + b : a || '';
  };
  const dayName = (d) =>
    wsFmtD(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  function card({ it, day, rid }) {
    const ag = agenda(it, rid),
      lg = log(it, rid),
      later = day > WD.today(),
      part = (name, text) =>
        has(text) ? `<h5>${name}</h5><div class="cv-tx">${wsMd(text)}</div>` : '';
    return (
      `<article class="mt-c ws-tone" style="${wsTone(wsHue(it))}" data-id="${esc(it.id)}" ` +
      `data-day="${esc(rid || '')}">` +
      `<button type="button" class="mt-h" data-mt="open"><b>${esc(it.title || '(untitled)')}</b>` +
      `<small>${esc([dayName(day), when(it), it.loc].filter(Boolean).join(' · '))}</small>` +
      `</button>` +
      part('Agenda', ag) +
      part('What was said', lg) +
      (has(lg)
        ? ''
        : `<p class="mt-no">${later ? '' : 'Nothing written down yet. '}` +
          (WS.canEdit()
            ? `<button type="button" class="ws-lnk" data-mt="open">` +
              (later ? (has(ag) ? 'Change the agenda' : 'Write the agenda') : 'Write it') +
              `</button>`
            : '') +
          `</p>`) +
      `</article>`
    );
  }
  function html() {
    const { next, past } = list(),
      can = WS.canEdit(),
      to = WSD.cfg().mlog,
      any = next.length || past.length;
    const top = to
      ? `<span>All of it is also in the project <button type="button" class="ws-lnk" ` +
        `data-mt="proj">${esc(to.n)}</button>, and stays up to date there.</span>` +
        (can ? `<button type="button" class="wsbtn" data-mt="more">Change</button>` : '')
      : `<span>Get every meeting in one document, for example for the appendix of your report.` +
        `</span>` +
        (can
          ? `<button type="button" class="wsbtn" data-mt="put">Put it in a project</button>`
          : '');
    return (
      `<div class="mt">` +
      (any || to ? `<div class="mt-top">${wsIc('docs', 18)}${top}</div>` : '') +
      (any
        ? (next.length ? `<h3>Coming up</h3>${next.map(card).join('')}` : '') +
          (past.length ? `<h3>Earlier</h3>${past.map(card).join('')}` : '')
        : `<div class="ws-empty2">${wsIc('event', 28)}<b>` +
          (WS.filterActive() ? 'No meeting matches' : 'No meetings yet') +
          `</b><p>Plan a meeting with your supervisor or your group: write the agenda before, ` +
          `and what was said after. They all come together here.</p>` +
          (can
            ? `<button type="button" class="wsbtn pri" data-mt="new">New meeting</button>`
            : '') +
          `</div>`) +
      `</div>`
    );
  }

  /* ---- the file in a project ---- */
  const said = () => `#include "meeting-log.typ"`;
  async function send(ws, to, quiet) {
    try {
      return await api('POST', 'meetings/' + ws, { to });
    } catch (x) {
      if (!quiet) toast(x.message);
      return null;
    }
  }
  async function choose(btn) {
    await wsDashLoad();
    const L = wsProjects() || [],
      now = WSD.cfg().mlog,
      v = await wsMenu(
        btn,
        [
          { v: '+', t: 'A new project', sub: 'Called “Meeting log”', ic: 'plus' },
          ...(L.length ? [{ hdr: 1, t: 'Or in' }] : []),
          ...L.map((p) => ({
            v: p.code,
            t: p.title || 'Untitled',
            ic: 'docs',
            on: !!now && codeIs(p, now.c),
          })),
        ],
        { w: 280, right: true, search: L.length > 6 },
      );
    if (!v) return;
    const ws = proj.code;
    let code = v;
    if (v === '+')
      try {
        code = (await api('POST', 'doc', { title: 'Meeting log', team: proj.team || null })).code;
      } catch (x) {
        return toast(x.message);
      }
    const r = await send(ws, code);
    if (!r || !proj || proj.code !== ws) return;
    WSD.setCfg({ mlog: { c: code, n: r.title } });
    toast(
      v === '+'
        ? 'The project “Meeting log” is made'
        : `It is in ${r.title}. To print it, write ${said()} in the report`,
    );
  }
  async function more(btn) {
    const to = WSD.cfg().mlog,
      v = await wsMenu(
        btn,
        [
          { v: 'now', t: 'Update it now', ic: 'repeat' },
          { v: 'copy', t: 'Copy the line for a report', sub: said(), ic: 'copy' },
          { v: 'other', t: 'Use another project…', ic: 'docs' },
          { v: 'stop', t: 'Stop updating it', sub: 'The file stays in the project', ic: 'x' },
        ],
        { w: 280, right: true },
      );
    if (v === 'now') {
      const r = await send(proj.code, to.c);
      if (r) toast(r.changed ? 'Updated' : 'It is up to date');
    } else if (v === 'copy') {
      try {
        await navigator.clipboard.writeText(said());
        toast('Copied');
      } catch {
        toast(said());
      }
    } else if (v === 'other') choose(btn);
    else if (v === 'stop') WSD.setCfg({ mlog: undefined });
  }
  // Somebody changed a meeting: the one who did it has the file written again a little later. It is
  // always made from all meetings, so a time that was missed is made up for by the next.
  const later = wsDeb((ws, to) => send(ws, to, true), 4000);
  const refresh = () => {
    const to = WSD.cfg().mlog;
    if (to && proj && WS.canEdit()) later(proj.code, to.c);
  };
  WSD.on((ch) => {
    if (!ch.items || ch.origin !== 'me') return;
    // (an event that is gone was perhaps a meeting)
    for (const id of ch.items) if (!WSD.item(id) || isMeeting(WSD.item(id))) return refresh();
  });

  const make = () =>
    wsItemDialog(null, {
      ...{ k: 'ev', ek: 'meeting', title: '' },
      ...{ start: WD.today() + 'T10:00', end: WD.today() + 'T11:00' },
    });
  // a click in the list
  function click(e) {
    const b = e.target.closest('[data-mt]');
    if (!b) return false;
    const a = b.dataset.mt,
      c = b.closest('.mt-c');
    if (a === 'open') wsItemDialog(c.dataset.id, { day: c.dataset.day || null });
    else if (a === 'new') make();
    else if (a === 'put') choose(b);
    else if (a === 'more') more(b);
    else if (a === 'proj') openProject(WSD.cfg().mlog.c).catch((x) => toast(x.message));
    return true;
  }

  /* ---- an item of the notes becomes a task ---- */
  // (without the items below it)
  const itemText = (li) => {
    const cp = li.cloneNode(true);
    cp.querySelectorAll('ul,ol,button').forEach((x) => x.remove());
    return cp.textContent.trim().slice(0, 200);
  };
  const taskOf = (id, title) =>
    WSD.items().find((x) => x.k === 'task' && x.from === id && x.title === title);
  function taskButtons(box, id) {
    for (const li of box.querySelectorAll('li')) {
      const title = itemText(li);
      if (!title) continue;
      const b = document.createElement('button'),
        there = taskOf(id, title);
      b.type = 'button';
      b.className = 'mt-task' + (there ? ' on' : '');
      b.dataset.a = 'totask';
      b.innerHTML = there ? `${wsIc('check', 12)}Task` : `${wsIc('plus', 12)}Task`;
      b.title = there ? 'Open the task' : 'Make a task of this';
      li.insertBefore(b, li.querySelector(':scope > ul,:scope > ol'));
    }
  }
  return {
    ...{ agenda, blank, click, dayName, html, isMeeting, itemText, keys, log, make, near },
    ...{ refresh, repeat, repeats, shift, split, step, taskButtons, taskOf, words },
  };
})();
