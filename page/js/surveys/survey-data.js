/*
 * Survey data inside a project (SVP): the button above the preview that brings
 * the newest survey answers into the report.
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
        ? 'The survey data in your report is up to date. Click to reload it anyway.'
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
  async function click() {
    if (!proj || !proj.canEdit) return;
    await load();
    const found = items.filter((x) => x.found);
    if (items.length === 1 && found.length === 1) {
      await sync(found[0].sid);
      return;
    }
    if (!items.length) return;
    const menu = [];
    if (found.length > 1)
      menu.push({ v: '*', t: 'Reload all (' + found.length + ')', ic: 'refresh' }, { sep: 1 });
    for (const x of items) {
      const n = fresh(x);
      menu.push({
        v: x.sid,
        t: x.title || x.file,
        sub: x.found
          ? (n ? plural(n, 'new answer') + ' · ' : 'Up to date · ') +
            x.file +
            (x.where ? ' · ' + x.where : '')
          : x.file + ' · from a workspace you cannot open',
        ic: x.found ? 'refresh' : 'lock',
      });
    }
    const v = await wsMenu(bEl(), menu, { w: 340, right: true });
    if (!v) return;
    if (v === '*') sync();
    else {
      const x = items.find((y) => y.sid === v);
      if (x && !x.found)
        toast(
          'That survey belongs to a home page or team workspace you are not part of, ' +
            'so it cannot be reloaded from here.',
        );
      else sync(v);
    }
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
