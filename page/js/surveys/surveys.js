/*
 * Surveys (WSV): build a form, share one link, watch the answers arrive, and
 * drop the numbers into the report.
 */

const SVL = SVLIB;
Object.assign(WSI, {
  refresh:
    '<path d="M19.5 11A7.5 7.5 0 0 0 6.2 6.6L4.5 8.5M4.5 4v4.5H9M4.5 13a7.5 7.5 0 0 0 13.3 4.4l1.7-1.9M19.5 ' +
    '20v-4.5H15"/>',
  grip:
    '<circle cx="9" cy="6.5" r="1.2"/><circle cx="15" cy="6.5" r="1.2"/>' +
    '<circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/>' +
    '<circle cx="9" cy="17.5" r="1.2"/><circle cx="15" cy="17.5" r="1.2"/>',
  chart: '<path d="M4 4v16h16M8.5 16v-4M13 16V7.5M17.5 16v-6.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  up: '<path d="m6 14.5 6-6 6 6"/>',
  eye:
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/>' +
    '<circle cx="12" cy="12" r="2.8"/>',
  qshort: '<path d="M4 12h16"/>',
  qlong: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  qchoice: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/>',
  qmulti: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>',
  qdrop: '<rect x="3.5" y="6" width="17" height="12" rx="2.4"/><path d="m9 11.5 3 3 3-3"/>',
  qscale:
    '<path d="M4 12h16"/><circle cx="6.5" cy="12" r="1.8"/>' +
    '<circle cx="12" cy="12" r="1.8"/><circle cx="17.5" cy="12" r="1.8"/>',
  qnum: '<path d="M9 4 7.5 20M16.5 4 15 20M4.5 9h15.5M4 15h15.5"/>',
  qdate:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  qsect: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
  qfile:
    '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/>' +
    '<path d="M14 3.5v5h5M9 13h6M9 16.5h4"/>',
});
const WSV = (function () {
  const LIM = SVL.LIM,
    TN = SVL.TYPE_NAMES;
  const TI = {
    short: 'qshort',
    long: 'qlong',
    choice: 'qchoice',
    multi: 'qmulti',
    drop: 'qdrop',
    scale: 'qscale',
    number: 'qnum',
    date: 'qdate',
    file: 'qfile',
    section: 'qsect',
  };
  const TD = {
    short: 'One line of text',
    long: 'A longer written answer',
    choice: 'Pick one option',
    multi: 'Pick as many as apply',
    drop: 'Pick one from a dropdown list',
    scale: 'Rate on a scale, like 1 to 5',
    number: 'A number',
    date: 'A date',
    file: 'People drop in a text file, like a game log (up to 2 MB)',
    section: 'A heading with some text, no answer',
  };
  const PICK = new Set(['choice', 'multi', 'drop']);
  const SUBS = [
    ['questions', 'Questions'],
    ['answers', 'Answers'],
    ['share', 'Share and settings'],
    ['report', 'In your report'],
  ];
  let host = null,
    sel = null,
    sub = 'questions',
    actQ = null,
    list = null,
    listErr = '',
    loadingList = false,
    want = null,
    drag = null,
    pollT = 0,
    alive = 0;
  const R = new Map(); // survey id -> {rows,at,loading,err,mode,page,all:{}}
  const pend = new Map(); // typing is saved a moment after the last key
  const later = (key, fn, ms) => {
    const p = pend.get(key);
    if (p) clearTimeout(p.t);
    pend.set(key, {
      fn,
      t: setTimeout(() => {
        pend.delete(key);
        try {
          fn();
        } catch (e) {
          console.error(e);
        }
      }, ms || 220),
    });
  };
  const flush = () => {
    for (const [k, p] of [...pend]) {
      clearTimeout(p.t);
      pend.delete(k);
      try {
        p.fn();
      } catch (e) {
        console.error(e);
      }
    }
  };
  const enc = encodeURIComponent,
    p2 = (n) => String(n).padStart(2, '0');
  const lt = (t) => {
    const d = new Date(t);
    return (
      d.getFullYear() +
      '-' +
      p2(d.getMonth() + 1) +
      '-' +
      p2(d.getDate()) +
      ' ' +
      p2(d.getHours()) +
      ':' +
      p2(d.getMinutes())
    );
  };
  function ago(t) {
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    if (s < 86400 * 14) return Math.round(s / 86400) + ' days ago';
    return lt(t).slice(0, 10);
  }
  const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');
  const svs = () => WSD.svs();
  const svOf = (id) => {
    const r = WSD.sv(id);
    return r ? SVL.cleanSv(r, id) : null;
  };
  const qsOf = (id) => SVL.questionsOf(id, WSD.svQs(id));
  const info = (id) => (list && list.surveys && list.surveys[id]) || null;
  const urlOf = (id) => {
    const i = info(id);
    return i && i.on && i.path ? (list.base || location.origin) + i.path : '';
  };
  const resp = (id) => {
    let r = R.get(id);
    if (!r) {
      r = { rows: null, at: 0, loading: false, err: '', mode: 'summary', page: 0, all: {} };
      R.set(id, r);
    }
    return r;
  };
  const svApi = (method, path, body, raw) =>
    api(method, 'sv/' + enc(proj.code) + (path ? '/' + path : ''), body, raw);
  const mod = (sv) => SVL.modName(sv);
  const hueStyle = (h) => (h >= 0 ? '--h:' + h + ';--s:72%' : '--h:220;--s:7%');
  /* ---------- the data files in projects (the server writes them, so it works for any project you
     can edit) ---------- */
  const tzMin = () => new Date().getTimezoneOffset();
  const linksOf = (sid) => {
    const r = R.get(sid);
    return r && r.links ? r.links : null;
  };
  async function pushTo(sid, code) {
    const x = await svApi('POST', '', { action: 'push', sid, project: code, tz: tzMin() });
    const r = resp(sid);
    r.links = x.links || r.links;
    if (list && x.info) list.surveys = Object.assign({}, list.surveys, { [sid]: x.info });
    return x.result;
  }
  async function reloadLink(sid, code) {
    try {
      const r = await pushTo(sid, code);
      toast(
        (r.created ? 'Added ' + r.file + ' to ' : 'Updated ' + r.file + ' in ') +
          r.project +
          ' (' +
          plural(r.n, 'answer') +
          ')',
      );
      if (sel === sid && sub === 'report') paintReport();
    } catch (e) {
      toast(e.message || 'Could not reload the survey data');
    }
  }
  async function reloadEverywhere(sid) {
    try {
      const x = await svApi('POST', '', { action: 'reloadall', sid, tz: tzMin() });
      const r = resp(sid);
      r.links = x.links || r.links;
      const ok = (x.results || []).filter((y) => y.ok);
      toast(ok.length ? 'Updated ' + plural(ok.length, 'project') : 'Nothing to update');
      if (sel === sid && sub === 'report') paintReport();
    } catch (e) {
      toast(e.message || 'Could not reload the survey data');
    }
  }
  // Takes the survey out of a project: the server deletes its data file there.
  async function removeFrom(sid, code) {
    const l = (linksOf(sid) || []).find((x) => x.code === code);
    if (!l) return;
    const ok = await askConfirm(
      'Remove the survey from ' + (l.title || 'this project') + '?',
      l.file +
        ' is deleted from the project, for everyone in it. If the report uses it ' +
        '(#import "/' +
        l.file +
        '"), take those lines out too, or the report shows an error. You can add the ' +
        'survey again at any time.',
      { ok: 'Remove', danger: true },
    );
    if (!ok) return;
    try {
      const x = await svApi('POST', '', { action: 'unlink', sid, project: code });
      const r = resp(sid);
      r.links = x.links || r.links;
      toast('Removed ' + l.file + ' from ' + (x.result.project || 'the project'));
      if (sel === sid && sub === 'report') paintReport();
    } catch (e) {
      toast(e.message || 'Could not remove the survey');
    }
  }
  async function addToProject(sid, anchor) {
    wsDashLoad();
    const pl = wsProjects() || [],
      have = new Set((linksOf(sid) || []).map((l) => l.code));
    const left = pl.filter((p) => !have.has(p.code));
    if (!left.length) {
      toast(
        pl.length
          ? 'It is in every project here already'
          : 'There are no projects here yet. Make a project first.',
      );
      return;
    }
    const v = await wsMenu(
      anchor,
      left.map((p) => ({ v: p.code, t: p.title || 'Untitled', ic: 'docs' })),
      { w: 280, search: left.length > 7 },
    );
    if (!v) return;
    await reloadLink(sid, v);
  }

  /* ---------- the consent form: a PDF of one of your projects, made here in the browser with the
     same compiler as the editor, and kept on the server with the survey ---------- */
  const setConsent = (sid, c) => {
    const i = info(sid);
    if (i)
      list.surveys = Object.assign({}, list.surveys, {
        [sid]: Object.assign({}, i, { consent: c }),
      });
    if (sel === sid) paintBody();
  };
  async function consentPdf(code) {
    if (!ready || !window.$typst)
      throw new Error('The compiler is still loading. Try again in a moment.');
    const src = await svApi('POST', '', { action: 'consentsrc', sid: sel, project: code });
    const names = Object.keys(src.files || {}),
      typ = names.filter((n) => /\.typ$/i.test(n));
    const main = typ.includes(src.main) ? src.main : typ.includes('main.typ') ? 'main.typ' : typ[0];
    if (!main) throw new Error('That project has no .typ file');
    await warmP.catch(() => {});
    // the pictures first, so the compiler is not kept waiting for downloads
    const pics = [];
    for (const n of src.assets || []) {
      try {
        const b = await api('GET', `asset/${enc(code)}/${encodeURIComponent(n)}`, null, 'bin');
        pics.push([n, new Uint8Array(b)]);
      } catch {}
    }
    // then the PDF, in its own turn with the compiler (see withTypst)
    const pdf = await withTypst(async () => {
      try {
        typstForget(); // the editor's next compile hands over all its files again
        await $typst.resetShadow();
        for (const n of names) await $typst.addSource('/' + n, src.files[n]);
        for (const [n, b] of pics) await $typst.mapShadow('/' + n, b);
        try {
          return await $typst.pdf({ mainFilePath: '/' + main });
        } catch (e) {
          if (typstBroken(e)) throw e; // withTypst starts the compiler again
          return null;
        }
      } finally {
        // leave the compiler empty: the next compile loads its own files
        await $typst.resetShadow().catch(() => {});
      }
    });
    if (!pdf || !pdf.length)
      throw new Error(
        'That project has errors, so no PDF could be made. Open it and fix them first.',
      );
    return pdf;
  }
  async function addConsent(sid, anchor) {
    wsDashLoad();
    const pl = (wsProjects() || []).filter((p) => !p.ws);
    if (!pl.length) return toast('There are no projects here yet. Make the consent form first.');
    const code = await wsMenu(
      anchor,
      pl.map((p) => ({ v: p.code, t: p.title || 'Untitled', ic: 'docs' })),
      { w: 280, search: pl.length > 7 },
    );
    if (!code) return;
    toast('Making the PDF…');
    try {
      const pdf = await consentPdf(code);
      const x = await api('PUT', `svconsent/${enc(proj.code)}/${enc(sid)}/${enc(code)}`, pdf, true);
      setConsent(sid, x.consent);
      toast('The consent form is attached');
    } catch (e) {
      toast(e.message || 'Could not attach the consent form');
    }
  }
  async function delConsent(sid) {
    if (
      !(await askConfirm(
        'Remove the consent form?',
        'People will no longer see it or have to agree to it. The project itself stays.',
        { ok: 'Remove' },
      ))
    )
      return;
    try {
      await api('DELETE', `svconsent/${enc(proj.code)}/${enc(sid)}`);
      setConsent(sid, null);
      toast('The consent form is removed');
    } catch (e) {
      toast(e.message || 'Could not remove the consent form');
    }
  }

  /* ---------- screens ---------- */
  const statusOf = (sid) => {
    const sv = svOf(sid),
      i = info(sid);
    if (!sv) return { t: '', cls: '' };
    if (!i) return { t: listErr ? 'Offline' : proj && proj.canEdit ? '…' : '', cls: '' };
    if (!i.on)
      return {
        t: 'Link off',
        cls: 'off',
        why: 'Switch the link on under Share and settings to collect answers.',
      };
    const st = SVL.openState(sv, i.n, Date.now());
    return st.open ? { t: 'Open', cls: 'on' } : { t: 'Closed', cls: 'closed', why: st.why };
  };
  const chip = (sid) => {
    const s = statusOf(sid);
    return s.t
      ? `<span class="sv-st ${s.cls}"${s.why ? ` title="${esc(s.why)}"` : ''}>${esc(s.t)}</span>`
      : '';
  };
  const TPL_SUS = [
    'I think that I would like to use this system frequently.',
    'I found the system unnecessarily complex.',
    'I thought the system was easy to use.',
    'I think that I would need the support of a technical person to be able to use this system.',
    'I found the various functions in this system were well integrated.',
    'I thought there was too much inconsistency in this system.',
    'I would imagine that most people would learn to use this system very quickly.',
    'I found the system very cumbersome to use.',
    'I felt very confident using the system.',
    'I needed to learn a lot of things before I could get going with this system.',
  ];
  const TPL = [
    {
      id: 'blank',
      t: 'Blank survey',
      d: 'One empty question to start from.',
      title: 'Untitled survey',
      qs: [{ type: 'choice', title: '', opts: ['Option 1', 'Option 2'] }],
    },
    {
      id: 'feedback',
      t: 'Feedback form',
      d: 'A rating, a choice and room for comments.',
      title: 'Feedback',
      desc: 'Thank you for taking a minute to give feedback. Your answers are anonymous.',
      qs: [
        {
          type: 'scale',
          title: 'Overall, how satisfied are you?',
          lo: 1,
          hi: 5,
          lmin: 'Not at all',
          lmax: 'Very satisfied',
          req: true,
          key: 'satisfaction',
        },
        {
          type: 'choice',
          title: 'How often do you use it?',
          opts: ['Daily', 'Weekly', 'Monthly', 'Rarely'],
          req: true,
          key: 'frequency',
        },
        {
          type: 'multi',
          title: 'What did you like?',
          opts: ['Easy to use', 'Looks good', 'Fast', 'Useful features'],
          other: true,
          key: 'liked',
        },
        { type: 'long', title: 'What could be better?', key: 'better' },
      ],
    },
    {
      id: 'sus',
      t: 'System Usability Scale (SUS)',
      d: 'The ten standard usability statements, answered from 1 to 5.',
      title: 'System Usability Scale',
      desc:
        'Please rate how much you agree with each statement about the system you ' +
        'just used. There are no right or wrong answers.',
      qs: TPL_SUS.map((t, i) => ({
        type: 'scale',
        title: t,
        lo: 1,
        hi: 5,
        lmin: 'Strongly disagree',
        lmax: 'Strongly agree',
        req: true,
        key: 'sus-' + (i + 1),
      })),
    },
    {
      id: 'about',
      t: 'About you',
      d: 'Age group, study programme and experience, for the background section.',
      title: 'About the participants',
      desc: 'A few background questions. Everything is anonymous.',
      qs: [
        {
          type: 'choice',
          title: 'How old are you?',
          opts: ['Under 20', '20–24', '25–29', '30 or older'],
          req: true,
          key: 'age',
        },
        { type: 'short', title: 'What do you study?', key: 'study' },
        {
          type: 'scale',
          title: 'How experienced are you with this topic?',
          lo: 1,
          hi: 5,
          lmin: 'Beginner',
          lmax: 'Expert',
          key: 'experience',
        },
      ],
    },
  ];
  function listHtml() {
    const L = svs().filter((s) => svOf(s.id)),
      can = WS.canEdit();
    const head =
      `<div class="ws-bar sv-hd"><h2>Surveys</h2><span class="sp"></span>` +
      (can
        ? `<button type="button" class="wsbtn pri" data-a="new">${wsIc('plus', 15)}` +
          `<span class="lbl">New survey</span></button>`
        : '') +
      `</div>`;
    if (!L.length) {
      return (
        head +
        `<div class="sv-scroll"><div class="sv-page sv-intro-page">` +
        `<div class="sv-hero"><div class="sv-heroic">${wsIc('surveys', 30)}</div>` +
        `<h3>Ask people, then put the answers straight into your report</h3>` +
        `<p>Build a questionnaire here, share one link, and watch the answers arrive. ` +
        `One click copies the results into any of your projects, ready to show as ` +
        `charts and tables in Typst.</p></div><div class="sv-tpls">` +
        TPL.map(
          (t) =>
            `<button type="button" class="sv-tpl" data-a="newtpl" data-t="${t.id}">` +
            `<b>${esc(t.t)}</b><small>${esc(t.d)}</small></button>`,
        ).join('') +
        `</div></div></div>`
      );
    }
    return (
      head +
      `<div class="sv-scroll"><div class="sv-page"><div class="sv-grid">` +
      L.map((s) => {
        const sv = svOf(s.id),
          i = info(s.id),
          nq = SVL.questionsOf(s.id, WSD.svQs(s.id)).filter((q) => q.type !== 'section').length;
        return (
          `<div class="sv-lw">` +
          (can
            ? `<button type="button" class="wsbtn gh sq dg sv-ld" data-a="svdel" data-id="${esc(s.id)}` +
              `" title="Delete survey" aria-label="Delete survey">${wsIc('trash', 15)}` +
              `</button>`
            : '') +
          `<button type="button" class="sv-li ws-tone" style="${hueStyle(sv.hue)}" data-a="open" data-id="${esc(s.id)}">` +
          `<span class="sv-lt"><b>${esc(sv.title)}</b>${chip(s.id)}</span>` +
          `<span class="sv-ls">${plural(nq, 'question')}</span><span class="sv-lc">` +
          `<i>${i ? i.n : '–'}</i><small>${i && i.n === 1 ? 'answer' : 'answers'}` +
          `</small></span><span class="sv-ll">` +
          (i && i.last ? 'Last answer ' + ago(i.last) : i ? 'No answers yet' : '') +
          `</span></button></div>`
        );
      }).join('') +
      (can
        ? `<button type="button" class="sv-li new" data-a="new">${wsIc('plus', 22)}<span>New survey</span></button>`
        : '') +
      `</div></div></div>`
    );
  }
  function headHtml(sid) {
    const sv = svOf(sid),
      i = info(sid),
      url = urlOf(sid);
    return (
      `<div class="ws-bar sv-hd">` +
      `<button type="button" class="wsbtn gh sq" data-a="back" title="All surveys (Esc)" aria-label="All surveys">` +
      `${wsIc('left', 17)}</button>` +
      `<h2 class="sv-h2" title="${esc(sv.title)}">${esc(sv.title)}</h2>` +
      `${chip(sid)}<span class="sv-cnt">${i ? plural(i.n, 'answer') : ''}` +
      `</span><span class="sp"></span>` +
      (url
        ? `<button type="button" class="wsbtn" data-a="openform" title="Open the form the way respondents see it">` +
          `${wsIc('open', 15)}<span class="lbl">Open form</span></button>`
        : `<button type="button" class="wsbtn pri" data-a="goshare">` +
          `${wsIc('link', 15)}<span class="lbl">Share</span></button>`) +
      (WS.canEdit()
        ? `<button type="button" class="wsbtn gh sq dg" data-a="svdel" title="Delete this survey" aria-label="Delete ` +
          `this survey">${wsIc('trash', 16)}</button>`
        : '') +
      `<button type="button" class="wsbtn gh sq" data-a="svmenu" title="More" aria-label="More">` +
      `${wsIc('more', 17)}</button></div>` +
      `<div class="sv-sub"><div class="ws-seg" role="tablist">` +
      SUBS.map(
        ([k, t]) =>
          `<button type="button" role="tab" class="${sub === k ? 'on' : ''}" data-a="sub" data-s="${k}" aria-selected="` +
          `${sub === k}">${t}` +
          (k === 'answers' && i && i.n ? ` <small>${i.n}</small>` : '') +
          `</button>`,
      ).join('') +
      `</div></div>`
    );
  }
  /* ---------- drawing ---------- */
  const fkey = (el) => (el && el.dataset && el.dataset.k) || '';
  function draw() {
    if (!host) return;
    flush();
    const ae = document.activeElement,
      fk = host.contains(ae) ? fkey(ae) : '',
      ss = fk && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
    const sc = host.querySelector('.sv-scroll'),
      top = sc ? sc.scrollTop : 0,
      same = host.dataset.dsid === (sel || '') + '|' + sub;
    if (sel && !WSD.sv(sel)) sel = null;
    if (!sel) {
      host.innerHTML = `<div class="sv">${listHtml()}</div>`;
    } else {
      const hv = svOf(sel).hue;
      host.innerHTML =
        `<div class="sv">${headHtml(sel)}<div class="sv-scroll">` +
        `<div class="sv-page${hv >= 0 ? ' ws-tone' : ''}"` +
        (hv >= 0 ? ` style="${hueStyle(hv)}"` : '') +
        ` data-body>${bodyHtml()}</div></div></div>`;
    }
    host.dataset.dsid = (sel || '') + '|' + sub;
    const sc2 = host.querySelector('.sv-scroll');
    if (sc2 && same) sc2.scrollTop = top;
    const w = want;
    want = null;
    let el = null;
    if (w) el = host.querySelector(w.sel);
    else if (fk) {
      el = [...host.querySelectorAll('[data-k]')].find((x) => x.dataset.k === fk);
    }
    if (el) {
      try {
        el.focus({ preventScroll: !w });
        if (w && w.scroll) el.scrollIntoView({ block: 'nearest' });
        if (!w && ss && el.setSelectionRange) el.setSelectionRange(ss[0], ss[1]);
      } catch {}
    }
  }
  function paintHead() {
    if (!host || !sel) return;
    const hd = host.querySelector('.sv-hd'),
      sb = host.querySelector('.sv-sub');
    if (!hd || !sb) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = headHtml(sel);
    hd.replaceWith(tmp.children[0]);
    sb.replaceWith(tmp.children[0]);
  }
  function paintBody() {
    if (!host || !sel) return;
    const b = host.querySelector('[data-body]');
    if (!b) return;
    const sc = host.querySelector('.sv-scroll'),
      top = sc.scrollTop;
    b.innerHTML = bodyHtml();
    sc.scrollTop = top;
  }
  function bodyHtml() {
    if (!sel) return '';
    if (sub === 'questions') return questionsHtml(sel);
    if (sub === 'answers') return answersHtml(sel);
    if (sub === 'share') return shareHtml(sel);
    return reportHtml(sel);
  }

  /* ---------- the question builder ---------- */
  function previewControl(q) {
    const t = q.type;
    if (t === 'short') return '<div class="sv-ph">Short answer</div>';
    if (t === 'long') return '<div class="sv-ph tall">Long answer</div>';
    if (t === 'date') return '<div class="sv-ph">Date</div>';
    if (t === 'file') return '<div class="sv-ph tall">Choose a file, or drop it here</div>';
    if (t === 'number')
      return (
        '<div class="sv-ph">Number' +
        (q.nmin != null || q.nmax != null
          ? ` <small>${q.nmin != null ? esc(q.nmin) : ''} to ${q.nmax != null ? esc(q.nmax) : ''}</small>`
          : '') +
        '</div>'
      );
    if (t === 'drop') return '<div class="sv-ph">Choose… ' + wsIc('chev', 14) + '</div>';
    if (t === 'scale') {
      const a = [];
      for (let v = q.lo; v <= q.hi; v++) a.push(`<i>${v}</i>`);
      return (
        `<div class="sv-sc">` +
        (q.lmin ? `<small>${esc(q.lmin)}</small>` : '') +
        `<span>${a.join('')}</span>` +
        (q.lmax ? `<small>${esc(q.lmax)}</small>` : '') +
        `</div>`
      );
    }
    if (t === 'choice' || t === 'multi') {
      const sh = q.opts.slice(0, 6);
      return (
        '<div class="sv-po">' +
        sh.map((o) => `<div><span class="sv-mark ${t}"></span>${esc(o)}</div>`).join('') +
        (q.opts.length > 6 ? `<div class="more">and ${q.opts.length - 6} more</div>` : '') +
        (q.other ? `<div><span class="sv-mark ${t}"></span><em>Other…</em></div>` : '') +
        '</div>'
      );
    }
    return '';
  }
  // The dots you drag a question by.
  const grip = () =>
    `<button type="button" class="sv-grip" draggable="true" data-drag title="Drag to move" ` +
    `aria-label="Drag to move">${wsIc('grip', 16)}</button>`;
  // A question as people see it, with its number. A click opens it.
  function closedCard(q, num) {
    const t = q.type,
      eid = esc(q.id);
    return (
      `<div class="sv-q${t === 'section' ? ' sec' : ''}" data-qid="${eid}">` +
      `<div class="sv-qp" data-a="act">${grip()}` +
      (t === 'section' ? '' : `<span class="sv-qn">${num}</span>`) +
      `<div class="sv-qpt"><b>` +
      (esc(q.title) || '<span class="sv-un">Untitled question</span>') +
      (q.req ? '<i class="req" title="Required">*</i>' : '') +
      `</b>` +
      (q.desc ? `<small>${esc(q.desc)}</small>` : '') +
      `${previewControl(q)}</div><span class="sv-qtype" title="${esc(TD[t])}">` +
      `${wsIc(TI[t], 14)}<span>${esc(TN[t])}</span></span></div></div>`
    );
  }
  // the settings of a question where people pick from options
  function pickSettings(rec) {
    const t = rec.type,
      eid = esc(rec.id),
      opts = Array.isArray(rec.opts) ? rec.opts : [];
    return (
      `<div class="sv-opts">` +
      opts
        .map(
          (o, j) =>
            `<div class="sv-opt"><span class="sv-mark ${t}"></span>` +
            `<input type="text" data-oi="${j}" data-k="o:${eid}:${j}" value="${esc(o)}" placeholder="Option ${j + 1}` +
            `" maxlength="${LIM.optLen}" aria-label="Option ${j + 1}">` +
            `<button type="button" class="wsbtn gh sq" data-a="odel" data-i="${j}` +
            `" title="Remove option" aria-label="Remove option">${wsIc('x', 14)}` +
            `</button></div>`,
        )
        .join('') +
      (rec.other && t !== 'drop'
        ? `<div class="sv-opt oth"><span class="sv-mark ${t}"></span>` +
          `<span class="sv-oth">Other <small>(people type their own answer)</small>` +
          `</span>` +
          `<button type="button" class="wsbtn gh sq" data-a="othoff" title="Remove Other" aria-label="Remove Other">` +
          `${wsIc('x', 14)}</button></div>`
        : '') +
      `<div class="sv-opt add"><span class="sv-mark ${t}"></span>` +
      `<button type="button" class="sv-lnk" data-a="oadd">Add option</button>` +
      (t !== 'drop' && !rec.other
        ? `<span class="sv-or">or</span>` +
          `<button type="button" class="sv-lnk" data-a="othon">add “Other”</button>`
        : '') +
      `</div></div>` +
      `<div class="sv-row"><label class="sv-sw">` +
      `<input type="checkbox" data-f="shuffle"${rec.shuffle ? ' checked' : ''}` +
      `> Shuffle the order for each person</label>` +
      (t === 'multi'
        ? `<label class="sv-num">Most choices allowed <input type="number" min="1" max="${LIM.opts}` +
          `" data-f="maxsel" data-k="m:${eid}" value="${rec.maxsel > 0 ? +rec.maxsel : ''}" placeholder="any">` +
          `</label>`
        : '') +
      `</div>`
    );
  }
  function scaleSettings(rec) {
    const eid = esc(rec.id);
    const lo = Math.floor(+rec.lo) === 0 ? 0 : 1,
      hi = Math.min(10, Math.max(lo + 1, Math.floor(+rec.hi) || 5));
    return (
      `<div class="sv-row"><label class="sv-num">From <select data-f="lo">` +
      [0, 1]
        .map((v) => `<option value="${v}"${v === lo ? ' selected' : ''}>${v}</option>`)
        .join('') +
      `</select></label><label class="sv-num">to <select data-f="hi">` +
      Array.from({ length: 9 }, (_, x) => x + 2)
        .map((v) => `<option value="${v}"${v === hi ? ' selected' : ''}>${v}</option>`)
        .join('') +
      `</select></label></div>` +
      `<div class="sv-row two">` +
      `<label class="sv-num full">Lowest means <input type="text" data-f="lmin" data-k="a:${eid}" value="` +
      `${esc(rec.lmin || '')}" placeholder="for example: Strongly disagree" maxlength="60">` +
      `</label>` +
      `<label class="sv-num full">Highest means <input type="text" data-f="lmax" data-k="b:${eid}" value="` +
      `${esc(rec.lmax || '')}" placeholder="for example: Strongly agree" maxlength="60">` +
      `</label></div>`
    );
  }
  function numberSettings(rec) {
    const eid = esc(rec.id);
    return (
      `<div class="sv-row">` +
      `<label class="sv-num">Smallest <input type="number" step="any" data-f="nmin" data-k="n:${eid}" value="` +
      `${rec.nmin != null ? esc(rec.nmin) : ''}" placeholder="no limit">` +
      `</label>` +
      `<label class="sv-num">Largest <input type="number" step="any" data-f="nmax" data-k="x:${eid}" value="` +
      `${rec.nmax != null ? esc(rec.nmax) : ''}" placeholder="no limit">` +
      `</label><label class="sv-sw"><input type="checkbox" data-f="int"` +
      `${rec.int ? ' checked' : ''}> Whole numbers only</label></div>`
    );
  }
  // the bottom of an open question: required, its name in the report, move, copy and delete
  function qFoot(rec, i, total, keys) {
    const t = rec.type,
      eid = esc(rec.id),
      eff = keys.get(rec.id) || '';
    return (
      `<div class="sv-qf">` +
      (t !== 'section'
        ? `<label class="sv-sw"><input type="checkbox" data-f="req"` +
          `${rec.req ? ' checked' : ''}> Required</label>` +
          `<label class="sv-key" title="The name you use for this question in your Typst report">Name ` +
          `in report <input type="text" data-f="key" data-k="kk:${eid}" value="${esc(rec.key || '')}" placeholder="` +
          `${esc(eff)}" maxlength="40" spellcheck="false" autocomplete="off">` +
          `</label>`
        : '') +
      `<span class="sp"></span>` +
      `<button type="button" class="wsbtn gh sq" data-a="qup" title="Move up" aria-label="Move up"` +
      `${i === 0 ? ' disabled' : ''}>${wsIc('up', 16)}</button>` +
      `<button type="button" class="wsbtn gh sq" data-a="qdown" title="Move down" aria-label="Move down"` +
      `${i === total - 1 ? ' disabled' : ''}>${wsIc('chev', 16)}</button>` +
      `<button type="button" class="wsbtn gh sq" data-a="qdup" title="Duplicate question" aria-label="Duplicate ` +
      `question">${wsIc('copy', 16)}</button>` +
      `<button type="button" class="wsbtn gh sq dg" data-a="qdel" title="Delete question" aria-label="Delete question">` +
      `${wsIc('trash', 16)}</button></div>`
    );
  }
  // The card of question `i` of `total`: open for editing, or as people see it. `rec`: as stored,
  // `q`: tidied up, `num`: its number, `keys`: the names of the questions in the report.
  function qCard(rec, q, i, total, num, keys) {
    if (rec.id !== actQ) return closedCard(q, num);
    const t = q.type,
      eid = esc(rec.id);
    let settings = '';
    if (PICK.has(t)) settings = pickSettings(rec);
    else if (t === 'scale') settings = scaleSettings(rec);
    else if (t === 'number') settings = numberSettings(rec);
    return (
      `<div class="sv-q on${t === 'section' ? ' sec' : ''}" data-qid="${eid}">` +
      `<div class="sv-qh">${grip()}` +
      `<input type="text" class="sv-qt" data-f="title" data-k="t:${eid}" value="${esc(rec.title || '')}" placeholder="` +
      `${t === 'section' ? 'Heading' : 'Question'}" maxlength="${LIM.title}" aria-label="` +
      `${t === 'section' ? 'Heading' : 'Question'}">` +
      `<button type="button" class="wsbtn sv-ty" data-a="qtype">` +
      `${wsIc(TI[t], 15)}<span>${esc(TN[t])}</span>${wsIc('chev', 14)}</button>` +
      `</div>` +
      `<input type="text" class="sv-qd" data-f="desc" data-k="d:${eid}" value="${esc(rec.desc || '')}" placeholder="` +
      (t === 'section' ? 'Text under the heading (optional)' : 'Help text (optional)') +
      `" maxlength="${LIM.desc}" aria-label="Help text">${settings}` +
      `${qFoot(rec, i, total, keys)}</div>`
    );
  }
  function questionsHtml(sid) {
    const sv = WSD.sv(sid),
      recs = WSD.svQs(sid),
      keys = SVL.assignKeys(SVL.questionsOf(sid, recs));
    let n = 0;
    const cards = recs
      .map((rec, i) => {
        const q = SVL.cleanQ(rec) || { type: 'short', title: '', opts: [] };
        if (q.type !== 'section') n++;
        return qCard(rec, q, i, recs.length, n, keys);
      })
      .join('');
    const quick = ['choice', 'multi', 'short', 'long', 'scale'];
    return (
      `<div class="sv-card sv-top">` +
      `<input type="text" class="sv-big" data-sf="title" data-k="sv:title" value="${esc(sv.title || '')}` +
      `" placeholder="Survey title" maxlength="${LIM.svTitle}" aria-label="Survey title">` +
      `<textarea class="sv-intro" data-sf="desc" data-k="sv:desc" rows="2" placeholder="Say who is ` +
      `asking and why. This text is shown above the questions." maxlength="${LIM.svDesc}" aria-label="Description">` +
      `${esc(sv.desc || '')}</textarea></div>` +
      `<div class="sv-qs" data-qs>` +
      (cards || '<p class="sv-none">No questions yet. Add the first one below.</p>') +
      `</div>` +
      `<div class="sv-add"><span>Add a question</span>` +
      quick
        .map(
          (t) =>
            `<button type="button" class="wsbtn" data-a="addq" data-t="${t}">` +
            `${wsIc(TI[t], 15)}${esc(TN[t])}</button>`,
        )
        .join('') +
      `<button type="button" class="wsbtn gh" data-a="addmore">More` +
      `${wsIc('chev', 14)}</button></div>` +
      `<p class="sv-hint">Everything saves as you type, and your team sees changes ` +
      `live. Click a question to edit it. Press <kbd>N</kbd> to add one, or <kbd>` +
      `${wsKbd('Ctrl')}</kbd>+<kbd>Z</kbd> to undo.</p>`
    );
  }
  function addQ(type, afterId) {
    const sid = sel;
    if (!sid || !WS.canEdit()) return;
    if (WSD.svQs(sid).length >= LIM.q)
      return toast('A survey can have up to ' + LIM.q + ' questions');
    const f = { type, title: '' };
    if (PICK.has(type)) f.opts = ['Option 1', 'Option 2'];
    if (type === 'scale') {
      f.lo = 1;
      f.hi = 5;
    }
    const a = afterId && WSD.q(afterId) && WSD.q(afterId).sv === sid ? afterId : null;
    WSD.stop();
    const id = WSD.addQ(sid, f, a);
    WSD.stop();
    if (id) {
      actQ = id;
      want = { sel: `[data-qid="${id}"] [data-f="title"]`, scroll: true };
      draw();
    }
  }
  async function pickType(anchor, cur) {
    return wsMenu(
      anchor,
      SVL.TYPES.map((t) => ({ v: t, t: TN[t], sub: TD[t], ic: TI[t], on: t === cur })),
      { w: 300, cls: 'sv-tm' },
    );
  }
  async function changeType(id, btn) {
    const rec = WSD.q(id);
    if (!rec) return;
    const v = await pickType(btn, rec.type);
    if (!v || v === rec.type) return;
    const f = { type: v };
    if (PICK.has(v) && !(Array.isArray(rec.opts) && rec.opts.length))
      f.opts = ['Option 1', 'Option 2'];
    if (v === 'scale') {
      if (rec.lo == null) f.lo = 1;
      if (rec.hi == null) f.hi = 5;
    }
    if (v === 'drop') f.other = false;
    WSD.stop();
    WSD.setQ(id, f);
    WSD.stop();
    draw();
  }
  const optsOf = (card) => [...card.querySelectorAll('[data-oi]')].map((i) => i.value);
  const QNUM = new Set(['nmin', 'nmax', 'maxsel']),
    QSEL = new Set(['lo', 'hi']),
    QCHK = new Set(['req', 'other', 'shuffle', 'int']);
  function qval(f, t) {
    if (QCHK.has(f)) return t.checked;
    if (QNUM.has(f)) {
      const s = String(t.value).trim();
      return s === '' || !Number.isFinite(+s) ? null : +s;
    }
    if (QSEL.has(f)) return +t.value;
    return t.value;
  }
  function moveQ(id, dir) {
    const recs = WSD.svQs(sel),
      i = recs.findIndex((r) => r.id === id);
    if (i < 0) return;
    WSD.stop();
    if (dir < 0 && i > 0) WSD.moveQ(id, recs[i - 1].id);
    else if (dir > 0 && i < recs.length - 1) WSD.moveQ(id, recs[i + 2] ? recs[i + 2].id : null);
    else return;
    WSD.stop();
    want = { sel: `[data-qid="${id}"] [data-a="${dir < 0 ? 'qup' : 'qdown'}"]`, scroll: true };
    draw();
  }
  function dupQ(id) {
    const rec = WSD.q(id);
    if (!rec) return;
    if (WSD.svQs(sel).length >= LIM.q)
      return toast('A survey can have up to ' + LIM.q + ' questions');
    const f = Object.assign({}, rec);
    delete f.id;
    delete f.sv;
    delete f.ord;
    delete f.key;
    WSD.stop();
    const nid = WSD.addQ(sel, f, id);
    WSD.stop();
    if (nid) {
      actQ = nid;
      want = { sel: `[data-qid="${nid}"] [data-f="title"]`, scroll: true };
      draw();
    }
  }
  function delQ(id) {
    const recs = WSD.svQs(sel),
      i = recs.findIndex((r) => r.id === id);
    if (i < 0) return;
    WSD.stop();
    WSD.delQ(id);
    WSD.stop();
    const nx = recs[i + 1] || recs[i - 1];
    actQ = nx ? nx.id : null;
    draw();
    toast('Question deleted. Press ' + wsKbd('Ctrl') + '+Z to bring it back.');
  }

  /* ---------- the answers ---------- */
  const fmtN = (n) =>
    n == null || !Number.isFinite(+n) ? '–' : String(Math.round(+n * 100) / 100);
  function ensureResp(sid) {
    const r = resp(sid);
    if (r.rows == null && !r.loading) setTimeout(() => loadResp(sid), 0);
    return r;
  }
  async function loadResp(sid, quiet) {
    const r = resp(sid);
    if (r.loading || !proj || !proj.canEdit) return;
    r.loading = true;
    r.err = '';
    try {
      const x = await svApi('GET', enc(sid));
      r.rows = x.responses || [];
      r.links = x.links || [];
      r.at = Date.now();
      if (list && x.info) list.surveys = Object.assign({}, list.surveys, { [sid]: x.info });
    } catch (e) {
      r.err = e.message || 'Could not load the answers';
      if (r.rows == null) r.rows = null;
    }
    r.loading = false;
    if (sel === sid) {
      paintHead();
      if (sub === 'answers') paintBody();
      else if (sub === 'report') paintReport();
    }
  }
  const bar = (label, n, tot, cls) => {
    const pc = tot ? Math.round((1000 * n) / tot) / 10 : 0;
    return (
      `<div class="sv-br${cls ? ' ' + cls : ''}"><span class="sv-bl" title="${esc(label)}">` +
      `${esc(label)}</span><span class="sv-bt"><i style="width:${Math.min(100, pc)}%">` +
      `</i></span><span class="sv-bn">${n}<small>` +
      `${tot ? Math.round(pc) + '%' : ''}</small></span></div>`
    );
  };
  /* the "Other" answers, the same text counted together */
  function otherList(arr) {
    const g = new Map();
    for (const x of arr) {
      const t = String(x).trim(),
        k = t.toLowerCase(),
        e = g.get(k);
      if (e) e.n++;
      else g.set(k, { t, n: 1 });
    }
    const top = [...g.values()].sort((a, b) => b.n - a.n);
    return (
      `<div class="sv-quotes small">` +
      top
        .slice(0, 10)
        .map(
          (e) =>
            `<blockquote>${esc(e.t)}` +
            (e.n > 1 ? `<b class="sv-x">×${e.n}</b>` : '') +
            `</blockquote>`,
        )
        .join('') +
      (top.length > 10
        ? `<small>and ${top.length - 10}` +
          ` more different answers in the individual answers</small>`
        : '') +
      `</div>`
    );
  }
  function sumCard(q, s, num, r) {
    const head =
      `<div class="sv-sh"><span class="sv-qn">${num}</span><div><b>` +
      (esc(q.title) || '<span class="sv-un">Untitled question</span>') +
      `</b><small>${s.n} of ${s.total} answered · ${esc(TN[q.type])}</small>` +
      `</div></div>`;
    let body = '';
    if (!s.n) body = '<p class="sv-none">No answers to this question yet.</p>';
    else if (s.options) {
      body =
        s.options.map((o, j) => bar(o, s.counts[j], s.n)).join('') +
        (s.other.length ? bar('Other', s.other.length, s.n, 'oth') + otherList(s.other) : '');
    } else if (q.type === 'scale') {
      body =
        s.counts
          .map((c, j) => {
            const v = s.lo + j;
            let l = String(v);
            if (j === 0 && s.lmin) l += '  ' + s.lmin;
            if (j === s.counts.length - 1 && s.lmax) l += '  ' + s.lmax;
            return bar(l, c, s.n);
          })
          .join('') +
        `<div class="sv-stats"><span>Mean <b>${fmtN(s.mean)}</b></span>` +
        `<span>Median <b>${fmtN(s.median)}</b></span><span>Spread (SD) <b>` +
        `${fmtN(s.sd)}</b></span></div>`;
    } else if (q.type === 'number') {
      body =
        `<div class="sv-stats"><span>Mean <b>${fmtN(s.mean)}</b></span>` +
        `<span>Median <b>${fmtN(s.median)}</b></span><span>Spread (SD) <b>` +
        `${fmtN(s.sd)}</b></span><span>Smallest <b>${fmtN(s.min)}</b></span>` +
        `<span>Largest <b>${fmtN(s.max)}</b></span><span>Sum <b>${fmtN(s.sum)}` +
        `</b></span></div>` +
        (s.bins || []).map((b) => bar(b.label, b.n, s.n)).join('');
    } else if (q.type === 'date') {
      body =
        (s.dates || [])
          .slice(0, 40)
          .map(([d, c]) => bar(d, c, s.n))
          .join('') +
        (s.dates.length > 40
          ? `<small class="sv-none">and ${s.dates.length - 40} more dates</small>`
          : '');
    } else {
      const all = !!r.all[q.id],
        arr = s.answers || [],
        shown = all ? arr : arr.slice(0, 10);
      body =
        `<div class="sv-quotes">${shown.map((a) => `<blockquote>${esc(a)}</blockquote>`).join('')}</div>` +
        (arr.length > 10
          ? `<button type="button" class="sv-lnk" data-a="showall" data-q="${esc(q.id)}">` +
            (all ? 'Show fewer' : 'Show all ' + arr.length) +
            `</button>`
          : '');
    }
    return `<div class="sv-card sv-sum">${head}${body}</div>`;
  }
  function summaryHtml(sid, qs, rows, r) {
    const by = new Map(SVL.summarize(qs, rows).map((s) => [s.id, s]));
    let n = 0;
    return qs
      .map((q) => {
        if (q.type === 'section') return `<h3 class="sv-sech">${esc(q.title) || '&nbsp;'}</h3>`;
        n++;
        const s = by.get(q.id);
        return s ? sumCard(q, s, n, r) : '';
      })
      .join('');
  }
  function tableHtml(sid, qs, rows, r) {
    const cols = qs.filter((q) => q.type !== 'section'),
      per = 25,
      pages = Math.max(1, Math.ceil(rows.length / per)),
      page = Math.min(r.page, pages - 1);
    const slice = rows
      .slice()
      .reverse()
      .slice(page * per, page * per + per);
    const head =
      `<tr><th>#</th><th>Submitted</th>` +
      cols.map((q) => `<th title="${esc(q.title)}">${esc(q.title) || 'Untitled'}</th>`).join('') +
      `</tr>`;
    const body = slice
      .map((x) => {
        const no = rows.indexOf(x) + 1;
        return (
          `<tr><td class="no"><span>${no}</span>` +
          `<button type="button" class="wsbtn gh sq dg" data-a="rdel" data-r="${esc(x.id)}` +
          `" title="Delete this answer" aria-label="Delete this answer">` +
          `${wsIc('trash', 14)}</button></td><td class="tm" title="${esc(lt(x.t))}">` +
          `${esc(ago(x.t))}</td>` +
          cols
            .map((q) => {
              const v = SVL.plain(q, x.a && x.a[q.id]);
              if (q.type === 'file' && v)
                return (
                  `<td><button type="button" class="sv-lnk" data-a="rfile" data-r="${esc(x.id)}` +
                  `" data-q="${esc(q.id)}" title="Download ${esc(v)}">${esc(v)}</button></td>`
                );
              return `<td title="${esc(v)}">${esc(v)}</td>`;
            })
            .join('') +
          `</tr>`
        );
      })
      .join('');
    return (
      `<div class="sv-tw"><table class="sv-t"><thead>${head}</thead><tbody>${body}</tbody></table></div>` +
      (pages > 1
        ? `<div class="sv-pager">` +
          `<button type="button" class="wsbtn" data-a="page" data-d="-1"` +
          `${page === 0 ? ' disabled' : ''}>${wsIc('left', 14)}Newer</button>` +
          `<span>Page ${page + 1} of ${pages}</span>` +
          `<button type="button" class="wsbtn" data-a="page" data-d="1"` +
          `${page >= pages - 1 ? ' disabled' : ''}>Older${wsIc('right', 14)}` +
          `</button></div>`
        : '')
    );
  }
  function answersHtml(sid) {
    const r = ensureResp(sid),
      qs = qsOf(sid);
    if (r.rows == null) {
      return r.err
        ? `<div class="sv-card sv-empty"><b>Could not load the answers</b><p>` +
            `${esc(r.err)}</p>` +
            `<button type="button" class="wsbtn" data-a="refresh">Try again</button>` +
            `</div>`
        : `<div class="sv-card sv-empty"><p>Loading the answers…</p></div>`;
    }
    const rows = r.rows,
      url = urlOf(sid);
    const bar2 =
      `<div class="sv-ansbar"><div class="ws-seg">` +
      `<button type="button" data-a="mode" data-m="summary" class="${r.mode === 'summary' ? 'on' : ''}` +
      `">Summary</button>` +
      `<button type="button" data-a="mode" data-m="table" class="${r.mode === 'table' ? 'on' : ''}">Individual</button>` +
      `</div><span class="sp"></span><span class="sv-upd">Checked ` +
      `${esc(ago(r.at))}</span>` +
      `<button type="button" class="wsbtn" data-a="refresh">` +
      `${wsIc('refresh', 15)}<span class="lbl">Refresh</span></button>` +
      `<button type="button" class="wsbtn" data-a="download">` +
      `${wsIc('download', 15)}<span class="lbl">Download</span></button>` +
      `<button type="button" class="wsbtn gh sq dg" data-a="clear" title="Delete all answers" aria-label="Delete ` +
      `all answers">${wsIc('trash', 15)}</button></div>`;
    if (!rows.length) {
      return (
        bar2 +
        `<div class="sv-card sv-empty"><div class="sv-heroic">` +
        `${wsIc('chart', 28)}</div><b>No answers yet</b><p>` +
        (url
          ? 'Send people the link and their answers show up here as they arrive.'
          : 'Switch the link on under Share and settings, then send it to the people ' +
            'you want to ask.') +
        `</p>` +
        (url
          ? `<button type="button" class="wsbtn pri" data-a="copylink">` +
            `${wsIc('copy2', 15)}Copy the link</button>`
          : `<button type="button" class="wsbtn pri" data-a="goshare">` +
            `${wsIc('link', 15)}Share</button>`) +
        `</div>`
      );
    }
    return (
      bar2 +
      `<div class="sv-sumhd"><b>${plural(rows.length, 'answer')}</b>` +
      (r.mode === 'summary'
        ? '<small>Charts update when you press Refresh, and every half minute by themselves.</small>'
        : '') +
      `</div>` +
      (r.mode === 'table' ? tableHtml(sid, qs, rows, r) : summaryHtml(sid, qs, rows, r))
    );
  }
  /* ---------- text files people sent (the "Text file" question) ---------- */
  const fileUrl = (sid, rid, qid) => enc(sid) + '/file/' + enc(rid) + '/' + enc(qid);
  async function getFile(rid, qid) {
    const x = (resp(sel).rows || []).find((y) => y.id === rid),
      v = x && x.a && x.a[qid];
    if (!v || !v.f) return;
    save(v.f, await svApi('GET', fileUrl(sel, rid, qid), null, 'bin'));
  }
  /* every file in one .zip, named <answer number>-<question>-<file name> so they sort by answer */
  async function zipFiles(sid, qs, rows, base) {
    const keys = SVL.assignKeys(qs),
      fq = qs.filter((q) => q.type === 'file'),
      entries = [],
      used = new Set();
    toast('Collecting the files…');
    for (let i = 0; i < rows.length; i++)
      for (const q of fq) {
        const v = rows[i].a && rows[i].a[q.id];
        if (!v || !v.f) continue;
        let name = String(i + 1).padStart(3, '0') + '-' + keys.get(q.id) + '-' + v.f;
        while (used.has(name)) name = '_' + name;
        used.add(name);
        try {
          entries.push([
            name,
            new Uint8Array(await svApi('GET', fileUrl(sid, rows[i].id, q.id), null, 'bin')),
          ]);
        } catch (e) {
          toast('Could not get ' + v.f + ': ' + e.message);
        }
      }
    if (!entries.length) return toast('Nobody has sent a file yet');
    save(base + '-files.zip', makeZip(entries), 'application/zip');
  }
  function save(name, text, type) {
    const b = new Blob([text], { type: type || 'text/plain' }),
      a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 800);
  }
  async function download(btn) {
    const sid = sel,
      sv = svOf(sid),
      qs = qsOf(sid),
      r = resp(sid);
    if (!sv || !r.rows) return;
    const v = await wsMenu(
      btn,
      [
        {
          v: 'csv',
          t: 'CSV (comma)',
          sub: 'Google Sheets, R, Python and most tools',
          ic: 'download',
        },
        {
          v: 'csv;',
          t: 'CSV (semicolon)',
          sub: 'Excel with Danish or other European settings',
          ic: 'download',
        },
        { v: 'json', t: 'JSON', sub: 'Every answer with the question names', ic: 'download' },
      ].concat(
        qs.some((q) => q.type === 'file')
          ? [
              {
                v: 'files',
                t: 'Sent files (.zip)',
                sub: 'Every text file people sent',
                ic: 'download',
              },
            ]
          : [],
      ),
      { w: 310 },
    );
    if (!v) return;
    const base = (SVL.slug(sv.slug || sv.title, 30) || 'survey') + '-answers';
    if (v === 'files') return zipFiles(sid, qs, r.rows, base);
    if (v === 'json') {
      const keys = SVL.assignKeys(qs),
        cols = qs.filter((q) => q.type !== 'section');
      const data = {
        survey: sv.title,
        exported: new Date().toISOString(),
        questions: cols.map((q) => ({ key: keys.get(q.id), type: q.type, title: q.title })),
        responses: r.rows.map((x) => ({
          submitted: new Date(x.t).toISOString(),
          answers: Object.fromEntries(
            cols
              .filter((q) => x.a && x.a[q.id] !== undefined)
              .map((q) => [keys.get(q.id), x.a[q.id]]),
          ),
        })),
      };
      save(base + '.json', JSON.stringify(data, null, 2), 'application/json');
    } else
      save(
        base + '.csv',
        SVL.csvOf(qs, r.rows, { sep: v === 'csv;' ? ';' : ',', fmtTime: lt }),
        'text/csv;charset=utf-8',
      );
  }
  async function clearAll() {
    const sv = svOf(sel),
      i = info(sel);
    if (!sv) return;
    if (!i || !i.n) return toast('There are no answers to delete');
    const ok = await askType(
      'Delete all answers?',
      'This permanently deletes ' +
        plural(i.n, 'answer') +
        ' from “' +
        sv.title +
        '”. The questions and settings stay. This cannot be undone.',
      'delete',
      { ok: 'Delete answers' },
    );
    if (!ok) return;
    try {
      const x = await svApi('POST', '', { action: 'clear', sid: sel });
      if (x.info && list) list.surveys = Object.assign({}, list.surveys, { [sel]: x.info });
      resp(sel).rows = [];
      resp(sel).at = Date.now();
      draw();
      toast('All answers deleted');
    } catch (e) {
      toast(e.message);
    }
  }
  async function delAnswer(rid) {
    if (
      !(await askConfirm(
        'Delete this answer?',
        'The answer is removed for good. If you already reloaded your report data, ' +
          'reload it again to drop it from there too.',
        { ok: 'Delete', danger: true },
      ))
    )
      return;
    try {
      const x = await svApi('POST', '', { action: 'delete', sid: sel, rid });
      if (x.info && list) list.surveys = Object.assign({}, list.surveys, { [sel]: x.info });
      const r = resp(sel);
      if (r.rows) r.rows = r.rows.filter((y) => y.id !== rid);
      paintHead();
      paintBody();
    } catch (e) {
      toast(e.message);
    }
  }

  /* ---------- sharing and settings ---------- */
  // one setting with a checkbox; `f`: its name in the survey
  const sw = (f, title, desc, checked) =>
    `<label class="sv-opt2"><input type="checkbox" data-sf="${f}"` +
    `${checked ? ' checked' : ''}><span><b>${title}</b>` +
    `${desc ? `<small>${desc}</small>` : ''}</span></label>`;
  const isOn = (sid) => !!(info(sid) && info(sid).on);
  function linkCard(sid) {
    const on = isOn(sid);
    return (
      `<div class="sv-card"><h4>Link</h4>` +
      `<label class="sv-opt2"><input type="checkbox" data-a="linktoggle"` +
      `${on ? ' checked' : ''}${list ? '' : ' disabled'}><span>` +
      `<b>Anyone with the link can answer</b>` +
      `<small>They do not need an account. Switch it off and the form disappears, ` +
      `while your answers stay.</small></span></label>` +
      (on
        ? `<div class="sv-url"><input type="text" readonly value="${esc(urlOf(sid))}" data-sel aria-label="Link to the form">` +
          `<button type="button" class="wsbtn" data-a="copylink">` +
          `${wsIc('copy2', 15)}Copy</button>` +
          `<button type="button" class="wsbtn" data-a="openform">` +
          `${wsIc('open', 15)}Open</button></div>` +
          `<p class="sv-p">Only people who can use this workspace can see the answers. ` +
          `<button type="button" class="sv-lnk" data-a="regen">Make a new link</button> ` +
          `if the link ended up somewhere it should not be (the old one stops working).</p>`
        : '') +
      `</div>`
    );
  }
  function takingCard(sv) {
    return (
      `<div class="sv-card"><h4>Taking answers</h4>` +
      sw(
        'open',
        'Accepting answers',
        'Turn this off to close the survey without losing anything.',
        sv.open,
      ) +
      `<div class="sv-row sv-limits">` +
      `<label class="sv-num">Close automatically after <input type="date" data-sf="until" data-k="s:until" ` +
      `value="${esc(sv.until || '')}"></label>` +
      `<label class="sv-num">Stop after <input type="number" min="1" max="${LIM.maxResp}` +
      `" data-sf="max" data-k="s:max" value="${sv.max || ''}" placeholder="no limit"> answers</label>` +
      `</div>` +
      sw(
        'login',
        'Only signed-in people can answer',
        'They sign in with their AAU account, and each account can answer once. Nobody ' +
          'can see who answered what: only that the account has answered.',
        sv.login,
      ) +
      (sv.login
        ? ''
        : sw(
            'once',
            'One answer per browser',
            'Stops accidental repeats. Someone determined can get around it, so do not rely on it.',
            sv.once,
          )) +
      sw(
        'again',
        'Offer “Send another answer” afterwards',
        'Handy when one device is passed around, for example at an event.',
        sv.again,
      ) +
      `</div>`
    );
  }
  function consentCard(sid) {
    const i = info(sid),
      c = i && i.consent;
    return (
      `<div class="sv-card"><h4>Consent form</h4>` +
      (c
        ? `<p class="sv-p"><b>${esc(c.title)}</b>, made ${esc(ago(c.at))}. People see a link to ` +
          `it at the top of the form and must tick that they agree before they can send.</p>` +
          `<div class="sv-row">` +
          (isOn(sid)
            ? `<a class="wsbtn" href="${esc(urlOf(sid).replace('/s/', '/api/s/'))}/consent" ` +
              `target="_blank" rel="noopener">${wsIc('open', 15)}Open</a>`
            : '') +
          `<button type="button" class="wsbtn" data-a="consentadd">${wsIc('docs', 15)}` +
          `Update or change</button>` +
          `<button type="button" class="wsbtn" data-a="consentdel">${wsIc('trash', 15)}` +
          `Remove</button></div>`
        : `<p class="sv-p">Attach a consent form made in one of your projects. People see a link ` +
          `to it at the top of the form and must tick that they agree before they can send.</p>` +
          `<button type="button" class="wsbtn" data-a="consentadd"${list ? '' : ' disabled'}>` +
          `${wsIc('docs', 15)}Add a consent form</button>`) +
      `</div>`
    );
  }
  function lookCard(sv) {
    const hue = (h) =>
      `<button type="button" class="sv-hue ws-tone${(sv.hue < 0 ? -1 : sv.hue) === h ? ' on' : ''}" ` +
      `data-a="hue" data-h="${h}" style="${wsTone(h)}" ` +
      `title="${h < 0 ? 'Default' : 'Colour ' + h}" ` +
      `aria-label="${h < 0 ? 'Default colour' : 'Colour ' + h}"></button>`;
    return (
      `<div class="sv-card"><h4>Wording and colour</h4>` +
      `<label class="sv-lab">Message after sending<textarea data-sf="thanks" data-k="s:thanks" rows="2" ` +
      `maxlength="${LIM.thanks}" placeholder="Thank you! Your answer has been saved.">` +
      `${esc(sv.thanks || '')}</textarea></label>` +
      `<label class="sv-num">Takes about <input type="number" min="1" max="${LIM.mins}" ` +
      `data-sf="mins" data-k="s:mins" value="${sv.mins || ''}" placeholder="–"> minutes ` +
      `to answer</label>` +
      `<div class="sv-lab">Colour of the form<div class="sv-hues">` +
      WS_HUES.map(hue).join('') +
      `</div></div></div>`
    );
  }
  const deleteCard = () =>
    `<div class="sv-card dg"><h4>Delete</h4>` +
    `<p class="sv-p">Deleting the survey removes its questions, its link and ` +
    `every answer for good.</p>` +
    `<button type="button" class="wsbtn dg" data-a="delsurvey">` +
    `${wsIc('trash', 15)}Delete this survey</button></div>`;
  const shareHtml = (sid) =>
    linkCard(sid) + takingCard(svOf(sid)) + consentCard(sid) + lookCard(svOf(sid)) + deleteCard();
  async function linkAct(action) {
    const sid = sel;
    if (!sid) return;
    try {
      if (
        action === 'regen' &&
        !(await askConfirm(
          'Make a new link?',
          'The old link stops working at once. Anyone who still has it will see a page that says it was not found.',
          { ok: 'Make a new link' },
        ))
      )
        return;
      const x = await svApi('POST', '', { action, sid });
      if (x.info) {
        list = list || { base: '', surveys: {} };
        list.surveys = Object.assign({}, list.surveys, { [sid]: x.info });
      }
      paintHead();
      paintBody();
      toast(
        action === 'enable'
          ? 'The link is on'
          : action === 'off'
            ? 'The link is off. Nobody can open the form now.'
            : 'New link created',
      );
    } catch (e) {
      toast(e.message);
      paintBody();
    }
  }
  async function copyText(t, msg) {
    try {
      await navigator.clipboard.writeText(t);
      toast(msg || 'Copied');
    } catch {
      toast('Could not copy. Select the text and copy it yourself.');
    }
  }
  function newSurveyLike(f, qs) {
    if (svs().length >= LIM.perProject) {
      toast('A workspace can have up to ' + LIM.perProject + ' surveys');
      return null;
    }
    return WSD.addSv(f, qs);
  }
  async function newSurvey() {
    if (!WS.canEdit()) return toast('You can only look at this workspace');
    if (svs().length >= LIM.perProject)
      return toast('A workspace can have up to ' + LIM.perProject + ' surveys');
    const v = await askChoice(
      'New survey',
      'Pick a starting point. You can change everything afterwards.',
      TPL.map((t) => ({ v: t.id, t: t.t, d: t.d, primary: t.id === 'blank' })),
    );
    if (v) createFrom(v);
  }
  function openId(id, s) {
    sel = id;
    sub = s || 'questions';
    const first = WSD.svQs(id)[0];
    actQ = sub === 'questions' && first && !first.title ? first.id : null;
    draw();
    loadList(true);
  }
  function createFrom(tid) {
    const t = TPL.find((x) => x.id === tid) || TPL[0];
    const id = newSurveyLike(
      { title: t.title, desc: t.desc || '', open: true },
      t.qs.map((q) => Object.assign({}, q)),
    );
    if (!id) return;
    want = { sel: '[data-sf="title"]' };
    openId(id);
  }
  function dupSurvey() {
    const sv = WSD.sv(sel);
    if (!sv) return;
    const qs = WSD.svQs(sel).map((q) => {
      const f = Object.assign({}, q);
      delete f.id;
      delete f.sv;
      delete f.ord;
      return f;
    });
    const f = Object.assign({}, sv);
    delete f.id;
    delete f.ord;
    delete f.slug;
    delete f.by;
    delete f.at;
    f.title = ((sv.title || 'Survey') + ' (copy)').slice(0, LIM.svTitle);
    const id = newSurveyLike(f, qs);
    if (id) {
      openId(id);
      toast('Copied the questions and settings. The answers stay with the original.');
    }
  }
  async function delSurvey(sid0) {
    const sid = typeof sid0 === 'string' ? sid0 : sel,
      sv = svOf(sid),
      i = info(sid);
    if (!sv) return;
    const ok = await askType(
      'Delete this survey?',
      '“' +
        sv.title +
        '” will be deleted for good with its link' +
        (i && i.n ? ' and ' + plural(i.n, 'answer') : '') +
        '.' +
        ((linksOf(sid) || []).length
          ? ' The data files in your projects stay until you delete them yourself.'
          : ''),
      'delete',
      { ok: 'Delete survey' },
    );
    if (!ok) return;
    try {
      await svApi('POST', '', { action: 'drop', sid });
    } catch (e) {
      return toast(e.message);
    }
    WSD.delSv(sid);
    R.delete(sid);
    if (list && list.surveys) {
      const s = Object.assign({}, list.surveys);
      delete s[sid];
      list.surveys = s;
    }
    if (sel === sid) sel = null;
    draw();
    toast('Survey deleted');
  }
  /* ---------- in your report ---------- */
  const tyEsc = (s) => String(s == null ? '' : s).replace(/[\\#$*_`<@~[\]]/g, (c) => '\\' + c);
  // the Typst for one question (the same pieces the survey button in a project offers)
  const snips = (q, key, m) => SVL.snippets(q, key, m);
  function fullText(sid, alias) {
    const sv = svOf(sid),
      qs = qsOf(sid),
      keys = SVL.assignKeys(qs),
      m = alias || mod(sv),
      out = [];
    for (const q of qs) {
      if (q.type === 'section') {
        out.push('== ' + (tyEsc(q.title) || 'Section'), '');
        continue;
      }
      const s = snips(q, keys.get(q.id), m);
      out.push('=== ' + (tyEsc(q.title) || 'Question'), '');
      if (s.length) out.push(s[0].code, '');
    }
    return out.join('\n');
  }
  /* where this survey's data is used: the projects that hold its data file */
  function linksHtml(sid) {
    const r = ensureResp(sid),
      L = r.links,
      i = info(sid),
      now = i ? i.n : null;
    if (L == null)
      return (
        `<div class="sv-card sv-rs none" data-links><div class="sv-rsh">` +
        `<div class="sv-rst"><span class="sv-rsi">${wsIc('surveys', 20)}</span>` +
        `<div><b>In your reports</b><small>${r.err ? esc(r.err) : 'Checking…'}` +
        `</small></div></div></div></div>`
      );
    if (!L.length)
      return (
        `<div class="sv-card sv-rs none" data-links><div class="sv-rsh">` +
        `<div class="sv-rst"><span class="sv-rsi">${wsIc('surveys', 20)}</span>` +
        `<div><b>Not in a report yet</b>` +
        `<small>Add the data to one of your projects. It becomes a normal Typst file ` +
        `there, and you reload it whenever you like.</small></div></div>` +
        `<div class="sv-rsb">` +
        `<button type="button" class="wsbtn pri" data-a="addproj">` +
        `${wsIc('plus', 15)}Add to a project</button></div></div></div>`
      );
    const rows = L.map((l) => {
      const fresh = now == null ? 0 : Math.max(0, now - l.n),
        chg = now != null && now < l.n;
      const line =
        (fresh
          ? plural(fresh, 'new answer') + ' since the last reload · '
          : chg
            ? 'Some answers were deleted · '
            : 'Up to date · ') +
        esc(l.file) +
        ' · ' +
        plural(l.n, 'answer') +
        (l.at ? ' · ' + esc(ago(l.at)) : '');
      return (
        `<div class="sv-lk${fresh || chg ? ' stale' : ''}"><span class="sv-rsi">` +
        `${wsIc('docs', 18)}</span><div class="sv-lkt"><b>` +
        `${esc(l.title || 'Project')}</b><small>${line}</small></div>` +
        `<div class="sv-rsb">` +
        `<button type="button" class="wsbtn" data-a="openproj" data-c="${esc(l.code)}">` +
        `${wsIc('open', 15)}Open</button>` +
        `<button type="button" class="wsbtn pri" data-a="reloadlink" data-c="${esc(l.code)}">` +
        `${wsIc('refresh', 15)}Reload data</button>` +
        `<button type="button" class="wsbtn" data-a="unlink" data-c="${esc(l.code)}" ` +
        `title="Take the survey data out of this project">Remove</button></div></div>`
      );
    }).join('');
    return (
      `<div class="sv-card sv-rs ok" data-links><h4>In your reports</h4>${rows}` +
      `<div class="sv-codeb">` +
      `<button type="button" class="wsbtn" data-a="addproj">${wsIc('plus', 15)}` +
      `Add to another project</button>` +
      (L.length > 1
        ? `<button type="button" class="wsbtn" data-a="reloadall">` +
          `${wsIc('refresh', 15)}Reload in all ${L.length} projects</button>`
        : '') +
      `</div></div>`
    );
  }
  function paintReport() {
    if (!host || !sel || sub !== 'report') return;
    const el = host.querySelector('[data-links]');
    if (!el) return;
    const t = document.createElement('div');
    t.innerHTML = linksHtml(sel);
    el.replaceWith(t.firstElementChild);
  }
  function reportHtml(sid) {
    const sv = svOf(sid),
      qs = qsOf(sid),
      keys = SVL.assignKeys(qs),
      m = mod(sv),
      fname = SVL.dataFileName(sv);
    const rows = qs
      .filter((q) => q.type !== 'section')
      .map((q, i) => {
        const s = snips(q, keys.get(q.id), m),
          first = s[0];
        return (
          `<div class="sv-sn" data-q="${esc(q.id)}"><span class="sv-qn">${i + 1}` +
          `</span><div class="sv-snb"><b>` +
          (esc(q.title) || '<span class="sv-un">Untitled question</span>') +
          `</b><code>` +
          esc(first ? first.code.split('\n')[0] : '') +
          `</code></div><div class="sv-sna">` +
          `<button type="button" class="wsbtn" data-a="snip" data-q="${esc(q.id)}" data-i="0"` +
          `${first ? '' : ' disabled'}>${wsIc('copy2', 15)}Copy</button>` +
          `<button type="button" class="wsbtn gh sq" data-a="snipmenu" data-q="${esc(q.id)}` +
          `" aria-label="More ways to show this question" title="More ways to show this question"` +
          `${s.length > 1 ? '' : ' disabled'}>${wsIc('chev', 14)}</button></div>` +
          `</div>`
        );
      })
      .join('');
    return (
      linksHtml(sid) +
      `<div class="sv-card"><h4>Use it in a report</h4>` +
      `<p class="sv-p">The data is a normal Typst file in the project (<code>` +
      `${esc(fname)}` +
      `</code>). Press <b>Reload data</b> here, or the survey button above the ` +
      `preview inside the project, to bring in the newest answers. The preview ` +
      `updates by itself.</p>` +
      `<div class="sv-code"><code>#import "/${esc(fname)}" as ${esc(m)}</code>` +
      `<button type="button" class="wsbtn gh" data-a="copyimp">` +
      `${wsIc('copy2', 15)}Copy</button></div>` +
      `<div class="sv-codeb">` +
      `<button type="button" class="wsbtn" data-a="fullsection">` +
      `${wsIc('copy2', 15)}Copy a results section for every question</button>` +
      `<button type="button" class="wsbtn" data-a="overview">` +
      `${wsIc('copy2', 15)}Copy an overview table</button>` +
      `<button type="button" class="wsbtn" data-a="allcharts">` +
      `${wsIc('copy2', 15)}Copy charts of every question</button></div></div>` +
      `<div class="sv-card"><h4>Questions</h4>` +
      (rows ? `<div class="sv-sns">${rows}</div>` : '<p class="sv-none">Add questions first.</p>') +
      `<p class="sv-p">Charts, tables and answer lists are ready-made. Paste them ` +
      `where the results belong. For your own layout, <code>${esc(m)}` +
      `.questions</code> and <code>${esc(m)}` +
      `.responses</code> hold all the data.</p></div>` +
      `<div class="sv-card"><h4>Data file</h4>` +
      `<label class="sv-lab">File name<input type="text" data-sf="slug" data-k="s:slug" value="${esc(sv.slug || '')}` +
      `" placeholder="${esc(SVL.slug(sv.title, 30) || 'survey')}" maxlength="40" spellcheck="false" autocomplete="off">` +
      `<small>Used for <code>survey-NAME.typ</code>. Changing it creates a new ` +
      `file the next time you reload.</small></label>` +
      `<label class="sv-opt2"><input type="checkbox" data-sf="raw"` +
      `${sv.raw ? ' checked' : ''}><span><b>Include every individual answer</b>` +
      `<small>Needed for a table of all answers (<code>${esc(m)}` +
      `.data-table()</code>) and your own calculations. Turn it off to keep the ` +
      `file small.</small></span></label>` +
      `<p class="sv-p warn">${wsIc('lock', 15)}` +
      `<span>The data file becomes part of each project you add it to, so everyone ` +
      `with access to that project can read the answers in it, and it goes to GitHub ` +
      `if the project is synced. The answers are anonymous: no names, no e-mail ` +
      `addresses, no IP addresses.</span></p></div>`
    );
  }
  async function snipMenu(sid, qid, btn) {
    const sv = svOf(sid),
      qs = qsOf(sid),
      q = qs.find((x) => x.id === qid);
    if (!q) return;
    const keys = SVL.assignKeys(qs),
      s = snips(q, keys.get(qid), mod(sv));
    const v = await wsMenu(
      btn,
      s.map((x, i) => ({
        v: 'i' + i,
        t: x.t,
        sub: ((c) => (c.length > 60 ? c.slice(0, 58) + '…' : c))(x.code.split('\n')[0]),
        ic: 'copy2',
      })),
      { w: 340, right: true },
    );
    if (v == null) return;
    const x = s[+v.slice(1)];
    if (x) copyText(x.code, 'Copied');
  }

  /* ---------- clicks, typing, dragging ---------- */
  const SVBOOL = new Set(['open', 'login', 'once', 'again', 'raw']);
  function svVal(f, t) {
    if (SVBOOL.has(f)) return t.checked;
    const v = t.value;
    if (f === 'max') {
      const n = Math.floor(+v);
      return n > 0 ? Math.min(n, LIM.maxResp) : null;
    }
    if (f === 'mins') {
      const n = Math.floor(+v);
      return n > 0 ? Math.min(n, LIM.mins) : 0;
    }
    if (f === 'until') return SVL.validDate(v) ? v : null;
    return v;
  }
  function snipCode(sid, qid, i, alias) {
    const sv = svOf(sid),
      qs = qsOf(sid),
      q = qs.find((x) => x.id === qid);
    if (!q || !sv) return '';
    const s = snips(q, SVL.assignKeys(qs).get(qid), alias || mod(sv));
    return s[i] ? s[i].code : '';
  }
  async function svMenu(btn) {
    const v = await wsMenu(
      btn,
      [
        {
          v: 'dup',
          t: 'Duplicate survey',
          sub: 'The questions and settings, without any answers',
          ic: 'copy',
        },
        { v: 'ans', t: 'See and download the answers', ic: 'chart' },
        { sep: 1 },
        { v: 'del', t: 'Delete survey…', ic: 'trash', danger: true },
      ],
      { w: 290, right: true },
    );
    if (v === 'dup') dupSurvey();
    else if (v === 'ans') {
      sub = 'answers';
      draw();
    } else if (v === 'del') delSurvey();
  }
  // What the buttons do, by their data-a. `el`: the button.
  async function act(a, el) {
    flush();
    const card = el.closest && el.closest('[data-qid]'),
      qid = card && card.dataset.qid;
    switch (a) {
      case 'new':
        return newSurvey();
      case 'newtpl':
        return createFrom(el.dataset.t);
      case 'open':
        return openId(el.dataset.id);
      case 'back':
        sel = null;
        draw();
        return;
      case 'goshare':
        sub = 'share';
        draw();
        return;
      case 'sub':
        sub = el.dataset.s;
        draw();
        return;
      case 'openform': {
        const u = urlOf(sel);
        if (u) window.open(u, '_blank', 'noopener');
        return;
      }
      case 'copylink':
        return copyText(urlOf(sel), 'Link copied');
      case 'svmenu':
        return svMenu(el);
      case 'svdel':
        return delSurvey(el.dataset.id || sel);
      case 'act':
        actQ = qid;
        want = { sel: `[data-qid="${qid}"] [data-f="title"]` };
        draw();
        return;
      case 'addq':
        return addQ(el.dataset.t, actQ);
      case 'addmore': {
        const v = await pickType(el, '');
        if (v) addQ(v, actQ);
        return;
      }
      case 'qtype':
        return changeType(qid, el);
      case 'qup':
        return moveQ(qid, -1);
      case 'qdown':
        return moveQ(qid, 1);
      case 'qdup':
        return dupQ(qid);
      case 'qdel':
        return delQ(qid);
      case 'oadd': {
        const n = optsOf(card).length;
        if (n >= LIM.opts) return toast('Up to ' + LIM.opts + ' options');
        return setOpts(card, (o) => o.push(''), n);
      }
      case 'odel': {
        const i = +el.dataset.i,
          left = Math.max(1, optsOf(card).length - 1); // one empty option always stays
        return setOpts(
          card,
          (o) => {
            o.splice(i, 1);
            if (!o.length) o.push('');
          },
          Math.min(i, left - 1),
        );
      }
      case 'othon':
        WSD.setQ(qid, { other: true });
        draw();
        return;
      case 'othoff':
        WSD.setQ(qid, { other: false });
        draw();
        return;
      case 'refresh':
        loadList(true);
        return loadResp(sel);
      case 'download':
        return download(el);
      case 'clear':
        return clearAll();
      case 'mode':
        resp(sel).mode = el.dataset.m;
        paintBody();
        return;
      case 'page': {
        const r = resp(sel);
        r.page = Math.max(0, r.page + (+el.dataset.d || 0));
        paintBody();
        return;
      }
      case 'showall': {
        const r = resp(sel);
        r.all[el.dataset.q] = !r.all[el.dataset.q];
        paintBody();
        return;
      }
      case 'rdel':
        return delAnswer(el.dataset.r);
      case 'rfile':
        return getFile(el.dataset.r, el.dataset.q).catch((e) => toast(e.message));
      case 'regen':
        return linkAct('regen');
      case 'hue':
        WSD.setSv(sel, { hue: +el.dataset.h });
        draw();
        return;
      case 'delsurvey':
        return delSurvey();
      case 'addproj':
        return addToProject(sel, el);
      case 'reloadlink':
        return reloadLink(sel, el.dataset.c);
      case 'reloadall':
        return reloadEverywhere(sel);
      case 'unlink':
        return removeFrom(sel, el.dataset.c);
      case 'consentadd':
        return addConsent(sel, el);
      case 'consentdel':
        return delConsent(sel);
      case 'openproj':
        return openProject(el.dataset.c).catch((x) =>
          toast(x.message || 'That project could not be opened'),
        );
      case 'copyimp': {
        const sv = svOf(sel);
        return copyText(
          '#import "/' + SVL.dataFileName(sv) + '" as ' + mod(sv),
          'Copied the import line',
        );
      }
      case 'fullsection':
        return copyText(fullText(sel), 'Copied');
      case 'overview':
        return copyText('#' + mod(svOf(sel)) + '.overview()', 'Copied');
      case 'allcharts':
        return copyText('#' + mod(svOf(sel)) + '.charts()', 'Copied');
      case 'snip': {
        const i = +el.dataset.i || 0,
          q = el.dataset.q;
        return copyText(snipCode(sel, q, i), 'Copied');
      }
      case 'snipmenu':
        return snipMenu(sel, el.dataset.q, el);
    }
  }
  /* ---------- clicks, typing and dragging ---------- */
  function onClick(e) {
    const el = e.target.closest('[data-a]');
    if (!el || !e.currentTarget.contains(el) || el.matches('input,select,textarea')) return;
    if (el.dataset.a === 'act' && e.target.closest('[data-drag]')) return;
    act(el.dataset.a, el).catch((x) => {
      console.error(x);
      toast((x && x.message) || 'Something went wrong');
    });
  }
  // What a field on the page belongs to: `sf`: a setting of the survey, `oi`: an option (its place
  // in the list) and `f`: a setting of the question `id`.
  function fieldOf(t) {
    const card = t.closest('[data-qid]'),
      { sf, f, oi } = t.dataset;
    return { card, id: card && card.dataset.qid, sf, f, oi: oi == null ? null : +oi };
  }
  // Text is saved a moment after you typed it...
  function onInput(e) {
    const t = e.target;
    if (t.type === 'checkbox' || t.tagName === 'SELECT') return;
    const { card, id, sf, f, oi } = fieldOf(t),
      sid = sel;
    if (sf) {
      const v = svVal(sf, t);
      later('sv:' + sf, () => WSD.sv(sid) && WSD.setSv(sid, { [sf]: v }));
    } else if (card && oi != null) {
      const opts = optsOf(card);
      later('o:' + id, () => WSD.setQ(id, { opts }));
    } else if (card && f) {
      const v = qval(f, t);
      later('q:' + id + ':' + f, () => WSD.setQ(id, { [f]: v }));
    }
  }
  // ...and at once when you leave the field, tick a box or pick from a list.
  function onChange(e) {
    const t = e.target,
      { card, id, sf, f } = fieldOf(t);
    if (t.dataset.a === 'linktoggle') {
      flush();
      linkAct(t.checked ? 'enable' : 'off');
    } else if (sf) {
      flush();
      WSD.setSv(sel, { [sf]: svVal(sf, t) });
      if (sf === 'login' || sf === 'slug') paintBody(); // more on the page depends on these
    } else if (card && f) {
      flush();
      WSD.setQ(id, { [f]: qval(f, t) });
    }
  }
  // Enter in an option adds one below it, Backspace in an empty one removes it. Alt+Up and
  // Alt+Down move the open question.
  function onKey(e) {
    const { card, id, oi } = fieldOf(e.target);
    if (!card) return;
    if (oi != null) {
      const n = optsOf(card).length;
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        flush();
        if (n < LIM.opts) setOpts(card, (o) => o.splice(oi + 1, 0, ''), oi + 1);
      } else if (e.key === 'Backspace' && !e.target.value && n > 1) {
        e.preventDefault();
        flush();
        setOpts(card, (o) => o.splice(oi, 1), Math.max(0, oi - 1));
      }
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      flush();
      moveQ(id, e.key === 'ArrowUp' ? -1 : 1);
    }
  }
  // Several lines pasted in an option become an option each.
  function onPaste(e) {
    const { card, oi } = fieldOf(e.target);
    if (oi == null) return;
    const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (!/\r?\n/.test(text.trim())) return;
    e.preventDefault();
    flush();
    const lines = text
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    setOpts(card, (o) => {
      if (o[oi]) o.splice(oi + 1, 0, ...lines);
      else o.splice(oi, 1, ...lines);
      o.splice(LIM.opts);
    });
  }
  // Changes the options of the question on `card`, and puts the cursor in option `at`.
  function setOpts(card, change, at) {
    const id = card.dataset.qid,
      opts = optsOf(card);
    change(opts);
    WSD.setQ(id, { opts });
    if (at != null) want = { sel: `[data-k="o:${id}:${at}"]` };
    draw();
  }

  // Dragging a question by its dots, to before or after another one.
  function bindDrag(h) {
    const clear = (...names) =>
      names.forEach((n) => h.querySelectorAll('.' + n).forEach((x) => x.classList.remove(n)));
    const cardAt = (e) => e.target.closest && e.target.closest('[data-qid]');
    const upperHalf = (card, e) => {
      const r = card.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    };
    h.addEventListener('dragstart', (e) => {
      const g = e.target.closest && e.target.closest('[data-drag]');
      if (!g) return;
      const card = cardAt(e);
      drag = { id: card.dataset.qid };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-aau-sq', drag.id);
      e.dataTransfer.setData('text/plain', ' ');
      try {
        e.dataTransfer.setDragImage(card, 24, 22);
      } catch {}
      setTimeout(() => card.classList.add('dragging'), 0);
    });
    h.addEventListener('dragover', (e) => {
      const card = drag && cardAt(e);
      if (!card) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      clear('drop-b', 'drop-a');
      if (card.dataset.qid !== drag.id)
        card.classList.add(upperHalf(card, e) ? 'drop-b' : 'drop-a');
    });
    h.addEventListener('drop', (e) => {
      if (!drag) return;
      e.preventDefault();
      const card = cardAt(e),
        id = drag.id;
      drag = null;
      clear('drop-b', 'drop-a', 'dragging');
      if (!card || card.dataset.qid === id) return;
      const recs = WSD.svQs(sel),
        i = recs.findIndex((x) => x.id === card.dataset.qid);
      if (i < 0) return;
      const next = upperHalf(card, e) ? recs[i] : recs[i + 1],
        beforeId = next ? next.id : null;
      if (beforeId === id) return;
      WSD.stop(); // the move is an undo step of its own
      WSD.moveQ(id, beforeId);
      WSD.stop();
      draw();
    });
    h.addEventListener('dragend', () => {
      drag = null;
      clear('drop-b', 'drop-a', 'dragging');
    });
  }
  function bind(h) {
    h.addEventListener('click', onClick);
    h.addEventListener('input', onInput);
    h.addEventListener('change', onChange);
    h.addEventListener('keydown', onKey);
    h.addEventListener('paste', onPaste);
    bindDrag(h);
  }
  /* ---------- keeping an eye on the answers ---------- */
  let unsub = null,
    bt = 0,
    retryT = 0;
  async function loadList(quiet) {
    if (!proj || !proj.canEdit || loadingList) return;
    loadingList = true;
    const pid = proj.id;
    let bad = false;
    try {
      const r = await Promise.race([
        svApi('GET', ''),
        new Promise((_, no) =>
          setTimeout(() => no(new Error('The server is slow to answer')), 15000),
        ),
      ]);
      if (!proj || proj.id !== pid) return;
      list = r;
      listErr = '';
    } catch (e) {
      listErr = e.message || 'Offline';
      bad = true;
    } finally {
      loadingList = false;
    }
    if (bad && !list) {
      clearTimeout(retryT);
      retryT = setTimeout(() => {
        if (!list && proj && WS.on) loadList(true);
      }, 4000);
    }
    if (host && host.isConnected && WS.tab === 'surveys') {
      if (!sel) draw();
      else {
        paintHead();
        if (sub === 'report') paintReport();
      }
    }
  }
  async function tick() {
    if (!proj || !proj.canEdit || !WS.on || document.hidden || !WSD.ready()) return;
    if (!svs().length) return;
    await loadList(true);
    if (WS.tab === 'surveys' && sel && sub === 'answers') {
      const i = info(sel),
        r = resp(sel);
      if (r.rows && i && i.n !== r.rows.length) loadResp(sel, true);
    }
  }
  function opened() {
    host = null;
    list = null;
    listErr = '';
    sel = null;
    sub = 'questions';
    actQ = null;
    R.clear();
    pend.clear();
    loadingList = false;
    clearInterval(pollT);
    pollT = setInterval(tick, 30000);
    if (unsub) unsub();
    unsub = WSD.on((ch) => {
      if (ch.svs || ch.qs) {
        clearTimeout(bt);
        bt = setTimeout(() => {
          if (!list && svs().length && proj && proj.canEdit) loadList(true);
        }, 250);
      }
    });
    setTimeout(() => {
      if (svs().length) loadList(true);
    }, 400);
  }
  function closed() {
    clearInterval(pollT);
    pollT = 0;
    clearTimeout(bt);
    clearTimeout(retryT);
    if (unsub) {
      unsub();
      unsub = null;
    }
    host = null;
    list = null;
    sel = null;
    R.clear();
    pend.clear();
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
  return {
    render(h) {
      host = h;
      if (!h._svb) {
        h._svb = 1;
        bind(h);
      }
      if (!list) loadList(true);
      draw();
    },
    update(ch) {
      if (!host || !host.isConnected) return;
      if (sel && !WSD.sv(sel)) {
        sel = null;
        draw();
        return;
      }
      if (ch && (ch.svs || ch.qs)) {
        if (ch.origin === 'me') {
          paintHead();
          if (!sel) draw();
        } else draw();
      }
    },
    reset() {},
    onShow() {
      if (host && host.isConnected && !host.querySelector('.sv')) draw();
      if (!list) loadList(true);
      else if (!document.hidden) tick();
    },
    onHide() {
      flush();
    },
    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = (e.key || '').toLowerCase();
      if (!sel) {
        if (k === 'n') {
          newSurvey();
          return true;
        }
        return false;
      }
      if (e.key === 'Escape') {
        if (document.querySelector('.ws-pop,.modal')) return false;
        sel = null;
        draw();
        return true;
      }
      if (sub === 'questions' && k === 'n') {
        addQ('choice', actQ);
        return true;
      }
      return false;
    },
    opened,
    closed,
    openSurvey: (id) => {
      WS.show('surveys');
      openId(id);
    },
  };
})();
WS.register({
  id: 'surveys',
  render: WSV.render,
  update: WSV.update,
  onKey: WSV.onKey,
  reset: WSV.reset,
  onShow: WSV.onShow,
  onHide: WSV.onHide,
});
(function () {
  const o = WS.onOpen,
    c = WS.onClose;
  WS.onOpen = function () {
    try {
      WSV.opened();
    } catch (e) {
      console.error(e);
    }
    return o.apply(this, arguments);
  };
  WS.onClose = function () {
    try {
      WSV.closed();
    } catch (e) {
      console.error(e);
    }
    return c.apply(this, arguments);
  };
})();
