/*
 * The window to add a source to the list (sources.js), or to change one. A new
 * one starts with a search box that takes a title, a DOI, an ISBN or a link:
 * the server finds the details (server/lookup.js) and they are filled in below.
 * What it cannot find can be typed in by hand.
 */

const WSSF = (function () {
  const MAX = 2000; // sources in one workspace
  const LABEL = {
    booktitle: 'Book / proceedings',
    date: 'Date',
    doi: 'DOI',
    isbn: 'ISBN',
    school: 'University',
  };
  // kinds the form has no button for, until something of that kind is found
  const KIND = { incollection: 'Book chapter', phdthesis: 'PhD thesis' };
  const { authors, by, splitTags, tagsOf, title, venue } = SRCI;
  const have = (f) => WSD.srcs().find((s) => BIBLIB.same(s.f, f));

  /* ---- what the window looks like ---- */
  // the fields of a kind of source, and whatever else this one has
  function fieldsOf(type, f) {
    const list = (BIBT[type] || BIBT.misc).f.filter(([k]) => !(k === 'year' && f.date)),
      known = new Set(list.map(([k]) => k));
    for (const k of Object.keys(f))
      if (!known.has(k)) list.push([k, LABEL[k] || k[0].toUpperCase() + k.slice(1)]);
    if (!known.has('url') && !f.url) list.push(['url', 'Link', 'https://']);
    return list;
  }
  function kindsHtml(type) {
    const kinds = Object.entries(BIBT).map(([k, t]) => [k, t.label]);
    // another kind, found or from an imported file, stays as it is
    if (!BIBT[type]) kinds.push([type, KIND[type] || type]);
    return kinds
      .map(
        ([k, l]) =>
          `<button data-k="${esc(k)}" class="${k === type ? 'on' : ''}">${esc(l)}</button>`,
      )
      .join('');
  }
  const fieldHtml = ([k, l, p], f) =>
    `<label>${esc(l)}<input type="text" data-f="${esc(k)}" value="${esc(f[k] || '')}" ` +
    `placeholder="${esc(p || '')}" autocomplete="off" spellcheck="false"></label>`;
  const findHtml = (w) =>
    `<div class="bibdoi"><input type="text" class="sr-find" value="${esc(w.asked)}" ` +
    `placeholder="Title, DOI, ISBN or link" aria-label="Title, DOI, ISBN or link" ` +
    `autocomplete="off" spellcheck="false"><button data-r="find">Find</button></div>`;
  function foundHtml(w) {
    const one = ({ type, ...f }, i) => {
      const s = { type, f },
        kind = BIBT[type] ? BIBT[type].label : KIND[type],
        about = [by(s), f.year, venue(s), kind, f.edition && `edition ${f.edition}`];
      return (
        `<button data-i="${i}"><b>${esc(title(s))}</b><span>` +
        esc(about.filter(Boolean).join(' · ')) +
        (have(f) ? ` · <em>in the list already</em>` : '') +
        `</span></button>`
      );
    };
    return (
      `<div class="sr-found">${w.found.map(one).join('')}</div>` +
      `<div class="row"><button data-r="x">Cancel</button>` +
      `<button data-r="hand">None of these</button></div>`
    );
  }
  const formHtml = (w) =>
    `<div class="bibk">${kindsHtml(w.type)}</div><div class="bibf">` +
    fieldsOf(w.type, w.f)
      .map((x) => fieldHtml(x, w.f))
      .join('') +
    `<label>Tags, with commas between<input type="text" class="sr-tags" ` +
    `value="${esc(w.tags)}" placeholder="method, interviews" autocomplete="off"></label>` +
    `</div><div class="row">` +
    (w.found ? `<button data-r="back" class="sr-again">Back to the results</button>` : '') +
    `<button data-r="x">Cancel</button>` +
    `<button class="primary" data-r="ok">${w.old ? 'Save' : 'Add source'}</button></div>`;
  const windowHtml = (w) =>
    `<b>${w.old ? 'Edit source' : 'Add a source'}</b>` +
    (w.old ? '' : findHtml(w)) +
    `<p class="mm" role="status"${w.say ? '' : ' hidden'}>${esc(w.say)}</p>` +
    (w.choosing ? foundHtml(w) : formHtml(w));

  /* ---- finding the details ---- */
  // fills in the form with what was found
  function fill(w, { type, ...f }) {
    w.type = type;
    w.f = f;
    w.filled = true;
    if (f.doi) delete f.url; // (it is the DOI once more)
    w.choosing = false;
    w.say =
      type === 'book' ? 'Check that the year and edition are the ones of the book you have.' : '';
  }
  // Typing the rest by hand: what somebody typed stays, what belongs to an earlier answer goes.
  function byHand(w, f) {
    w.f = { ...(w.filled ? {} : w.f), ...f };
    w.filled = w.choosing = false;
    w.say = '';
  }
  // a page on the web: only its address is known
  function fillLink(w, url) {
    fill(w, { type: 'online', url, urldate: new Date().toLocaleDateString('sv') });
    w.say = 'Now write the title of the page, and who made it.';
  }
  async function find(w) {
    const q = w.asked.trim(),
      link = /^(https?:\/\/|www\.)\S+$/i.test(q) && q.replace(/^www\./i, 'https://$&');
    w.found = null;
    if (link && !/\/10\.\d{4,9}(\/|%2F)/i.test(link)) return fillLink(w, link);
    const { kind, list } = await api('GET', 'cite?q=' + encodeURIComponent(link || q));
    if (kind !== 'title' && list.length) return fill(w, list[0]);
    w.choosing = list.length > 0;
    if (w.choosing) {
      w.found = list;
      w.say = 'Choose the right one:';
    } else if (link) fillLink(w, link);
    else if (kind === 'title') {
      byHand(w, { title: q });
      w.say = 'Nothing found. Try the title with the author’s last name, or fill it in here.';
    } else if (kind === 'isbn') {
      byHand(w, { isbn: q.replace(/^isbn\S*\s+/i, '') });
      w.type = 'book';
      w.say = 'That ISBN was not found. Try the title, or fill it in here.';
    } else {
      byHand(w, { doi: q });
      w.say = 'That DOI was not found. Try the title, or fill it in here.';
    }
  }

  /* ---- the window ---- */
  // puts what the window says into the list. → its id, or null after saying what is wrong
  function save(w, c) {
    const s = BIBLIB.clean({ type: w.type, key: w.old && w.old.key, f: w.f });
    if (!s.f.title) {
      toast('Give it a title');
      c.querySelector('[data-f=title]').focus();
      return null;
    }
    const twin = have(s.f),
      t = splitTags(w.tags),
      tags = t.length ? t : null;
    if (twin && !(w.old && twin.id === w.old.id)) {
      toast('This source is in the list already');
      return null;
    }
    if (w.old) {
      WSD.stop();
      WSD.setSrc(w.old.id, { type: s.type, f: s.f, tags });
      return w.old.id;
    }
    if (WSD.srcs().length >= MAX) {
      toast(`A list can hold ${MAX} sources`);
      return null;
    }
    s.key = BIBLIB.okKey(
      bibKey({ author: authors(s), title: title(s), year: BIBLIB.yearOf(s.f) }),
    );
    WSD.stop();
    return (WSD.addSrcs([{ ...s, tags }]) || [])[0];
  }
  // `id`: the source to change, or nothing for a new one, which gets `tag`. → its id
  const open = (id, tag) =>
    modal((c, done) => {
      c.classList.add('wide');
      const old = id ? WSD.src(id) : null,
        w = {
          old,
          type: old ? old.type : 'article',
          f: { ...(old ? old.f : {}) },
          tags: old ? tagsOf(old).join(', ') : tag,
          asked: '', // what is in the search box
          found: null, // the answers to a title
          choosing: false, // whether they are shown in place of the form
          filled: false, // whether the form has what was found, not what was typed
          say: '', // a line above the form
        };
      const draw = (focus) => {
        c.innerHTML = windowHtml(w);
        const to = c.querySelector(focus);
        if (to) to.focus();
      };
      const read = () => {
        c.querySelectorAll('[data-f]').forEach((i) => (w.f[i.dataset.f] = i.value));
        for (const [cls, k] of [
          ['.sr-tags', 'tags'],
          ['.sr-find', 'asked'],
        ])
          if (c.querySelector(cls)) w[k] = c.querySelector(cls).value;
      };
      const search = async () => {
        const b = c.querySelector('[data-r=find]');
        read();
        if (!w.asked.trim() || b.disabled) return;
        b.disabled = true;
        b.textContent = 'Searching…';
        try {
          await find(w);
          draw(w.choosing ? '[data-i]' : w.f.title ? '[data-r=ok]' : '[data-f=title]');
        } catch (x) {
          toast(x.message);
          b.disabled = false;
          b.textContent = 'Find';
        }
      };
      const submit = () => {
        read();
        const nu = save(w, c);
        if (nu) done(nu);
      };
      c.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const a = b.dataset.r;
        if (a === 'x') return done(null);
        if (a === 'find') return search();
        if (a === 'ok') return submit();
        read();
        if (b.dataset.k) {
          w.type = b.dataset.k;
          draw(`[data-k="${w.type}"]`);
        } else if (b.dataset.i) {
          fill(w, w.found[b.dataset.i]);
          draw('[data-r=ok]');
        } else if (a === 'back') {
          w.choosing = true;
          w.say = 'Choose the right one:';
          draw('[data-i]');
        } else if (a === 'hand') {
          byHand(w, { title: w.asked.trim() });
          draw('[data-f=author]');
        }
      });
      c.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        if (e.target.classList.contains('sr-find')) search();
        else submit();
      });
      draw(old ? '[data-f=title]' : '.sr-find');
    });

  return { MAX, have, open };
})();
