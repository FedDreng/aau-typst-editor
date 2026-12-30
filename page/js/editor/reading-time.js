/*
 * Reading and reviewing count as time in Wrapped too, not only typing. While a
 * project is on the screen and you are busy in it, the page tells the server
 * so twice a minute; the server counts the minutes (server/activity.js).
 */

// This long after you last touched anything, you have probably walked away. Reading a page takes
// about two minutes, so somebody who reads and scrolls never gets here.
const READING_PAUSE = 5 * 60e3;
let lastTouch = 0;

// (no 'scroll': the page also scrolls by itself, when you follow somebody's cursor)
for (const kind of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown'])
  addEventListener(kind, () => (lastTouch = Date.now()), { capture: true, passive: true });

function tellReading() {
  if (document.hidden || Date.now() - lastTouch > READING_PAUSE) return;
  if (!proj || proj.ws || !provider || !provider.wsconnected) return;
  provider.ws.send(new Uint8Array([7])); // 7: "I am reading this" (server/rooms.js)
}
setInterval(tellReading, 30e3);
