/*
 * Asks people on a phone to put the site on their home screen, where it opens like an app (its name
 * and icon are in page/app.webmanifest). Android's browsers can do it from a button; on an iPhone
 * only the person can, so there it shows how. It asks at most twice, two weeks apart, and never in
 * the app itself. The notes' menu has it too (phone-app.js).
 *
 * On a computer a small button next to the gear tells that there is such an app, with a guide for
 * iPhone and Android (phoneGuide). The button can be switched off; Settings has the guide as well.
 */

const piInApp = () =>
  navigator.standalone === true ||
  ['standalone', 'fullscreen', 'minimal-ui'].some(
    (m) => window.matchMedia && matchMedia(`(display-mode: ${m})`).matches,
  );
// iPhones and iPads (an iPad says it is a Mac, but a Mac has no touch screen)
const piApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let piEvent = null; // the browser's offer to install, kept until our button is pressed
addEventListener('beforeinstallprompt', (e) => {
  if (!qnPhone()) return;
  e.preventDefault(); // no banner of the browser's own as well
  piEvent = e;
  piAsk();
});
addEventListener('appinstalled', () => {
  piEvent = null;
  piClose();
});
const piClose = () => document.querySelectorAll('.pins').forEach((x) => x.remove());

// Asks, when it is time to. Called when the site has started, and when the browser makes its offer.
function piAsk() {
  if (!qnPhone() || piInApp() || !document.body.classList.contains('qnOk') || mode !== 'dash')
    return;
  // elsewhere than on Apple's, no offer means it is there already or can't be done
  if (!piEvent && !piApple()) return;
  const [n, at] = (store.get('aau:install') || '0 0').split(' ').map(Number);
  if (n >= 2 || Date.now() - at < 14 * 864e5) return;
  store.set('aau:install', n + 1 + ' ' + Date.now());
  piShow();
}
// the icon of Apple's Share button
const PI_SHARE =
  '<svg class="wsi" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path d="M12 15V3.5M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2"/></svg>';
function piShow() {
  piClose();
  const steps = piEvent
    ? ''
    : piApple()
      ? `<ol><li>Tap <b>Share</b> ${PI_SHARE} in your browser (it can be under <b>⋯</b>)</li>` +
        `<li>Pick <b>Add to Home Screen</b></li><li>Open it from there and log in once</li></ol>`
      : `<ol><li>Open your browser's menu</li><li>Pick <b>Install</b> or ` +
        `<b>Add to Home screen</b></li></ol>`;
  const el = document.createElement('div');
  el.className = 'pins';
  el.innerHTML =
    `<div role="dialog" aria-modal="true" aria-label="Put it on your home screen">` +
    `<img src="./icons/icon-192.png" alt="" width="60" height="60">` +
    `<h2>Put it on your home screen</h2>` +
    `<p>Then it opens like an app, straight on your notes and without the browser around it.</p>` +
    `${steps}<div class="pinsb">` +
    (piEvent
      ? `<button type="button" data-i="x">Not now</button>` +
        `<button type="button" class="primary" data-i="go">Install</button>`
      : `<button type="button" class="primary" data-i="x">Got it</button>`) +
    `</div></div>`;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-i]');
    if (e.target !== el && !b) return;
    piClose();
    if (!b || b.dataset.i !== 'go' || !piEvent) return;
    const ev = piEvent;
    piEvent = null; // the browser takes it only once
    try {
      await ev.prompt();
    } catch {}
  });
  document.body.appendChild(el);
}

/* ---- on a computer: the button next to the gear, and the guide ---- */
const phoneTipPaint = () =>
  document.body.classList.toggle('phTip', store.get('aau:phonetip') !== '0');
phoneTipPaint();
$('phonetip').onclick = phoneGuide;

const PHONE_STEPS = {
  iphone: () => [
    `Open <b>${esc(location.host)}</b> in Safari`,
    `Tap <b>Share</b> ${PI_SHARE} (it can be under <b>⋯</b>)`,
    'Pick <b>Add to Home Screen</b>, then <b>Add</b>',
    'Open it from your home screen and log in once',
  ],
  android: () => [
    `Open <b>${esc(location.host)}</b> in Chrome`,
    'Tap <b>⋮</b> in the corner',
    'Pick <b>Add to Home screen</b> or <b>Install app</b>',
    'Open it from your home screen',
  ],
};
function phoneGuide() {
  return modal((c, done) => {
    c.classList.add('phg');
    c.innerHTML =
      `<b>Your notes on your phone</b>` +
      `<p class="mm">Write a note on your phone and find it here, under Quick notes. ` +
      `Put the site on your home screen and it works like an app:</p>` +
      `<div class="seg"><button data-k="iphone">iPhone</button>` +
      `<button data-k="android">Android</button></div><ol></ol>` +
      `<label><input type="checkbox"> Don't show this button again</label>` +
      `<p class="mm">You can always find this guide in Settings.</p>` +
      `<div class="row"><button class="primary" data-r="x">Close</button></div>`;
    const pick = (k) => {
      c.querySelectorAll('[data-k]').forEach((b) => {
        b.classList.toggle('on', b.dataset.k === k);
        b.setAttribute('aria-pressed', b.dataset.k === k);
      });
      c.querySelector('ol').innerHTML = PHONE_STEPS[k]()
        .map((x) => `<li>${x}</li>`)
        .join('');
    };
    c.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => pick(b.dataset.k)));
    pick('iphone');
    const off = c.querySelector('input');
    off.checked = store.get('aau:phonetip') === '0';
    off.onchange = () => {
      store.set('aau:phonetip', off.checked ? '0' : '1');
      phoneTipPaint();
    };
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
}
