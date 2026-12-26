/*
 * Asks people on a phone to put the site on their home screen, where it opens like an app (its name
 * and icon are in page/app.webmanifest). Android's browsers can do it from a button; on an iPhone
 * only the person can, so there it shows how. It asks at most twice, two weeks apart, and never in
 * the app itself. The notes' menu has it too (phone-app.js).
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
function piShow() {
  piClose();
  const share =
      '<svg class="wsi" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 15V3.5M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2"/></svg>',
    steps = piEvent
      ? ''
      : piApple()
        ? `<ol><li>Tap <b>Share</b> ${share} in your browser (it can be under <b>⋯</b>)</li>` +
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
