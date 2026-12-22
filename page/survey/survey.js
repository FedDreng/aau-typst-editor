/* The public page of a survey: loads the questions, shows the form, checks it, sends the answers.
   Plain script, no libraries, no inline code. */
(function () {
  'use strict';
  const app = document.getElementById('app');
  const token = (location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)/) || [])[1] || '';
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const LS = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch {}
    },
  };
  async function call(method, body) {
    const h = {};
    const t = LS.get('aau:token');
    if (t) h.Authorization = 'Bearer ' + t;
    if (body) h['Content-Type'] = 'application/json';
    const r = await fetch('/api/s/' + encodeURIComponent(token), {
      method,
      headers: h,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit',
      cache: 'no-store',
    });
    let j = {};
    try {
      j = await r.json();
    } catch {}
    if (!r.ok) {
      const e = new Error(j.error || 'Something went wrong (' + r.status + ').');
      e.status = r.status;
      e.data = j;
      throw e;
    }
    return j;
  }
  /* An itch.io embed pasted into the author's text, like
     <iframe src="https://itch.io/embed/123" width="552" height="167">…</iframe>,
     becomes a real embed. Only itch.io embed addresses are allowed; any other
     HTML stays plain text. */
  const EMBED = /<iframe\b[^>]*>(?:[\s\S]*?<\/iframe>)?/gi;
  const ITCH = /^https:\/\/itch\.io\/embed(?:-upload)?\/\d+(?:\?[\w=&%.-]*)?$/;
  const attr = (tag, name) => {
    const m = tag.match(
      new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'),
    );
    return m ? (m[1] ?? m[2] ?? m[3]).replace(/&amp;/g, '&') : '';
  };
  const size = (v, lo, hi, d) => {
    const n = parseInt(v, 10);
    return n >= lo ? Math.min(n, hi) : d;
  };
  function embed(tag) {
    const src = attr(tag, 'src');
    if (!ITCH.test(src)) return null;
    const f = el('iframe', 'embed');
    f.src = src;
    f.width = size(attr(tag, 'width'), 50, 1200, 552);
    f.height = size(attr(tag, 'height'), 50, 1000, 167);
    f.title = 'itch.io';
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer';
    f.setAttribute('allowfullscreen', '');
    return f;
  }
  function text(s) {
    const f = document.createDocumentFragment();
    let last = 0,
      m;
    s = String(s || '');
    EMBED.lastIndex = 0;
    while ((m = EMBED.exec(s))) {
      const e = embed(m[0]);
      if (!e) continue;
      f.append(links(s.slice(last, m.index)), e);
      last = m.index + m[0].length;
    }
    f.append(links(s.slice(last)));
    return f;
  }
  /* web addresses in the author's text become links (https and http only) */
  function links(s) {
    const f = document.createDocumentFragment(),
      re = /https?:\/\/[^\s<>"']+/g;
    let last = 0,
      m;
    s = String(s || '');
    while ((m = re.exec(s))) {
      const u = m[0].replace(/[.,;:!?)\]]+$/, '');
      if (m.index > last) f.append(s.slice(last, m.index));
      const a = el('a', null, u);
      a.href = u;
      a.target = '_blank';
      a.rel = 'noopener noreferrer nofollow';
      f.append(a);
      last = m.index + u.length;
      re.lastIndex = last;
    }
    if (last < s.length) f.append(s.slice(last));
    return f;
  }
  function shuffled(a) {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
  }
  let uid = 0;
  const nid = (p) => p + ++uid;

  function render(d) {
    document.title = d.title || 'Survey';
    if (d.hue >= 0) document.documentElement.style.setProperty('--h', String(d.hue));
    app.textContent = '';
    const head = el('div', 'card head');
    head.append(el('h1', null, d.title || 'Survey'));
    if (d.mins > 0)
      head.append(
        el('p', 'time', 'Takes about ' + d.mins + (d.mins === 1 ? ' minute' : ' minutes')),
      );
    if (d.desc) {
      const p = el('p', 'desc');
      p.append(text(d.desc));
      head.append(p);
    }
    app.append(head);

    const block = (cls, msg, btn) => {
      const n = el('div', 'note ' + cls);
      n.append(el('span', null, msg));
      if (btn) n.append(btn);
      return n;
    };
    if (!d.open) {
      app.append(block('warn', d.why || 'This survey is not taking answers right now.'));
      foot();
      return;
    }
    if (d.login && !d.signedIn) {
      const c = el('div', 'card');
      c.append(el('h2', null, 'Sign in to answer'));
      const p = el(
        'p',
        'desc',
        'This survey is only for people with an account on this site (an AAU student ' +
          'account). Your answer is stored without your name or e-mail address; the ' +
          'account is only used so that everyone answers once.',
      );
      const a = el('a', null, 'Open the sign-in page');
      a.href = '/';
      a.className = '';
      const b = el('p');
      b.append(a, ' and come back to this link afterwards.');
      c.append(p, b);
      app.append(c);
      foot();
      return;
    }
    if (d.login && d.done) {
      app.append(block('', 'You have already answered this survey. Thank you!'));
      foot();
      return;
    }
    let form;
    const boxNote =
      d.once && LS.get('aau:sv:' + token)
        ? block(
            '',
            'You already answered this survey on this device.',
            (() => {
              const b = el('button', null, 'Answer again');
              b.type = 'button';
              b.onclick = () => {
                boxNote.remove();
              };
              return b;
            })(),
          )
        : null;
    if (boxNote) app.append(boxNote);
    if (d.login)
      app.append(
        block('', 'You are signed in. Your answer is stored without your name or e-mail address.'),
      );

    form = el('form');
    form.noValidate = true;
    const summary = el('div', 'note warn summary');
    summary.hidden = true;
    summary.tabIndex = -1;
    summary.setAttribute('role', 'alert');
    form.append(summary);
    const getters = new Map(),
      cards = new Map(),
      errs = new Map();
    const reqMark = () => {
      const s = el('span', 'req', '*');
      s.setAttribute('aria-hidden', 'true');
      return s;
    };

    // the consent form: a link to the PDF, and a box to tick before the answers can be sent
    const CQ = { id: '\u0000consent', title: 'Consent form' };
    let agree = null;
    if (d.consent) {
      const c = el('div', 'card q-card consent');
      cards.set(CQ.id, c);
      c.append(el('h2', null, 'Consent form'));
      const p = el('p', 'desc', 'Please read the consent form before you answer. ');
      const a = el('a', null, 'Read the consent form (PDF)');
      a.href = '/api/s/' + encodeURIComponent(token) + '/consent';
      a.target = '_blank';
      a.rel = 'noopener';
      p.append(a);
      const lb = el('label', 'opt');
      agree = el('input');
      agree.type = 'checkbox';
      const err = el('p', 'err');
      err.id = nid('r');
      err.hidden = true;
      errs.set(CQ.id, err);
      agree.setAttribute('aria-describedby', err.id);
      const t = el('span', null, 'I have read the consent form and agree to take part.');
      t.append(reqMark());
      lb.append(agree, t);
      c.append(p, lb, err);
      form.append(c);
      CQ._focus = () => agree.focus();
    }

    for (const q of d.questions || []) {
      if (q.type === 'section') {
        const c = el('div', 'card');
        c.append(el('h2', null, q.title || ''));
        if (q.desc) {
          const p = el('p', 'desc');
          p.append(text(q.desc));
          c.append(p);
        }
        form.append(c);
        continue;
      }
      const card = el('div', 'card q-card');
      cards.set(q.id, card);
      form.append(card);
      const eid = nid('e'),
        hid = nid('h');
      const isGroup = q.type === 'choice' || q.type === 'multi' || q.type === 'scale';
      let titleEl;
      if (isGroup) {
        const fs = el('fieldset');
        const lg = el('legend', null, q.title || '');
        if (q.req) lg.append(reqMark());
        fs.append(lg);
        titleEl = fs;
        card.append(fs);
      } else {
        titleEl = card;
      }
      const help = q.desc
        ? (() => {
            const p = el('p', 'help');
            p.id = hid;
            p.append(text(q.desc));
            return p;
          })()
        : null;
      const host = isGroup ? titleEl : card;
      let control;
      if (!isGroup) {
        const lb = el('label', 'q', q.title || '');
        lb.htmlFor = eid;
        if (q.req) lb.append(reqMark());
        card.append(lb);
      }
      if (help) host.append(help);
      const err = el('p', 'err');
      err.id = nid('r');
      err.hidden = true;
      errs.set(q.id, err);
      const describe = (n) => {
        n.setAttribute('aria-describedby', [help && help.id, err.id].filter(Boolean).join(' '));
      };
      if (q.type === 'short') {
        control = el('input');
        control.type = 'text';
        control.id = eid;
        control.maxLength = 500;
        control.autocomplete = 'off';
        describe(control);
        host.append(control);
        getters.set(q.id, () => control.value.trim());
      } else if (q.type === 'long') {
        control = el('textarea');
        control.id = eid;
        control.maxLength = 5000;
        describe(control);
        host.append(control);
        getters.set(q.id, () => control.value.trim());
      } else if (q.type === 'number') {
        control = el('input');
        control.type = 'text';
        control.inputMode = 'decimal';
        control.id = eid;
        control.autocomplete = 'off';
        describe(control);
        if (q.nmin != null || q.nmax != null) {
          const r = [
            q.nmin != null ? 'from ' + q.nmin : '',
            q.nmax != null ? 'up to ' + q.nmax : '',
          ]
            .filter(Boolean)
            .join(' ');
          control.placeholder = (q.int ? 'Whole number ' : 'Number ') + r;
        }
        host.append(control);
        getters.set(q.id, () => control.value.trim());
      } else if (q.type === 'date') {
        control = el('input');
        control.type = 'date';
        control.id = eid;
        describe(control);
        host.append(control);
        getters.set(q.id, () => control.value);
      } else if (q.type === 'file') {
        // a text file (like a game's log): dropped on the box or chosen with the button. It is
        // read here and sent as text with the other answers.
        const MAX = 2e6;
        let picked = null;
        control = el('input');
        control.type = 'file';
        control.id = eid;
        control.className = 'sr';
        control.accept = '.txt,.log,.csv,.tsv,.json,.xml,.md,.yml,.yaml,.ini,text/*';
        describe(control);
        const zone = el('div', 'dropzone'),
          pick = el('label', 'pickfile', 'Choose a file'),
          what = el('span', 'help', 'or drop it here. Text files up to 2 MB.'),
          chosen = el('div', 'chosen'),
          fname = el('span', 'fname'),
          drop = el('button', 'linkish', 'Remove');
        pick.htmlFor = eid;
        drop.type = 'button';
        chosen.append(fname, drop);
        chosen.hidden = true;
        zone.append(pick, what, chosen);
        host.append(control, zone);
        const kb = (n) =>
          n < 1024
            ? n + ' bytes'
            : n < 1e6
              ? Math.round(n / 1024) + ' KB'
              : (n / 1e6).toFixed(1) + ' MB';
        const show = () => {
          chosen.hidden = !picked;
          pick.textContent = picked ? 'Choose another file' : 'Choose a file';
          what.hidden = !!picked;
          if (picked) fname.textContent = picked.name + ' (' + kb(picked.size) + ')';
        };
        const take = async (f) => {
          setErr(q.id, '');
          if (!f) return;
          if (f.size > MAX) return setErr(q.id, 'That file is too big. The limit is 2 MB.');
          let t = '';
          try {
            t = await f.text();
          } catch {
            return setErr(q.id, 'That file could not be read.');
          }
          if (t.includes('\u0000')) return setErr(q.id, 'That does not look like a text file.');
          picked = { name: f.name, size: f.size, text: t };
          show();
        };
        control.onchange = () => take(control.files[0]).finally(() => (control.value = ''));
        drop.onclick = () => {
          picked = null;
          show();
          control.focus();
        };
        zone.addEventListener('dragover', (e) => {
          e.preventDefault();
          zone.classList.add('over');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('over'));
        zone.addEventListener('drop', (e) => {
          e.preventDefault();
          zone.classList.remove('over');
          take(e.dataTransfer && e.dataTransfer.files[0]);
        });
        getters.set(q.id, () => (picked ? { name: picked.name, text: picked.text } : ''));
      } else if (q.type === 'drop') {
        control = el('select');
        control.id = eid;
        describe(control);
        const o0 = el('option', null, 'Choose…');
        o0.value = '';
        control.append(o0);
        for (const o of q.shuffle ? shuffled(q.opts || []) : q.opts || []) {
          const op = el('option', null, o);
          op.value = o;
          control.append(op);
        }
        host.append(control);
        getters.set(q.id, () => control.value);
      } else if (q.type === 'choice' || q.type === 'multi') {
        const multi = q.type === 'multi',
          name = nid('g');
        const list = el('div');
        list.setAttribute('role', multi ? 'group' : 'radiogroup');
        const inputs = [];
        for (const o of q.shuffle ? shuffled(q.opts || []) : q.opts || []) {
          const lab = el('label', 'opt'),
            inp = el('input');
          inp.type = multi ? 'checkbox' : 'radio';
          inp.name = name;
          inp.value = o;
          describe(inp);
          lab.append(inp, el('span', null, o));
          list.append(lab);
          inputs.push(inp);
        }
        let other = null,
          otherIn = null;
        if (q.other) {
          const lab = el('label', 'opt'),
            inp = el('input');
          inp.type = multi ? 'checkbox' : 'radio';
          inp.name = name;
          inp.value = '\u0000other';
          describe(inp);
          otherIn = el('input', 'oth');
          otherIn.type = 'text';
          otherIn.maxLength = 200;
          otherIn.setAttribute('aria-label', 'Other (write your answer)');
          otherIn.placeholder = 'Other…';
          const sp = el('span');
          sp.append(otherIn);
          lab.append(inp, sp);
          list.append(lab);
          other = inp;
          otherIn.addEventListener('input', () => {
            if (otherIn.value && !inp.checked) {
              inp.checked = true;
            }
          });
          inp.addEventListener('change', () => {
            if (inp.checked) otherIn.focus();
          });
        }
        host.append(list);
        getters.set(q.id, () => {
          const v = [];
          for (const i of inputs) if (i.checked) v.push(i.value);
          if (other && other.checked) {
            const t = otherIn.value.trim();
            if (t) v.push({ o: t });
            else if (!multi) return '';
          }
          return multi ? v : v[0] === undefined ? '' : v[0];
        });
        control = inputs[0] || other;
      } else if (q.type === 'scale') {
        const name = nid('g'),
          lo = q.lo,
          hi = q.hi,
          row = el('div', 'scale');
        if (q.lmin) row.append(el('span', 'end', q.lmin));
        const pills = el('div', 'pills');
        pills.setAttribute('role', 'radiogroup');
        const inputs = [];
        for (let v = lo; v <= hi; v++) {
          const lab = el('label', 'pill'),
            inp = el('input');
          inp.type = 'radio';
          inp.name = name;
          inp.value = String(v);
          inp.setAttribute(
            'aria-label',
            String(v) +
              (v === lo && q.lmin
                ? ' (' + q.lmin + ')'
                : v === hi && q.lmax
                  ? ' (' + q.lmax + ')'
                  : ''),
          );
          describe(inp);
          lab.append(inp, el('span', null, String(v)));
          pills.append(lab);
          inputs.push(inp);
        }
        row.append(pills);
        if (q.lmax) {
          const e = el('span', 'end hi', q.lmax);
          row.append(e);
        }
        host.append(row);
        getters.set(q.id, () => {
          const i = inputs.find((x) => x.checked);
          return i ? +i.value : '';
        });
        control = inputs[0];
      }
      host.append(err);
      q._focus = () => {
        try {
          control && control.focus();
        } catch {}
      };
    }
    // the hidden field that only a program fills in
    const hp = el('div', 'hp');
    hp.setAttribute('aria-hidden', 'true');
    const hpi = el('input');
    hpi.type = 'text';
    hpi.name = 'website';
    hpi.tabIndex = -1;
    hpi.autocomplete = 'off';
    hp.append(hpi);
    form.append(hp);

    const actions = el('div', 'actions');
    const send = el('button', 'primary', 'Submit');
    send.type = 'submit';
    actions.append(send);
    const hint = el('span', 'help', '* Required');
    hint.style.margin = '0';
    if (d.consent || (d.questions || []).some((q) => q.req)) actions.append(hint);
    form.append(actions);
    app.append(form);
    foot();

    const setErr = (id, msg) => {
      const e = errs.get(id),
        c = cards.get(id);
      if (!e || !c) return;
      e.textContent = msg || '';
      e.hidden = !msg;
      c.classList.toggle('bad', !!msg);
      c.querySelectorAll('input,textarea,select').forEach((n) => {
        if (msg) n.setAttribute('aria-invalid', 'true');
        else n.removeAttribute('aria-invalid');
      });
    };
    const empty = (v) => v === '' || v == null || (Array.isArray(v) && !v.length);
    function collect() {
      const a = {},
        bad = [];
      if (agree) {
        setErr(CQ.id, '');
        if (!agree.checked) bad.push([CQ, 'Tick this box to agree before you send your answers.']);
      }
      for (const q of d.questions || []) {
        if (q.type === 'section') continue;
        const v = getters.get(q.id)();
        setErr(q.id, '');
        if (empty(v)) {
          if (q.req) bad.push([q, 'This question is required.']);
          continue;
        }
        if (q.type === 'number') {
          const n = Number(String(v).replace(',', '.'));
          if (!Number.isFinite(n)) {
            bad.push([q, 'Enter a number.']);
            continue;
          }
          if (q.int && !Number.isInteger(n)) {
            bad.push([q, 'Enter a whole number.']);
            continue;
          }
          if (q.nmin != null && n < q.nmin) {
            bad.push([q, 'The number must be at least ' + q.nmin + '.']);
            continue;
          }
          if (q.nmax != null && n > q.nmax) {
            bad.push([q, 'The number must be at most ' + q.nmax + '.']);
            continue;
          }
          a[q.id] = n;
          continue;
        }
        if (q.type === 'multi' && q.maxsel && v.length > q.maxsel) {
          bad.push([q, 'Choose at most ' + q.maxsel + '.']);
          continue;
        }
        a[q.id] = v;
      }
      return { a, bad };
    }
    function showBad(bad) {
      for (const [q, m] of bad) setErr(q.id, m);
      summary.textContent = '';
      summary.hidden = !bad.length;
      if (bad.length) {
        summary.append(
          el(
            'span',
            null,
            bad.length === 1
              ? 'One answer needs your attention:'
              : bad.length + ' answers need your attention:',
          ),
        );
        const ul = el('ul');
        ul.style.margin = '4px 0 0';
        ul.style.paddingLeft = '18px';
        for (const [q] of bad.slice(0, 6)) {
          const li = el('li');
          const a = el('a', null, q.title || 'Question');
          a.href = '#';
          a.onclick = (ev) => {
            ev.preventDefault();
            q._focus && q._focus();
          };
          li.append(a);
          ul.append(li);
        }
        summary.append(ul);
        summary.focus();
        const first = bad[0][0];
        cards.get(first.id).scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => first._focus && first._focus(), 250);
      }
    }
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const { a, bad } = collect();
      showBad(bad);
      if (bad.length) return;
      if (!Object.keys(a).length) {
        summary.textContent = 'Please answer at least one question.';
        summary.hidden = false;
        summary.focus();
        return;
      }
      send.disabled = true;
      send.textContent = 'Sending…';
      try {
        await call('POST', { a, w: hpi.value, consent: !!(agree && agree.checked) });
        if (d.once) LS.set('aau:sv:' + token, String(Date.now()));
        thanks(d);
      } catch (e) {
        send.disabled = false;
        send.textContent = 'Submit';
        if (e.data && e.data.consent && agree) {
          showBad([[CQ, e.message]]);
        } else if (e.data && e.data.qid && cards.has(e.data.qid)) {
          const q = (d.questions || []).find((x) => x.id === e.data.qid);
          showBad([[q, e.message]]);
        } else {
          summary.textContent = e.message;
          summary.hidden = false;
          summary.focus();
        }
      }
    });
  }
  function thanks(d) {
    app.textContent = '';
    document.title = (d.title || 'Survey') + ' · Thank you';
    const c = el('div', 'card thanks');
    c.append(el('div', 'tick', '✓'));
    const h = el('h1', null, 'Thank you!');
    c.append(h);
    const p = el('p');
    p.append(text(d.thanks || 'Your answer has been recorded.'));
    c.append(p);
    if (d.again && !d.once && !d.login) {
      const b = el('button', null, 'Submit another response');
      b.type = 'button';
      b.style.marginTop = '18px';
      b.onclick = () => {
        render(d);
        window.scrollTo(0, 0);
      };
      c.append(b);
    }
    app.append(c);
    foot();
    window.scrollTo(0, 0);
    h.tabIndex = -1;
    h.focus();
  }
  function foot() {
    const f = el(
      'p',
      'foot',
      'This survey was made by a user of this site. Never enter passwords or card numbers in a survey.',
    );
    app.append(f);
  }
  function fail(msg, title) {
    app.textContent = '';
    const c = el('div', 'card');
    c.append(el('h1', null, title || 'This survey is not available'), el('p', 'desc', msg));
    app.append(c);
    foot();
  }
  if (!token) {
    fail('The link looks incomplete.');
  } else
    call('GET')
      .then(render)
      .catch((e) => {
        if (e.status === 404)
          fail(
            'This survey does not exist, or its link was switched off. Ask the person who sent it for a new link.',
          );
        else if (e.status === 429)
          fail(
            'Too many people are opening this survey right now. Try again in a minute.',
            'Please wait a moment',
          );
        else
          fail(
            e.message || 'The survey could not be loaded. Check your connection and try again.',
            'Could not load the survey',
          );
      });
})();
