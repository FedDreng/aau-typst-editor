/*
 * Survey data inside a project (SVP): the button above the preview that brings
 * the newest survey answers into the report, and puts charts and tables of them
 * into the file you are writing, so the Surveys tab is not needed for that.
 */

const SVP = (function () {
  let items = [],
    pollT = 0,
    busy = false,
    bt = 0,
    fobs = null,
    live = false,
    lastErr = '';
  const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');
  const bEl = () => document.getElementById('svbtn');
  const tz = () => new Date().getTimezoneOffset();
  const fresh = (x) => (!x.found ? 0 : x.now > x.had ? x.now - x.had : x.now < x.had ? 1 : 0);
  const total = () => items.reduce((a, x) => a + fresh(x), 0);
  function paint() {
    const b = bEl();
    if (!b) return;
    const show = live && !!proj && !proj.ws && proj.canEdit && items.length > 0;
    b.hidden = !show;
    if (!show) return;
    const n = total();
    b.classList.toggle('stale', n > 0);
    const bb = b.querySelector('b');
    if (bb) {
      bb.textContent = n > 99 ? '99+' : String(n);
      bb.hidden = !n;
    }
    const lost = items.filter((x) => !x.found).length;
    b.title = n
      ? plural(n, 'new survey answer') + '. Click to bring them into your report.'
      : items.some((x) => x.found)
        ? 'Survey data: add charts and tables of it to your report, or reload it.'
        : lost
          ? 'This project has survey data from a workspace you cannot open.'
          : 'Survey data';
  }
  async function load() {
    if (!live || !proj || proj.ws || !proj.canEdit || busy) return;
    busy = true;
    const id = proj.id;
    try {
      const r = await api('GET', 'svsync/' + encodeURIComponent(proj.code));
      if (!proj || proj.id !== id) return;
      items = r.items || [];
      lastErr = '';
    } catch (e) {
      lastErr = (e && e.message) || '';
    } finally {
      busy = false;
    }
    paint();
  }
  async function sync(sid) {
    if (!proj || !proj.canEdit) return;
    try {
      const r = await api('POST', 'svsync/' + encodeURIComponent(proj.code), {
        sid: sid || undefined,
        tz: tz(),
      });
      const ok = (r.results || []).filter((x) => x.ok),
        bad = (r.results || []).filter((x) => !x.ok);
      if (ok.length === 1) toast('Updated ' + ok[0].file + ': ' + plural(ok[0].n, 'answer'));
      else if (ok.length) toast('Updated ' + plural(ok.length, 'survey file') + '.');
      if (bad.length) toast(bad[0].why || 'Some survey data could not be updated');
      if (!ok.length && !bad.length) toast('There is no survey data in this project yet.');
    } catch (e) {
      toast(e.message || 'Could not reload the survey data');
    }
    await load();
  }
  // The data files in the project, read from the files themselves (also the ones from a workspace
  // you cannot open: their data is here all the same): [{file, title, mod, path, qs}]
  function dataFiles() {
    const out = [];
    if (!files) return out;
    files.forEach((t, n) => {
      if (!/\.typ$/i.test(n)) return;
      const text = t.toString(),
        qs = SVL.dataQuestions(text),
        im = qs && SVL.dataImport(text);
      if (!qs || !im) return;
      const it = items.find((x) => x.file === n);
      // the name comes from the file name, which no other data file in the project has (older
      // files can suggest the same name for two surveys)
      out.push({
        file: n,
        title: (it && it.title) || n,
        mod: SVL.modOfFile(n),
        qs,
        // files written before charts() was added need reloading for it
        charts: /^#let charts\(/m.test(text),
      });
    });
    return out;
  }
  // Puts `code` into the open file at the cursor, and the line that loads the data file at the top
  // of the file when it is not there yet.
  function insertInto(d, code) {
    if (!view || !active || !/\.typ$/i.test(active) || !files.has(active)) {
      toast('Open the .typ file where it should go, put the cursor there, and try again');
      return;
    }
    const st = view.state,
      text = st.doc.toString(),
      esc = (x) => x.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
    // The name the file already loads this data file under (whatever it is), so a second
    // piece uses it instead of loading the file again.
    const had = new RegExp('#import\\s+"/?' + esc(d.file) + '"\\s+as\\s+([\\w-]+)').exec(text);
    let mod = had ? had[1] : d.mod;
    // a new name must not be one the file already uses for another import (the second would
    // hide the first)
    if (!had) {
      const taken = (m) =>
        new RegExp('#import\\s+"[^"]*"\\s+as\\s+' + esc(m) + '(?![\\w-])').test(text);
      for (let i = 2; taken(mod); i++) mod = d.mod + '-' + i;
    }
    if (mod !== d.mod)
      code = code.replace(new RegExp('(?<![\\w-])' + esc(d.mod) + '\\.', 'g'), mod + '.');
    const loaded = !!had;
    const ln = st.doc.lineAt(st.selection.main.head),
      empty = !ln.text.trim(),
      at = empty
        ? { from: ln.from, to: ln.to, insert: code }
        : { from: ln.to, insert: '\n\n' + code };
    const changes = [at];
    if (!loaded) changes.unshift({ from: 0, insert: '#import "/' + d.file + '" as ' + mod + '\n' });
    view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' });
    view.focus();
    toast(loaded ? 'Added' : 'Added, with the line that loads ' + d.file + ' at the top');
  }
  // The dialog that puts a piece of one survey into the report: the whole survey at the top, then
  // each question with its own buttons. Clicking one puts it in. → the code, or null.
  const SVA_IC = {
    charts:
      '<rect x="3.5" y="4" width="7.5" height="7" rx="1.5"/><rect x="13" y="4" width="7.5" ' +
      'height="7" rx="1.5"/><path d="M5.5 20v-3.5M8.5 20v-6M15 20v-4.5M18.5 20v-7"/>',
    bars: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>',
    fig:
      '<rect x="4" y="3.5" width="16" height="12" rx="2"/><path d="M8 12.5v-3M12 12.5V7M16 ' +
      '12.5v-4.5M7 19.5h10"/>',
    table:
      '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M10 ' +
      '9.5v10"/>',
    count: '<path d="M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h16M3.5 15h16"/>',
    stats: '<path d="M4 18c3.5 0 4.5-12 8-12s4.5 12 8 12M12 5v14"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
    all: '<path d="M4 5.5h16M4 10h16M4 14.5h16M4 19h10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  };
  const svaIc = (k) =>
    `<svg viewBox="0 0 24 24" aria-hidden="true">${SVA_IC[k] || SVA_IC.list}</svg>`;
  const SVA_TYPE = {
    short: 'Short answer',
    long: 'Long answer',
    choice: 'One choice',
    multi: 'Several choices',
    drop: 'Dropdown',
    scale: 'Scale',
    number: 'Number',
    date: 'Date',
    file: 'File',
  };
  // the icon of a question's piece, from its kind (SVL.snippets)
  const svaKind = { bars: 'bars', fig: 'fig', table: 'table', stats: 'stats', other: 'list' };
  // a short name for a piece on its button (the full one is its tooltip)
  const svaShort = {
    bars: 'Bar chart',
    fig: 'Figure with caption',
    table: 'Table',
    stats: 'Mean and spread',
    other: '“Other” answers',
    answers: 'First five',
    all: 'All answers',
  };
  function addDialog(d) {
    const m = d.mod,
      whole = [
        ['charts', '#' + m + '.charts()', 'Charts of every question', 'Two side by side'],
        ['table', '#' + m + '.overview()', 'Overview table', 'Every question at a glance'],
        ['count', '#' + m + '.count', 'Number of responses', 'A number in the text'],
        ['all', '#' + m + '.data-table()', 'Every response', 'A table for an appendix'],
      ],
      qs = d.qs.map((q) => ({ q, sn: SVL.snippets(q, q.key, m) })).filter((x) => x.sn.length);
    const codes = [];
    const opt = (code) => (codes.push(code), codes.length - 1);
    return modal((c, done) => {
      c.classList.add('sva');
      c.innerHTML =
        `<div class="sva-head"><span class="sva-ic">${wsIc('surveys', 18)}</span><div>` +
        `<b>Add to the report</b><span class="sva-sub">${esc(d.title)}</span></div>` +
        `<button class="ib sva-x" data-r="x" title="Close" aria-label="Close">` +
        `${wsIc('x', 16)}</button></div>` +
        `<p class="sva-where">It goes below the line with the cursor in ` +
        `<code>${esc(active || 'the open file')}</code>.</p>` +
        `<div class="sva-body"><h4>The whole survey</h4><div class="sva-cards">` +
        whole
          .map(
            ([ic, code, t, sub]) =>
              `<button class="sva-card" data-o="${opt(code)}"><span class="sva-ci">` +
              `${svaIc(ic)}</span><span><b>${esc(t)}</b><small>${esc(sub)}</small></span>` +
              `</button>`,
          )
          .join('') +
        `</div>` +
        (qs.length
          ? `<div class="sva-qh"><h4>One question</h4>` +
            (qs.length > 5
              ? `<input type="search" class="sva-find" placeholder="Find a question" ` +
                `aria-label="Find a question">`
              : '') +
            `</div><ol class="sva-qs">` +
            qs
              .map(
                ({ q, sn }, i) =>
                  `<li data-find="${esc((q.title + ' ' + q.key).toLowerCase())}">` +
                  `<div class="sva-qt"><span class="sva-n">${i + 1}</span>` +
                  `<span class="sva-tt">${esc(q.title || q.key)}</span>` +
                  `<span class="sva-ty">${esc(SVA_TYPE[q.type] || q.type)}</span></div>` +
                  `<div class="sva-ops">` +
                  sn
                    .map(
                      (x) =>
                        `<button class="sva-op" data-o="${opt(x.code)}" title="${esc(x.t)}">` +
                        `${svaIc(svaKind[x.k] || 'list')}${esc(svaShort[x.k] || x.t)}</button>`,
                    )
                    .join('') +
                  `</div></li>`,
              )
              .join('') +
            `</ol><p class="sva-none" hidden>No question matches.</p>`
          : '') +
        `</div><div class="sva-code"><span>Adds</span><code>Point at a choice to see ` +
        `its code</code></div>`;
      const show = c.querySelector('.sva-code code');
      const peek = (e) => {
        const b = e.target.closest && e.target.closest('[data-o]');
        if (b) show.textContent = codes[+b.dataset.o].replace(/\s*\n\s*/g, ' ');
      };
      c.addEventListener('mouseover', peek);
      c.addEventListener('focusin', peek);
      c.addEventListener('click', (e) => {
        const b = e.target.closest('[data-o]');
        if (b) done(codes[+b.dataset.o]);
        else if (e.target.closest('[data-r=x]')) done(null);
      });
      const f = c.querySelector('.sva-find');
      if (f)
        f.addEventListener('input', () => {
          const w = f.value.trim().toLowerCase();
          let any = false;
          c.querySelectorAll('.sva-qs li').forEach((li) => {
            const on = !w || li.dataset.find.includes(w);
            li.hidden = !on;
            any = any || on;
          });
          c.querySelector('.sva-none').hidden = any;
        });
      c.querySelector('.sva-card').focus();
    });
  }
  async function addMenu(d) {
    const v = await addDialog(d);
    if (!v) return;
    if (/\.charts\(\)$/.test(v) && !d.charts) {
      // an older data file: reload it first, which writes the newest helpers into it
      const it = items.find((x) => x.file === d.file);
      if (!it || !it.found) {
        toast(
          'This survey file is older than the charts command. Someone with access to the ' +
            'survey has to reload its data first.',
        );
        return;
      }
      await sync(it.sid);
      const t = files.get(d.file);
      if (!t || !/^#let charts\(/m.test(t.toString())) return;
    }
    insertInto(d, v);
  }
  // The survey button's dialog: each survey in the project with how many answers it has and
  // what is new, a button to add it to the report and one to reload its data.
  // → 'add:<file>', 'sync:<survey id>', '*' (reload all) or null
  function mainDialog(found, ds) {
    return modal((c, done) => {
      c.classList.add('sva', 'svm');
      c.innerHTML =
        `<div class="sva-head"><span class="sva-ic">${wsIc('surveys', 18)}</span><div>` +
        `<b>Surveys in this project</b><span class="sva-sub">` +
        `${plural(items.length, 'survey')}, loaded as data files</span></div>` +
        `<button class="ib sva-x" data-r="x" title="Close" aria-label="Close">` +
        `${wsIc('x', 16)}</button></div>` +
        `<div class="sva-body"><ul class="svm-list">` +
        items
          .map((x) => {
            const n = fresh(x),
              can = ds.some((d) => d.file === x.file),
              state = !x.found
                ? `<span class="svm-st lock">${svaIc('lock')}No access</span>`
                : n
                  ? `<span class="svm-st new">${plural(n, 'new answer')}</span>`
                  : `<span class="svm-st ok">${svaIc('check')}Up to date</span>`;
            return (
              `<li><div class="svm-top"><b>${esc(x.title || x.file)}</b>${state}</div>` +
              `<div class="svm-meta">` +
              (x.found ? `${plural(x.had || 0, 'response')} in the file · ` : '') +
              `<code>${esc(x.file)}</code>` +
              (x.where ? ` · ${esc(x.where)}` : '') +
              `</div>` +
              (x.found
                ? ''
                : `<p class="svm-note">It belongs to a home page or team workspace you are ` +
                  `not part of, so it cannot be reloaded from here.</p>`) +
              `<div class="svm-acts">` +
              (can
                ? `<button class="svm-btn primary" data-v="add:${esc(x.file)}">` +
                  `${svaIc('plus')}Add to the report…</button>`
                : '') +
              (x.found
                ? `<button class="svm-btn" data-v="sync:${esc(x.sid)}">` +
                  `${svaIc('reload')}${n ? 'Get the new answers' : 'Reload data'}</button>`
                : '') +
              `</div></li>`
            );
          })
          .join('') +
        `</ul></div>` +
        (found.length > 1
          ? `<div class="svm-foot"><button class="svm-btn" data-v="*">${svaIc('reload')}` +
            `Reload all (${found.length})</button></div>`
          : '');
      c.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) done(b.dataset.v);
        else if (e.target.closest('[data-r=x]')) done(null);
      });
      const first = c.querySelector('.svm-btn');
      if (first) first.focus();
    });
  }
  async function click() {
    if (!proj || !proj.canEdit) return;
    await load();
    const found = items.filter((x) => x.found),
      ds = dataFiles();
    if (!items.length && !ds.length) return;
    const v = await mainDialog(found, ds);
    if (!v) return;
    if (v === '*') return sync();
    if (v.startsWith('add:')) {
      const d = ds.find((y) => y.file === v.slice(4));
      if (d) addMenu(d);
      return;
    }
    const x = items.find((y) => 'sync:' + y.sid === v);
    if (x && !x.found)
      toast(
        'That survey belongs to a home page or team workspace you are not part of, ' +
          'so it cannot be reloaded from here.',
      );
    else if (x) sync(x.sid);
  }
  function open() {
    live = true;
    items = [];
    paint();
    clearInterval(pollT);
    pollT = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    if (fobs) {
      try {
        fobs[0].unobserve(fobs[1]);
      } catch {}
      fobs = null;
    }
    if (files) {
      const f = () => {
        clearTimeout(bt);
        bt = setTimeout(load, 1500);
      };
      files.observe(f);
      fobs = [files, f];
    }
    setTimeout(load, 500);
  }
  function close() {
    live = false;
    clearInterval(pollT);
    pollT = 0;
    clearTimeout(bt);
    if (fobs) {
      try {
        fobs[0].unobserve(fobs[1]);
      } catch {}
      fobs = null;
    }
    items = [];
    const b = bEl();
    if (b) b.hidden = true;
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  const b = bEl();
  if (b)
    b.addEventListener('click', () => {
      click().catch((e) => toast((e && e.message) || 'Something went wrong'));
    });
  return { open, close, load, sync };
})();
