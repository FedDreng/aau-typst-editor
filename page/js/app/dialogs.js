/*
 * Dialogs the page draws instead of the browser's prompt and confirm: asking for
 * text, a choice or a yes (also one you type), a new project from a template,
 * team settings and sharing.
 */

function modal(build) {
  return new Promise((res) => {
    const prev = document.activeElement;
    const o = document.createElement('div');
    o.className = 'modal';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    const c = document.createElement('div');
    c.className = 'card';
    o.appendChild(c);
    const kd = (e) => {
      if ([...document.querySelectorAll('.modal')].pop() !== o) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        done(null);
      } else if (e.key === 'Tab') {
        const f = [
          ...c.querySelectorAll(
            'button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])',
          ),
        ].filter((x) => !x.disabled && !x.hidden && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    const done = (v) => {
      if (c._beforeClose) {
        const f = c._beforeClose;
        c._beforeClose = null;
        try {
          f(v);
        } catch {}
      }
      document.removeEventListener('keydown', kd, true);
      o.remove();
      try {
        if (prev && prev.isConnected && prev.focus) prev.focus();
      } catch {}
      res(v);
    };
    document.addEventListener('keydown', kd, true);
    o.addEventListener('mousedown', (e) => {
      if (e.target === o) done(null);
    });
    document.body.appendChild(o);
    build(c, done);
    const h = c.querySelector('b');
    if (h) {
      h.id = 'mdl' + Math.random().toString(36).slice(2, 8);
      o.setAttribute('aria-labelledby', h.id);
    }
  });
}
const askText = (
  title,
  {
    value = '',
    placeholder = '',
    ok = 'OK',
    label = '',
    secret = false,
    alt = '',
    altEnd = '',
  } = {},
) =>
  modal((c, done) => {
    c.innerHTML =
      `<b>${esc(title)}</b>` +
      (label ? `<p class="mm">${esc(label)}</p>` : '') +
      `<input type="${secret ? 'password' : 'text'}" value="${esc(value)}" ` +
      `placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"><div class="row">` +
      `<button data-r="x">Cancel</button>` +
      (alt ? `<button data-r="alt">${esc(alt)}</button>` : '') +
      `<button class="primary" data-r="ok">${esc(ok)}</button></div>`;
    const i = c.querySelector('input');
    i.focus();
    i.select();
    // alt: a second way to answer; its answer is the text with altEnd added (for the New file
    // dialog: "Create folder" answers "name/", and a name ending in / is a folder)
    const go = (end = '') => {
      const v = i.value.trim();
      if (v) done(v.endsWith(end) ? v : v + end);
      else i.focus();
    };
    if (alt) c.querySelector('[data-r=alt]').onclick = () => go(altEnd);
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        go();
      }
    });
    c.querySelector('[data-r=ok]').onclick = () => go();
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
const askConfirm = async (title, message, { ok = 'OK', danger = false } = {}) =>
  (await modal((c, done) => {
    c.innerHTML =
      `<b>${esc(title)}</b><p class="mm">${esc(message)}</p><div class="row">` +
      `<button data-r="x">Cancel</button><button class="${danger ? 'danger' : 'primary'}" ` +
      `data-r="ok">` +
      `${esc(ok)}</button></div>`;
    const b = c.querySelector('[data-r=ok]');
    b.focus();
    b.onclick = () => done(true);
    c.querySelector('[data-r=x]').onclick = () => done(null);
  })) === true;
// A yes that has to be typed, for things that are hard to take back (deleting a team, moving a
// project to another team). The button only works once `word` is typed exactly.
const askType = (title, message, word, { ok = 'Delete', danger = true } = {}) =>
  modal((c, done) => {
    c.innerHTML =
      `<b>${esc(title)}</b><p class="mm">${esc(message)}</p>` +
      `<p class="mm">Type <b class="tword"></b> to confirm.</p>` +
      `<input type="text" id="tyc" autocomplete="off" autocapitalize="off" spellcheck="false" ` +
      `aria-label="Confirm by typing the name"><div class="row">` +
      `<button data-r="x">Cancel</button>` +
      `<button class="${danger ? 'danger' : 'primary'}" data-r="ok" disabled>` +
      `${esc(ok)}</button></div>`;
    c.querySelector('.tword').textContent = word;
    const i = c.querySelector('#tyc'),
      b = c.querySelector('[data-r=ok]'),
      same = () => i.value.trim() === String(word).trim();
    i.addEventListener('input', () => {
      b.disabled = !same();
    });
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && same()) {
        e.preventDefault();
        done(true);
      }
    });
    b.onclick = () => {
      if (same()) done(true);
    };
    c.querySelector('[data-r=x]').onclick = () => done(null);
    setTimeout(() => i.focus(), 30);
  }).then((v) => v === true);
const askChoice = (title, message, options) =>
  modal((c, done) => {
    c.innerHTML =
      `<b>${esc(title)}</b>${message ? `<p class="mm">${esc(message)}</p>` : ''}` +
      `<div class="choices">` +
      options
        .map(
          (o, i) =>
            `<button class="${o.primary ? 'primary' : ''}" data-i="${i}">${esc(o.t)}` +
            `${o.d ? `<small>${esc(o.d)}</small>` : ''}</button>`,
        )
        .join('') +
      '</div><div class="row"><button data-r="x">Cancel</button></div>';
    c.querySelectorAll('[data-i]').forEach(
      (b) => (b.onclick = () => done(options[+b.dataset.i].v)),
    );
    c.querySelector('[data-r=x]').onclick = () => done(null);
    (c.querySelector('.primary') || c.querySelector('button')).focus();
  });
let tplCache = null;
async function getTemplates() {
  if (!tplCache) {
    try {
      tplCache = await api('GET', 'templates');
    } catch {
      tplCache = [];
    }
  }
  return tplCache;
}
async function askNewProject(pre) {
  const tpls = await getTemplates();
  return modal((c, done) => {
    const opts = [
      { id: '', name: 'Blank project', description: 'A single main.typ with a short example.' },
    ].concat(tpls);
    let sel = opts.some((o) => o.id === pre) ? pre : '';
    c.classList.add('wide');
    c.innerHTML =
      `<b>New project</b>` +
      `<input type="text" value="Untitled project" autocomplete="off" spellcheck="false">` +
      `<div class="sec">Start from</div><div class="tpls">` +
      opts
        .map(
          (o) =>
            `<button class="tpl ${o.id === sel ? 'on' : ''}" data-t="${esc(o.id)}">` +
            `<b>${esc(o.name)}</b><small>${esc(o.description)}</small></button>`,
        )
        .join('') +
      `</div><div class="row"><button data-r="x">Cancel</button>` +
      `<button class="primary" data-r="ok">Create</button></div>`;
    const i = c.querySelector('input');
    i.focus();
    i.select();
    c.querySelectorAll('.tpl').forEach(
      (b) =>
        (b.onclick = () => {
          sel = b.dataset.t;
          c.querySelectorAll('.tpl').forEach((x) => x.classList.toggle('on', x === b));
        }),
    );
    const go = () => {
      const v = i.value.trim();
      if (v) done({ title: v, template: sel });
      else i.focus();
    };
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        go();
      }
    });
    c.querySelector('[data-r=ok]').onclick = go;
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
}
async function shareCurrent() {
  if (proj && proj.team) return openTeamSettings(proj.team);
  const v = await askChoice(
    'Sharing works through teams',
    'This project is personal. Invite people to a team on the project overview, ' +
      'and create projects inside that team to share them with its members. You ' +
      'can also share a view-only link.',
    [{ v: 'link', t: 'Copy view-only link', primary: true }],
  );
  if (v === 'link') {
    try {
      await navigator.clipboard.writeText(
        location.origin + location.pathname + '#' + proj.viewCode,
      );
      toast('Copied view-only link');
    } catch {
      toast('Could not copy');
    }
  }
}
const askSelect = (title, opts, cur, ok) =>
  modal((c, done) => {
    let val = cur;
    c.classList.add('ddcard');
    c.innerHTML = `<b>${esc(title)}</b>${ddHtml(
      'asksel',
      opts.map((x) => [x.v, x.t]),
      cur,
    )}<div class="row"><button data-r="x">Cancel</button><button class="primary" data-r="ok">${esc(ok)}</button></div>`;
    ddOn.asksel = (v) => {
      val = v;
    };
    c.querySelector('.ddb').focus();
    c.querySelector('[data-r=ok]').onclick = () => done(val);
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
