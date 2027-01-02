/*
 * The words you added to the spell checker's dictionary. They belong to your
 * account (/api/words). This browser keeps a copy, so they work at once and
 * without internet, and a list of the changes the server has not heard of yet.
 */

const WORDS_MAX = 2000; // (the server keeps as many)
let pdCache = null;
const personalDict = () => {
  if (!pdCache) {
    try {
      pdCache = new Set(JSON.parse(store.get('aau:dict') || '[]'));
    } catch {
      pdCache = new Set();
    }
  }
  return pdCache;
};
function keepWords(words) {
  pdCache = new Set([...words].slice(-WORDS_MAX));
  store.set('aau:dict', JSON.stringify([...pdCache]));
}

/* ---- the same words on all your computers ---- */
// what the server has not heard of yet: word → whether it was added (or else removed)
function unsentWords() {
  try {
    return new Map(JSON.parse(store.get('aau:dictnew') || '[]'));
  } catch {
    return new Map();
  }
}
const keepUnsent = (m) => store.set('aau:dictnew', JSON.stringify([...m]));
function changeWords(words, added) {
  const s = new Set(personalDict()),
    m = unsentWords();
  for (const w of words) {
    if (added) s.add(w);
    else s.delete(w);
    m.set(w, added);
  }
  keepWords(s);
  keepUnsent(m);
  syncWords();
}
// Makes the words in this browser those of the account that is logged in.
function claimWords(email) {
  const owner = store.get('aau:dictof');
  // words from before they belonged to an account go along; those of another account do not
  if (!owner) keepUnsent(new Map([...personalDict()].map((w) => [w, true])));
  else if (owner !== email) {
    keepWords([]);
    keepUnsent(new Map());
  }
  store.set('aau:dictof', email);
}
// tells the server about these changes → the words of the account
async function sendWords(changes) {
  const list = (added) => [...changes].filter((x) => x[1] === added).map((x) => x[0]),
    r = changes.size
      ? await api('POST', 'words', { add: list(true), del: list(false) })
      : await api('GET', 'words');
  return r.words;
}
// Sends the changes, and takes over the words of the account. What cannot be sent now is sent the
// next time, or when the page is opened again.
let wordsBusy = false;
async function syncWords() {
  if (!me || wordsBusy) return;
  const email = me.email;
  claimWords(email);
  const sent = unsentWords();
  wordsBusy = true;
  const words = await sendWords(sent).catch(() => null); // (no internet: they stay unsent)
  wordsBusy = false;
  if (!me) return;
  if (me.email !== email) return syncWords(); // somebody else logged in meanwhile
  if (!words) return;
  // what was changed meanwhile is sent after this
  const now = unsentWords();
  for (const [w, added] of sent) if (now.get(w) === added) now.delete(w);
  keepUnsent(now);
  const all = new Set(words);
  for (const [w, added] of now) {
    if (added) all.add(w);
    else all.delete(w);
  }
  const before = JSON.stringify([...personalDict()]);
  keepWords(all);
  if (view && JSON.stringify([...pdCache]) !== before) C.refreshSpell(view);
  if (now.size) syncWords();
}
// (changed in another tab)
addEventListener('storage', (e) => {
  if (e.key !== 'aau:dict') return;
  pdCache = null;
  if (view) C.refreshSpell(view);
});

/* ---- adding and removing ---- */
const addPersonal = (w) => changeWords([w], true);
function clearPersonal() {
  changeWords([...personalDict()], false);
  if (view) C.refreshSpell(view);
}
function removePersonal(w) {
  changeWords([w], false);
  if (view) C.refreshSpell(view);
}
// The words you added, from A to Z, each with a button to take it out again.
const showPersonal = () =>
  modal((c, done) => {
    const paint = () => {
      const words = [...personalDict()].sort((a, b) => a.localeCompare(b));
      c.innerHTML =
        `<b>Words you added</b>` +
        (words.length
          ? `<p class="mm">The spell checker leaves these alone, on every computer where ` +
            `you log in.</p>` +
            `<div class="pwords">` +
            words
              .map(
                (w) =>
                  `<span>${esc(w)}<button data-w="${esc(w)}" title="Remove" ` +
                  `aria-label="Remove ${esc(w)}">${IC.x}</button></span>`,
              )
              .join('') +
            `</div>`
          : `<p class="mm">None yet. Right-click an underlined word in the editor to add it.</p>`) +
        `<div class="row"><button class="primary" data-r="x">Done</button></div>`;
      c.querySelector('[data-r=x]').onclick = () => done(null);
    };
    paint();
    c.querySelector('[data-r=x]').focus();
    c.addEventListener('click', (e) => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      const list = c.querySelector('.pwords'),
        at = list.scrollTop,
        i = [...list.querySelectorAll('button')].indexOf(b);
      removePersonal(b.dataset.w);
      paint();
      // stay where you were in the list, at the next word
      const now = c.querySelector('.pwords'),
        left = now ? [...now.querySelectorAll('button')] : [];
      if (now) now.scrollTop = at;
      (left[Math.min(i, left.length - 1)] || c.querySelector('[data-r=x]')).focus();
    });
  });
