/*
 * Pictures of people and teams, the account menu, and who you are to the people
 * editing with you.
 */

const avCache = new Map();
const avLoading = new Map(); // pictures being fetched now, so one is never fetched twice at once
// a colour sent by somebody else's browser, if it really is just a colour (else '')
const safeColor = (c) =>
  typeof c === 'string' && /^(#[0-9a-f]{3,8}|hsla?\([\d.\s%,\/]+\))$/i.test(c) ? c : '';
function avatarHtml(u, size) {
  const ini =
    (u.name || u.email || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => Array.from(w)[0] || '')
      .join('')
      .toUpperCase() || '?';
  const col = safeColor(u.color) || colorOf(u.email || u.name || 'x').color;
  return (
    `<span class="av" style="--s:${size}px;background:${col}" ` +
    (u.av ? `data-ah="${esc(u.ah)}" data-av="${esc(u.av)}"` : '') +
    `>${esc(ini)}</span>`
  );
}
function teamAvatarHtml(t, size) {
  const ini =
    (t.name || '?')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .slice(0, 2)
      .toUpperCase() || '#';
  return (
    `<span class="av sq" style="--s:${size}px;background:${colorOf(t.code || t.name).color}" ` +
    (t.av ? `data-tc="${esc(t.code)}" data-av="${esc(t.av)}"` : '') +
    `>${esc(ini)}</span>`
  );
}
function fillAvatars(root) {
  (root || document).querySelectorAll('.av[data-ah],.av[data-tc]').forEach(async (el) => {
    if (el.querySelector('img')) return;
    const tc = el.dataset.tc,
      k = (tc ? 't' + tc : el.dataset.ah) + ':' + el.dataset.av;
    let u = avCache.get(k);
    if (!tc && !/^[0-9a-f]{16}$/.test(el.dataset.ah || '')) return;
    if (!u) {
      if (!avLoading.has(k)) {
        const url =
          (tc ? '/api/teamavatar/' + encodeURIComponent(tc) : '/api/avatar/' + el.dataset.ah) +
          '?v=' +
          encodeURIComponent(el.dataset.av || 0);
        const p = fetch(url, { headers: { Authorization: 'Bearer ' + token } })
          .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
          .catch(() => null)
          .then((got) => {
            avLoading.delete(k);
            if (got) avCache.set(k, got);
            return got;
          });
        avLoading.set(k, p);
      }
      u = await avLoading.get(k);
      if (!u) return;
    }
    if (!el.querySelector('img')) {
      const i = document.createElement('img');
      i.alt = '';
      i.src = u;
      el.appendChild(i);
    }
  });
}
function renderAcct() {
  if (!me) {
    $('acct').style.display = 'none';
    return;
  }
  $('acct').style.display = '';
  $('acctbtn').innerHTML = avatarHtml(me, 32) + seasonHtml(new Date());
  $('acctbtn').title = me.name + ' (' + me.email + ')';
  fillAvatars($('acctbtn'));
}
function openAcctMenu() {
  const m = $('acctmenu');
  m.innerHTML =
    `<div class="amh">${avatarHtml(me, 46)}<div><b>${esc(me.name)}</b><small>${esc(me.email)}</small></div></div>` +
    `<button data-ac="pic">${me.av ? 'Change picture' : 'Upload a picture'}</button>` +
    (me.av ? '<button data-ac="rmpic">Remove picture</button>' : '') +
    `<button data-ac="name">Edit name</button>` +
    `<button data-ac="pw">Change password</button>` +
    `<button data-ac="docs">Documentation</button><hr>` +
    `<button data-ac="out" class="so">Sign out</button>`;
  m.hidden = false;
  $('acctbtn').setAttribute('aria-expanded', 'true');
  fillAvatars(m);
}
const closeAcctMenu = () => {
  $('acctmenu').hidden = true;
  $('acctbtn').removeAttribute('aria-expanded');
};
$('acctbtn').onclick = (e) => {
  e.stopPropagation();
  $('acctmenu').hidden ? openAcctMenu() : closeAcctMenu();
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('#acct')) closeAcctMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAcctMenu();
});
function syncPresenceUser() {
  if (provider) {
    const c = colorOf(me.email);
    provider.awareness.setLocalStateField('user', {
      name: me.name,
      color: c.color,
      colorLight: c.light,
      ah: me.ah,
      av: me.av || 0,
    });
  }
}
async function squarePicture(file) {
  const bmp = await createImageBitmap(file),
    side = Math.min(bmp.width, bmp.height),
    cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  cv.getContext('2d').drawImage(
    bmp,
    (bmp.width - side) / 2,
    (bmp.height - side) / 2,
    side,
    side,
    0,
    0,
    256,
    256,
  );
  const blob = (t) => new Promise((r) => cv.toBlob(r, t, 0.88));
  let b = await blob('image/png');
  if (!b || b.size > 250000) b = await blob('image/jpeg');
  return b;
}
$('avin').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const b = await cropAvatar(f);
    if (!b) return;
    const r = await api('POST', 'avatar', await b.arrayBuffer(), 'bin-up');
    me.ah = r.ah;
    me.av = r.av;
    renderAcct();
    syncPresenceUser();
    toast('Profile picture updated');
  } catch (x) {
    toast(
      x.message && !/bitmap|decode|source/i.test(x.message)
        ? x.message
        : 'That file could not be read as a picture',
    );
  }
};
$('acctmenu').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ac]');
  if (!b) return;
  const a = b.dataset.ac;
  closeAcctMenu();
  try {
    if (a === 'pic') $('avin').click();
    else if (a === 'docs') window.open('/docs', '_blank', 'noopener');
    else if (a === 'rmpic') {
      const r = await api('DELETE', 'avatar');
      me.ah = r.ah;
      me.av = 0;
      renderAcct();
      syncPresenceUser();
      toast('Picture removed');
    } else if (a === 'name') {
      const n = await askText('Your name', { value: me.name, ok: 'Save' });
      if (!n) return;
      const r = await api('PUT', 'me', { name: n });
      me.name = r.name;
      renderAcct();
      syncPresenceUser();
    } else if (a === 'pw') changePassword();
    else if (a === 'out') logout();
  } catch (x) {
    toast(x.message);
  }
});
// Change password (account menu): your current password and the new one twice. A mistake is shown
// in the dialog so nothing has to be typed again. The server signs out your other devices.
const changePassword = () =>
  modal((c, done) => {
    c.innerHTML =
      '<b>Change password</b>' +
      `<input type="email" autocomplete="username" value="${esc(me.email)}" hidden>` + // for password managers
      '<input type="password" data-f="cur" placeholder="Current password" autocomplete="current-password">' +
      '<input type="password" data-f="new" placeholder="New password (at least 8 characters)" autocomplete="new-password">' +
      '<input type="password" data-f="rep" placeholder="New password again" autocomplete="new-password">' +
      '<p class="mm">You stay signed in here and are signed out on your other devices.</p>' +
      '<p class="mm merr" role="alert" hidden></p>' +
      '<div class="row"><button data-r="x">Cancel</button>' +
      '<button class="primary" data-r="ok">Change password</button></div>';
    const f = (n) => c.querySelector(`[data-f=${n}]`),
      err = c.querySelector('.merr'),
      ok = c.querySelector('[data-r=ok]');
    const fail = (msg, field) => {
      err.textContent = msg;
      err.hidden = false;
      field.focus();
      field.select();
    };
    const go = async () => {
      if (ok.disabled) return; // already sending
      const cur = f('cur').value,
        pw = f('new').value;
      if (!cur) return fail('Type your current password', f('cur'));
      if (pw.length < 8) return fail('The new password must be at least 8 characters', f('new'));
      if (pw !== f('rep').value) return fail('The two new passwords are not the same', f('rep'));
      ok.disabled = true;
      try {
        await api('PUT', 'password', { current: cur, password: pw });
        done(true);
        toast('Password changed');
      } catch (x) {
        fail(x.message, /current|wrong/i.test(x.message) ? f('cur') : f('new'));
      }
      ok.disabled = false;
    };
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        go();
      }
    });
    ok.onclick = go;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    f('cur').focus();
  });
function colorOf(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return { color: `hsl(${hue} 70% 45%)`, light: `hsl(${hue} 70% 45% / .25)` };
}
