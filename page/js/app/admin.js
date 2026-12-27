/*
 * Admin tools, for the people in ADMIN_EMAILS: everybody with an account, who
 * else may sign up, and the backup (server/api/admin.js).
 */

function adminHtml(d) {
  const user = (u) =>
    `<div class="inb"><div class="who"><b>${esc(u.name)}</b><small>` +
    `${esc(u.email)} · ${u.projects} project${u.projects === 1 ? '' : 's'}` +
    `${u.gh ? ' · GitHub' : ''}</small></div>` +
    (u.email === me.email
      ? ''
      : `<button data-rpw="${esc(u.email)}">Reset password</button>` +
        `<button data-del="${esc(u.email)}">Delete</button>`) +
    `</div>`;
  return (
    `<b>Admin tools</b><p class="mm">${d.users.length} users · ${d.projects} projects · ` +
    `${d.teams} teams · data ${(d.size / 1048576).toFixed(1)} MB · ` +
    `${d.backups} daily backups kept</p>` +
    `<div class="adm">${d.users.map(user).join('')}</div>` +
    `<div class="adal"><p class="mm"><b>Allowed emails</b></p>` +
    `<p class="mm" id="admad"></p><div class="adlist" id="admal"></div>` +
    `<form class="adadd" id="admaf"><input type="email" id="admae" ` +
    `placeholder="friend@example.com" autocomplete="off" aria-label="Email to allow">` +
    `<button type="submit" class="primary">Allow</button></form></div>` +
    `<div class="row" style="margin-top:12px">` +
    `<button id="admb">Download full backup</button>` +
    `<button id="admx">Overview (JSON)</button>` +
    `<button data-r="x">Close</button></div>`
  );
}
// `r`: { domain, env, list }: who may sign up, by the server's settings and as added here
function adminAllowedHtml(r) {
  const fixed = (e) =>
    `<div class="adr"><span>${esc(e)}</span><small>set on the server</small></div>`;
  const added = (e) =>
    `<div class="adr"><span>${esc(e)}</span><button type="button" data-ral="${esc(e)}" ` +
    `aria-label="Remove ${esc(e)}">Remove</button></div>`;
  if (!r.env.length && !r.list.length) return '<p class="mm">Nobody added yet.</p>';
  return r.env.map(fixed).join('') + r.list.map(added).join('');
}
// a file from the server that only an administrator may have
async function adminDownload(what, name) {
  const r = await fetch('/api/admin/' + what, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || 'The download failed');
  }
  dl(name, await r.blob());
}

async function adminTools() {
  let d;
  try {
    d = await api('GET', 'admin/users');
  } catch (x) {
    return toast(x.message);
  }
  await modal((c, done) => {
    c.classList.add('wide');
    c.innerHTML = adminHtml(d);
    // what a click does; if it goes wrong, it says why
    const click = (sel, fn) =>
      c.querySelectorAll(sel).forEach((b) => {
        b.onclick = () => Promise.resolve(fn(b)).catch((x) => toast(x.message));
      });

    const showAllowed = (r) => {
      c.querySelector('#admad').textContent =
        'These addresses can sign up and be invited to teams' +
        (r.domain ? ' even though they are not @' + r.domain : '') +
        '.';
      c.querySelector('#admal').innerHTML = adminAllowedHtml(r);
      click('[data-ral]', async (b) =>
        showAllowed(await api('DELETE', 'admin/allowed/' + encodeURIComponent(b.dataset.ral))),
      );
    };
    api('GET', 'admin/allowed')
      .then(showAllowed)
      .catch((x) => toast(x.message));
    c.querySelector('#admaf').onsubmit = async (e) => {
      e.preventDefault();
      const input = c.querySelector('#admae'),
        email = input.value.trim();
      if (!email) return;
      try {
        showAllowed(await api('POST', 'admin/allowed', { email }));
        input.value = '';
      } catch (x) {
        toast(x.message);
      }
    };

    click('[data-r=x]', () => done(null));
    click('#admx', () => adminDownload('export', 'aau-typst-overview.json'));
    click('#admb', () => {
      toast('Preparing the backup…');
      const day = new Date().toISOString().slice(0, 10);
      return adminDownload('backup', 'aau-typst-backup-' + day + '.tar.gz');
    });
    click('[data-rpw]', async ({ dataset: { rpw: email } }) => {
      const sure = await askConfirm(
        'Reset the password for ' + email + '?',
        'They will be logged out.',
        { ok: 'Reset', danger: true },
      );
      if (!sure) return;
      const r = await api('POST', 'admin/resetpw/' + encodeURIComponent(email), {});
      await askText('Temporary password', {
        value: r.password,
        label: 'Send it to ' + email + ' and ask them to change it.',
        ok: 'Done',
      });
    });
    click('[data-del]', async (b) => {
      const email = b.dataset.del;
      const sure = await askConfirm(
        'Delete the account ' + email + '?',
        'Their projects stay on the server.',
        { ok: 'Delete', danger: true },
      );
      if (!sure) return;
      await api('DELETE', 'admin/user/' + encodeURIComponent(email));
      b.closest('.inb').remove();
    });
  });
}
