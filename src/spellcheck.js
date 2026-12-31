/*
 * Spell check: the wavy lines under words that are not in the dictionary, and
 * the suggestions for them. The checking happens in spell-worker.js.
 */

import { EditorView, Decoration, ViewPlugin } from '@codemirror/view';
import { StateField, StateEffect } from '@codemirror/state';
import { proseField } from './autocorrect.js';

/* ---- worker plumbing ---- */
let worker = null,
  seq = 0;
const waiting = new Map();
function W() {
  if (!worker) {
    worker = new Worker('./spell-worker.js');
    worker.onmessage = (e) => {
      const m = e.data,
        w = waiting.get(m.id);
      if (w) {
        waiting.delete(m.id);
        m.t === 'error' ? w.rej(new Error(m.msg)) : w.res(m);
      }
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.rej(new Error('spell checker failed'));
      waiting.clear();
      worker = null;
    };
  }
  return worker;
}
const call = (msg) =>
  new Promise((res, rej) => {
    const id = ++seq;
    waiting.set(id, { res, rej });
    try {
      W().postMessage({ ...msg, id });
    } catch (e) {
      waiting.delete(id);
      rej(e);
    }
  });

/* ---- which dictionary: from a language code, or guessed from the text ---- */
export function dictFor(code) {
  const c = String(code || '').toLowerCase();
  if (!c) return null;
  if (c === 'en-gb' || c === 'en-au' || c === 'en-nz' || c === 'en-ie' || c === 'en-za')
    return 'en-gb';
  if (c.startsWith('en')) return 'en';
  if (c.startsWith('da')) return 'da';
  if (c.startsWith('de')) return 'de';
  if (c === 'nb' || c === 'no' || c === 'nn' || c.startsWith('nb-') || c.startsWith('no-'))
    return 'nb';
  if (c.startsWith('fr')) return 'fr';
  if (c.startsWith('es')) return 'es';
  // Swedish and others: no reliable dictionary, so no checking rather than false alarms
  return null;
}
const STOP = {
  en:
    'the and of to in is that it for with as on are this be by from or an which ' +
    'was were have has not you we they will can their there more about than into ' +
    'my your our what when how would should could been being these those also ' +
    'but if so do does did our his her its',
  da:
    'og af i at det en til er som på med for den har de ikke der om et vi jeg ' +
    'kan var fra men også eller blev være denne dette hvor meget sig hvad mod ' +
    'over efter hej mit min mig dig din dit vores jer hans hendes nogle noget ' +
    'alle ved skal vil bliver kunne havde fik fået bare nu her så når hvis fordi ' +
    'mange meget',
  de:
    'der die und in den von zu das mit sich des auf für ist im dem nicht ein ' +
    'eine als auch es an werden aus er hat dass sie nach bei um am sind noch ' +
    'wie einem ich du wir ihr mein dein sein hallo oder aber wenn weil kann wird ' +
    'wurde haben',
  sv:
    'och att det som en är av för på med har inte den till om ett de jag var ' +
    'från men också eller vara denna detta hur mycket sig vad mot över efter ' +
    'hej min mitt din vi ni deras',
  nb:
    'og i det som er til på en av for med at ikke har de om et vi jeg kan var ' +
    'fra men også eller bli være denne dette hvor mye seg hva mot over etter ' +
    'hei mitt min meg deg din ditt vår dere hans hennes noen noe alle ved skal ' +
    'vil blir kunne hadde fikk bare nå her så når hvis fordi mange',
  fr:
    'le la les de des et en un une du est que pour dans qui pas sur au avec ce ' +
    'il elle nous vous ils sont plus par ne se mais ou son sa ses je tu mon ma ' +
    'mes bonjour très aussi comme',
  es:
    'el la los las de y en que un una es por con para se del al lo como más pero ' +
    'sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta ' +
    'yo tu mi hola nuestro',
};
const STOPSETS = Object.fromEntries(
  Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(' '))]),
);
// Which dictionaries to use when the language is not set: one if the text is clearly in it,
// otherwise the best two (a word is only flagged if it is wrong in all of them). Returns [] when
// there is no usable dictionary.
export function guessLangs(text) {
  const r = guessLangs0(text);
  // English with no region set: both US and UK spellings are fine
  return r.includes('en') && !r.includes('en-gb') ? [...r, 'en-gb'] : r;
}
function guessLangs0(text) {
  const words = (
    text
      .slice(0, 12000)
      .toLowerCase()
      .match(/\p{L}+/gu) || []
  ).slice(0, 1500);
  const score = {};
  for (const l of Object.keys(STOPSETS)) score[l] = 0;
  for (const w of words) for (const l in STOPSETS) if (STOPSETS[l].has(w)) score[l]++;
  const ord = Object.keys(score).sort((a, b) => score[b] - score[a]),
    bs = score[ord[0]],
    second = score[ord[1]];
  if (bs < 1) return ['en'];
  if (ord[0] === 'sv' && bs > second) return [];
  if (bs >= 6 && bs >= second * 1.3) return [dictFor(ord[0])].filter(Boolean);
  return ord
    .filter((l) => score[l] >= Math.max(1, bs * 0.6) && l !== 'sv')
    .slice(0, 2)
    .map(dictFor)
    .filter(Boolean);
}
export function langsFor(explicit, text) {
  // a language the document or the settings name always wins
  if (explicit) return [dictFor(explicit)].filter(Boolean);
  return guessLangs(text);
}

/* ---- finding the words worth checking ---- */
function tokens(text, ranges, allCaps) {
  // allCaps(pos) → true where every capitalised word should be checked (German)
  const out = [],
    re = /[\p{L}\p{N}_]+(?:['’][\p{L}]+)*/gu;
  let m,
    ri = 0;
  while ((m = re.exec(text))) {
    const from = m.index,
      to = from + m[0].length;
    while (ri < ranges.length && ranges[ri][1] <= from) ri++;
    if (ri < ranges.length && ranges[ri][0] < to && ranges[ri][1] > from) continue;
    const w = m[0];
    if (w.length < 2 || /\p{N}/u.test(w)) continue;
    if (w === w.toUpperCase()) continue; // acronyms
    if (/\p{Ll}\p{Lu}/u.test(w)) continue; // camelCase
    const pc = text[from - 1],
      nc = text[to];
    if (pc && /[\\@#<\/.:]/.test(pc) && pc !== '.') continue;
    if (pc === '.' && /\p{L}/u.test(text[from - 2] || '')) continue;
    if (nc === '.' && /\p{L}/u.test(text[to + 1] || '')) continue; // file.name, a.b
    if (nc === '(') continue; // a call
    if (!(allCaps && allCaps(from)) && w[0] !== w[0].toLowerCase()) {
      // names: only check at the start of a sentence (German capitalises every noun, so there they
      // are all checked)
      let k = from - 1;
      while (k >= 0 && /[\s*_"'(\[=\-“„»«]/.test(text[k])) k--;
      const p = text[k];
      if (!(k < 0 || /[.!?:\n]/.test(p))) continue;
    }
    out.push({ from, to, word: w.replace(/’/g, "'") });
  }
  return out;
}

/* ---- decorations ---- */
const setBad = StateEffect.define(),
  kick = StateEffect.define();
const badField = StateField.define({
  create: () => ({ deco: Decoration.none, list: [] }),
  update(v, tr) {
    for (const e of tr.effects)
      if (e.is(setBad))
        return {
          list: e.value,
          deco: Decoration.set(
            e.value.map((r) => Decoration.mark({ class: 'cm-misspell' }).range(r.from, r.to)),
            true,
          ),
        };
    if (tr.docChanged) {
      const list = v.list
        .map((r) => ({ ...r, from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }))
        .filter((r) => r.to > r.from);
      return { list, deco: v.deco.map(tr.changes) };
    }
    return v;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});
const cache = new Map(),
  ignored = new Set();
// Adds a word to your own. Only the page remembers those (opts.personal), so a word that is taken
// out again there is underlined again at once.
export function spellAdd(view, word, opts) {
  try {
    opts.addWord && opts.addWord(word);
  } catch {}
  if (view) view.dispatch({ effects: kick.of(null) });
}
export function refreshSpell(view) {
  try {
    view.dispatch({ effects: kick.of(null) });
  } catch {}
}
export function spellInfo(view) {
  try {
    return view.state.field(badField).list.length;
  } catch {
    return 0;
  }
}

function closeMenu() {
  const m = document.querySelector('.spmenu');
  if (m) {
    m._off && m._off();
    m.remove();
  }
}
// The menu on a misspelled word (`hit`, from badField): suggestions, and adding or ignoring it.
async function showMenu(view, hit, x, y, opts) {
  closeMenu();
  const el = (tag, cls, text = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    return e;
  };
  const item = (label, fn, cls = '') => {
    const b = el('button', 'spi' + cls, label);
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.onclick = () => {
      closeMenu();
      fn();
      view.focus();
    };
    return b;
  };
  const menu = el('div', 'spmenu'),
    suggestions = el('div', 'spl', 'Looking for suggestions…'),
    foot = el('div', 'spf');
  menu.setAttribute('role', 'menu');
  foot.append(
    item('Add “' + hit.word + '” to my dictionary', () => spellAdd(view, hit.word, opts)),
    item('Ignore', () => {
      ignored.add(hit.word);
      view.dispatch({ effects: kick.of(null) });
    }),
  );
  menu.append(el('div', 'sph', hit.word), suggestions, foot);
  document.body.appendChild(menu);
  const place = () => {
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  };
  place();
  closeWhenDone(menu, view);

  let list = [];
  try {
    list = (await call({ t: 'suggest', word: hit.word, lang: hit.lang })).list || [];
  } catch {}
  if (!menu.isConnected) return;
  suggestions.textContent = '';
  if (!list.length) {
    suggestions.textContent = 'No suggestions';
    suggestions.classList.add('none');
  } else if (view.state.readOnly) suggestions.textContent = list.join(', ');
  else
    for (const word of list)
      suggestions.append(item(word, () => replaceWord(view, hit, word), ' spsug'));
  place();
  const first = menu.querySelector('.spsug') || menu.querySelector('.spi');
  if (first) first.focus();
}
// closes the menu with Escape, a click beside it, or when the page moves
function closeWhenDone(menu, view) {
  const away = (e) => {
      if (!menu.contains(e.target)) closeMenu();
    },
    key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      closeMenu();
      view.focus();
    };
  document.addEventListener('mousedown', away, true);
  document.addEventListener('keydown', key, true);
  addEventListener('scroll', closeMenu, true);
  addEventListener('resize', closeMenu);
  menu._off = () => {
    document.removeEventListener('mousedown', away, true);
    document.removeEventListener('keydown', key, true);
    removeEventListener('scroll', closeMenu, true);
    removeEventListener('resize', closeMenu);
  };
}
function replaceWord(view, hit, word) {
  // it can have moved a little while the menu was open
  const { from, to } =
    view.state
      .field(badField)
      .list.find((r) => r.word === hit.word && r.from <= hit.from + 1 && r.to >= hit.to - 1) || hit;
  view.dispatch({
    changes: { from, to, insert: word },
    selection: { anchor: from + word.length },
    userEvent: 'input.complete',
  });
}

// Asks the worker about the words of one language it has not been asked about before. The answers
// are kept in `cache`.
async function lookUp(lang, words, personal) {
  if (!cache.has(lang)) cache.set(lang, new Map());
  const known = cache.get(lang),
    need = [...new Set(words)].filter((w) => !known.has(w) && !isPersonal(w, personal));
  for (let i = 0; i < need.length; i += 1500) {
    const some = need.slice(i, i + 1500),
      bad = new Set((await call({ t: 'check', lang, words: some })).bad);
    for (const w of some) known.set(w, bad.has(w));
  }
}
const isPersonal = (word, personal) => personal.has(word) || personal.has(word.toLowerCase());
// #set text(lang: "xx") changes the language from that point on, so a stretch in another language
// is checked with its own dictionary. → pos => the dictionaries there ("en+en-gb"), '' for none
function languagesIn(text, base) {
  const changes = []; // the last one first
  for (const m of text.matchAll(/#set\s+text\s*\([^)]*?\blang\s*:\s*"([^"]+)"/g))
    changes.unshift({ pos: m.index, lang: dictFor(m[1]) || '' });
  return (pos) => {
    const last = changes.find((c) => c.pos <= pos);
    return last ? last.lang : base;
  };
}

export function spellExt(opts) {
  const plugin = ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.view = view;
        this.t = null;
        this.dead = false;
        this.schedule(250);
      }
      update(u) {
        if (u.docChanged) this.schedule(450);
        else if (u.transactions.some((tr) => tr.effects.some((e) => e.is(kick)))) this.schedule(20);
      }
      schedule(ms) {
        clearTimeout(this.t);
        this.t = setTimeout(() => this.run(), ms);
      }
      destroy() {
        this.dead = true;
        clearTimeout(this.t);
      }
      // underlines these words (and no others)
      show(list) {
        this.view.dispatch({ effects: setBad.of(list) });
      }
      async run() {
        const { view } = this;
        if (this.dead) return;
        const { doc } = view.state;
        if (!opts.enabled() || doc.length > 300000) {
          if (view.state.field(badField).list.length) this.show([]);
          return;
        }
        const text = doc.toString(),
          base = langsFor(opts.lang && opts.lang(), text).join('+'),
          langAt = languagesIn(text, base),
          personal = opts.personal ? opts.personal() : new Set(),
          byLang = new Map(); // language → its words, as [{ from, to, word, lang }]
        const isGerman = (pos) => langAt(pos).split('+').includes('de');
        for (const t of tokens(text, view.state.field(proseField).ranges, isGerman)) {
          const lang = langAt(t.from);
          if (!lang) continue;
          if (!byLang.has(lang)) byLang.set(lang, []);
          byLang.get(lang).push({ ...t, lang });
        }
        try {
          for (const [lang, list] of byLang)
            await lookUp(
              lang,
              list.map((t) => t.word),
              personal,
            );
        } catch (e) {
          if (opts.onError) opts.onError(String((e && e.message) || e));
          return;
        }
        if (this.dead) return;
        if (view.state.doc !== doc) return this.schedule(120); // it changed while we waited
        const isBad = (t) =>
          cache.get(t.lang).get(t.word) && !ignored.has(t.word) && !isPersonal(t.word, personal);
        const bad = [...byLang.values()].flat().filter(isBad);
        this.show(bad);
        if (opts.onStatus) opts.onStatus(bad.length, base);
      }
    },
  );
  return [
    badField,
    plugin,
    EditorView.domEventHandlers({
      contextmenu(e, view) {
        if (e.ctrlKey && e.shiftKey) return false;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos == null) return false;
        const hit = view.state.field(badField).list.find((r) => pos >= r.from && pos <= r.to);
        if (!hit) return false;
        e.preventDefault();
        showMenu(view, hit, e.clientX, e.clientY, opts);
        return true;
      },
    }),
  ];
}
