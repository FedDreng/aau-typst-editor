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
      `<input type="${secret ? 'password' : 'text'}" value="${esc(value)}" placeholder="${esc(placeholder)}` +
      `" autocomplete="off" spellcheck="false"><div class="row">` +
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
      `<button data-r="x">Cancel</button><button class="${danger ? 'danger' : 'primary'}" data-r="ok">` +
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
      `<input type="text" id="tyc" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Confirm ` +
      `by typing the name"><div class="row"><button data-r="x">Cancel</button>` +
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
      `<b>${esc(title)}</b>${message ? `<p class="mm">${esc(message)}</p>` : ''}<div class="choices">` +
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
async function openTeamSettings(tc, focusInvite) {
  const load = async () => (await api('GET', 'dash?team=' + encodeURIComponent(tc))).team;
  let t = await load();
  return modal((c, done) => {
    c.classList.add('wide');
    let busy = false,
      note = '';
    const paint = () => {
      const own = t.owner;
      c.innerHTML =
        `<b>Team settings</b>` +
        `<div class="sec">Picture and name</div><div class="tpic">` +
        `${teamAvatarHtml(t, 72)}<div style="flex:1;min-width:0">` +
        (own
          ? `<div class="invite"><input type="text" id="tnm" value="${esc(t.name)}` +
            `" maxlength="60" autocomplete="off" spellcheck="false">` +
            `<button class="primary" data-r="rn">Save name</button></div>` +
            `<div style="margin-top:8px"><button data-r="pic">Change picture</button>` +
            (t.av ? '<button data-r="rmpic">Remove picture</button>' : '') +
            `</div>`
          : `<b>${esc(t.name)}</b><p class="mm">Only the team owner can change the name and picture.</p>`) +
        `</div></div>` +
        `<div class="sec">Invite people</div><div class="invite">` +
        `<input type="text" id="iem" placeholder="name@student.aau.dk" autocomplete="off" spellcheck="false">` +
        `<button class="primary" data-r="inv">Invite</button></div>` +
        `<p class="mm" id="imsg">` +
        esc(
          note ||
            'They get the invitation on their Dashboard and join when they accept it. No ' +
              'email is sent, so let them know.',
        ) +
        `</p>` +
        `<div class="sec">Members (${t.members.length})</div><div class="ppl">` +
        t.members
          .map(
            (m) =>
              `<div class="prs">${avatarHtml(m, 32)}<div class="who"><span>` +
              `${esc(m.name)}</span><small>${esc(m.email)}</small></div>` +
              (m.email !== (me && me.email)
                ? `<button data-poke="${esc(m.email)}" data-name="${esc(m.name)}" title="Send a poke">Poke</button>`
                : '') +
              (m.isOwner
                ? '<span class="badge">Owner</span>'
                : own
                  ? `<button data-own="${esc(m.email)}" title="Make this person the owner">Make owner</button>` +
                    `<button data-rm="${esc(m.email)}" title="Remove from team">${IC.x}` +
                    `</button>`
                  : '') +
              `</div>`,
          )
          .join('') +
        `</div>` +
        (t.pending.length
          ? `<div class="sec">Waiting for an answer</div><div class="ppl">` +
            t.pending
              .map(
                (e) =>
                  `<div class="prs"><div class="who"><span>${esc(e)}</span>` +
                  `<small>Invitation sent</small></div><button data-cx="${esc(e)}" title="Cancel invitation">` +
                  `${IC.x}</button></div>`,
              )
              .join('') +
            `</div>`
          : '') +
        `<p class="mm">Everyone in the team can open and edit all of the team's projects. ` +
        `Team code: ${tcReveal(t.code)}</p><div class="row">` +
        (own
          ? '<button class="danger" data-r="del">Delete team</button>'
          : '<button class="danger" data-r="leave">Leave team</button>') +
        `<span style="flex:1"></span>` +
        `<button class="primary" data-r="x">Done</button></div>`;
      c.querySelector('[data-r=x]').onclick = () => done(true);
      const msg = (x) => {
        const m = c.querySelector('#imsg');
        if (m) m.textContent = x;
      };
      const run = (fn) => async () => {
        if (busy) return;
        busy = true;
        try {
          await fn();
          t = await load();
          paint();
          loadDash(true);
        } catch (x) {
          msg(x.message);
          toast(x.message);
        }
        busy = false;
      };
      const ie = c.querySelector('#iem');
      const inv = run(async () => {
        const em = ie.value.trim();
        if (!em) return;
        await api('POST', 'team/' + tc + '/invite', { email: em });
        note = 'Invited ' + em.toLowerCase() + '.';
      });
      c.querySelector('[data-r=inv]').onclick = inv;
      ie.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          inv();
        }
      });
      c.querySelectorAll('[data-cx]').forEach(
        (b) =>
          (b.onclick = run(() =>
            api('DELETE', 'team/' + tc + '/invite?email=' + encodeURIComponent(b.dataset.cx)),
          )),
      );
      c.querySelectorAll('[data-rm]').forEach(
        (b) =>
          (b.onclick = run(async () => {
            if (
              await askConfirm(
                'Remove ' + b.dataset.rm + '?',
                'They lose access to every project in this team.',
                { ok: 'Remove', danger: true },
              )
            )
              await api('POST', 'team/' + tc + '/remove', { email: b.dataset.rm });
          })),
      );
      c.querySelectorAll('[data-own]').forEach(
        (b) =>
          (b.onclick = run(async () => {
            if (
              await askConfirm(
                'Make ' + b.dataset.own + ' the owner?',
                'They get the right to rename the team, change its picture and remove members. ' +
                  'You stay in the team as a member.',
                { ok: 'Make owner' },
              )
            )
              await api('POST', 'team/' + tc + '/owner', { email: b.dataset.own });
          })),
      );
      c.querySelectorAll('[data-poke]').forEach(
        (b) => (b.onclick = () => doPoke(b.dataset.poke, b.dataset.name)),
      );
      const nm = c.querySelector('#tnm');
      if (nm) {
        const rn = run(async () => {
          const v = nm.value.trim();
          if (!v || v === t.name) return;
          await api('PUT', 'team/' + tc, { name: v });
          note = 'Team renamed.';
        });
        c.querySelector('[data-r=rn]').onclick = rn;
        nm.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            rn();
          }
        });
      }
      const pic = c.querySelector('[data-r=pic]');
      if (pic)
        pic.onclick = () => {
          const f = document.createElement('input');
          f.type = 'file';
          f.accept = 'image/*';
          f.onchange = run(async () => {
            const file = f.files[0];
            if (!file) return;
            let b;
            try {
              b = await cropAvatar(file);
            } catch {
              throw new Error('That file could not be read as a picture');
            }
            if (!b) return;
            await api('POST', 'teamavatar/' + tc, await b.arrayBuffer(), 'bin-up');
            note = 'Picture updated.';
          });
          f.click();
        };
      const rp = c.querySelector('[data-r=rmpic]');
      if (rp)
        rp.onclick = run(async () => {
          await api('DELETE', 'teamavatar/' + tc);
          note = 'Picture removed.';
        });
      const dl = c.querySelector('[data-r=del]');
      if (dl)
        dl.onclick = async () => {
          let n = 0;
          try {
            n = ((await api('GET', 'dash?team=' + encodeURIComponent(tc))).docs || []).length;
          } catch {}
          let mode = 'keep';
          if (n) {
            mode = await askChoice(
              'Delete "' + t.name + '"?',
              'The team has ' +
                n +
                ' project' +
                (n === 1 ? '' : 's') +
                '. What should happen to ' +
                (n === 1 ? 'it' : 'them') +
                '?',
              [
                {
                  v: 'keep',
                  t: 'Delete the team, keep the projects',
                  d: 'Each project moves to the personal projects of the person who created it',
                  primary: true,
                },
                {
                  v: 'delete',
                  t: 'Delete the team and ' + (n === 1 ? 'its project' : 'all ' + n + ' projects'),
                  d: 'Whoever created a project can restore it from their own trash for 30 days',
                },
              ],
            );
            if (mode === null) return;
          }
          if (
            !(await askType(
              'Type the team name to delete it',
              mode === 'delete'
                ? 'The team and its ' +
                    n +
                    ' project' +
                    (n === 1 ? '' : 's') +
                    ' disappear for every member. Its canvas, tasks and calendar are deleted for good.'
                : 'The team is removed and its members lose access to it. ' +
                    'Its canvas, tasks and calendar are deleted for good.',
              t.name,
              { ok: 'Delete team' },
            ))
          )
            return;
          try {
            await api('DELETE', 'team/' + tc + '?projects=' + mode);
            done(true);
            setScope('');
            await loadDash();
            toast('Team deleted');
          } catch (x) {
            toast(x.message);
          }
        };
      const lv = c.querySelector('[data-r=leave]');
      if (lv)
        lv.onclick = async () => {
          if (
            !(await askConfirm(
              'Leave "' + t.name + '"?',
              'You can rejoin later with the team code.',
              { ok: 'Leave', danger: true },
            ))
          )
            return;
          try {
            await api('POST', 'team/' + tc + '/leave', {});
            done(true);
            setScope('');
            await loadDash();
          } catch (x) {
            toast(x.message);
          }
        };
      fillAvatars(c);
      if (focusInvite) {
        focusInvite = false;
        ie.focus();
      }
    };
    paint();
  });
}
const openTeamShare = openTeamSettings;
async function shareCurrent() {
  if (proj && proj.team) return openTeamShare(proj.team);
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
