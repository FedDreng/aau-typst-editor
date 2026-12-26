/*
 * @names in comments and chat: typing @ shows the people of the project to pick from, names stand
 * out in the text, and you are told at once when somebody names you while the project is open.
 * (Who is named is decided by the server: server/mentions.js.)
 */

const AT_BOX = '#side-body .cmrep textarea, textarea[data-at]';
let atWho = { code: '', at: 0, list: [] }, // the people of the open project
  atPop = null; // the open list: { el, box, from, hits, i }

async function atPeople() {
  if (!proj) return [];
  const code = proj.code;
  if (atWho.code !== code) atWho = { code, at: 0, list: [] };
  if (Date.now() - atWho.at > 60e3) {
    const w = atWho;
    w.at = Date.now();
    try {
      w.list = await api('GET', 'comments/' + code + '/people');
    } catch {
      w.at = 0;
    }
  }
  return atWho.list;
}
// The @ and what is written after it, up to the cursor.
function atAsk(box) {
  if (box.selectionStart !== box.selectionEnd) return null;
  const m = /(?:^|[^\p{L}\p{N}_])@([\p{L}\p{N}_.'’ -]{0,40})$/u.exec(
    box.value.slice(0, box.selectionStart),
  );
  return m && { q: m[1].toLowerCase(), from: box.selectionStart - m[1].length - 1 };
}
const atHits = (list, q) =>
  list
    .filter((p) => {
      const n = p.name.toLowerCase();
      return n.startsWith(q) || (!q.includes(' ') && n.split(/\s+/).some((w) => w.startsWith(q)));
    })
    .slice(0, 8);
function atClose() {
  if (atPop) atPop.el.remove();
  atPop = null;
}
async function atUpdate(box) {
  if (!atAsk(box)) return atClose();
  const list = await atPeople(),
    ask = atAsk(box); // (more may have been typed in the meantime)
  const hits = ask && document.activeElement === box ? atHits(list, ask.q) : [];
  if (!hits.length) return atClose();
  atClose();
  const el = document.createElement('div');
  el.className = 'atlist';
  el.setAttribute('role', 'listbox');
  el.setAttribute('aria-label', 'People');
  el.innerHTML = hits
    .map(
      (p, i) =>
        `<div role="option" data-i="${i}" aria-selected="${!i}">${avatarHtml(p, 22)}` +
        `<span>${esc(p.name)}</span></div>`,
    )
    .join('');
  // pointerdown, so the box keeps the cursor
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const o = e.target.closest('[data-i]');
    if (o) atPick(+o.dataset.i);
  });
  document.body.appendChild(el);
  atPop = { el, box, from: ask.from, hits, i: 0 };
  fillAvatars(el);
  // above the box (the chat's is at the bottom), or below it when there is no room
  const r = box.getBoundingClientRect(),
    h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = (r.top - h - 6 > 8 ? r.top - h - 6 : r.bottom + 6) + 'px';
}
function atPick(i) {
  const { box, from, hits } = atPop,
    end = box.selectionStart;
  atClose();
  box.setRangeText('@' + hits[i].name + ' ', from, end, 'end');
  box.dispatchEvent(new Event('input', { bubbles: true })); // drafts and the box's height
}
document.addEventListener('input', (e) => {
  if (e.target.matches && e.target.matches(AT_BOX)) atUpdate(e.target);
});
document.addEventListener('focusout', (e) => {
  if (atPop && e.target === atPop.box) atClose();
});
// the box itself moved
document.addEventListener(
  'scroll',
  (e) => atPop && e.target !== atPop.box && e.target.contains(atPop.box) && atClose(),
  true,
);
// before the boxes' own keys: there Enter sends, and Esc closes the dialog
window.addEventListener(
  'keydown',
  (e) => {
    if (!atPop || e.target !== atPop.box || e.isComposing) return;
    const n = atPop.hits.length,
      step = { ArrowDown: 1, ArrowUp: n - 1 }[e.key];
    if (step) {
      atPop.i = (atPop.i + step) % n;
      [...atPop.el.children].forEach((o, i) => o.setAttribute('aria-selected', i === atPop.i));
      atPop.el.children[atPop.i].scrollIntoView({ block: 'nearest' });
    } else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === 'Tab')
      atPick(atPop.i);
    else if (e.key === 'Escape') atClose();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);

// The text of a comment or message as html, with the names in it marked.
function atHtml(c) {
  const at = c.at || [];
  if (!at.length) return esc(c.text);
  const names = [...new Set(at.map((x) => x.t))].sort((a, b) => b.length - a.length),
    re = new RegExp(
      '(@(?:' +
        names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
        '))' +
        '(?![\\p{L}\\p{N}_])',
      'u',
    );
  return c.text
    .split(re)
    .map((s, i) =>
      i % 2
        ? `<span class="atn${at.some((x) => x.me && '@' + x.t === s) ? ' me' : ''}">${esc(s)}</span>`
        : esc(s),
    )
    .join('');
}

// Tells you when somebody names you while you have the project open. `items` is everything there is
// now; what was there the first time is not news.
const atSeen = {};
function atTell(kind, code, items) {
  const s = atSeen[kind],
    first = !s || s.code !== code,
    ids = first ? new Set() : s.ids;
  for (const c of items) {
    if (ids.has(c.id)) continue;
    ids.add(c.id);
    if (first || c.mine || !(c.at || []).some((x) => x.me)) continue;
    if (kind !== 'chat' || sideTab !== 'chat' || document.hidden)
      toast(`${c.name} mentioned you in ${kind === 'chat' ? 'the chat' : 'a comment'}`);
  }
  atSeen[kind] = { code, ids };
}
