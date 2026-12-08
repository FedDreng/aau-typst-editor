/*
 * Pictures of people and teams, the account menu, and who you are to the people
 * editing with you.
 */

const avCache = new Map();
function avatarHtml(u, size) {
  const ini =
    (u.name || u.email || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => Array.from(w)[0] || '')
      .join('')
      .toUpperCase() || '?';
  const col =
    typeof u.color === 'string' && /^(#[0-9a-f]{3,8}|hsla?\([\d.\s%,\/]+\))$/i.test(u.color)
      ? u.color
      : colorOf(u.email || u.name || 'x').color;
  return `<span class="av" style="--s:${size}px;background:${col}" ${u.av ? `data-ah="${esc(u.ah)}" data-av="${esc(u.av)}"` : ''}>${esc(ini)}</span>`;
}
function teamAvatarHtml(t, size) {
  const ini =
    (t.name || '?')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .slice(0, 2)
      .toUpperCase() || '#';
  return `<span class="av sq" style="--s:${size}px;background:${colorOf(t.code || t.name).color}" ${t.av ? `data-tc="${esc(t.code)}" data-av="${esc(t.av)}"` : ''}>${esc(ini)}</span>`;
}
function fillAvatars(root) {
  (root || document).querySelectorAll('.av[data-ah],.av[data-tc]').forEach(async (el) => {
    if (el.querySelector('img')) return;
    const tc = el.dataset.tc,
      k = (tc ? 't' + tc : el.dataset.ah) + ':' + el.dataset.av;
    let u = avCache.get(k);
    if (!tc && !/^[0-9a-f]{16}$/.test(el.dataset.ah || '')) return;
    if (!u) {
      try {
        const r = await fetch(
          (tc ? '/api/teamavatar/' + encodeURIComponent(tc) : '/api/avatar/' + el.dataset.ah) +
            '?v=' +
            encodeURIComponent(el.dataset.av || 0),
          { headers: { Authorization: 'Bearer ' + token } },
        );
        if (!r.ok) return;
        u = URL.createObjectURL(await r.blob());
        avCache.set(k, u);
      } catch {
        return;
      }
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
  $('acctbtn').innerHTML = avatarHtml(me, 32);
  $('acctbtn').title = me.name + ' (' + me.email + ')';
  fillAvatars($('acctbtn'));
}
function openAcctMenu() {
  const m = $('acctmenu');
  m.innerHTML =
    `<div class="amh">${avatarHtml(me, 46)}<div><b>${esc(me.name)}</b><small>${esc(me.email)}</small></div></div>` +
    `<button data-ac="pic">${me.av ? 'Change picture' : 'Upload a picture'}</button>` +
    (me.av ? '<button data-ac="rmpic">Remove picture</button>' : '') +
    `<button data-ac="name">Edit name</button><button data-ac="docs">Documentation</button><hr><button data-ac="out" class="so">Sign out</button>`;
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
    } else if (a === 'out') logout();
  } catch (x) {
    toast(x.message);
  }
});
function colorOf(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return { color: `hsl(${hue} 70% 45%)`, light: `hsl(${hue} 70% 45% / .25)` };
}
