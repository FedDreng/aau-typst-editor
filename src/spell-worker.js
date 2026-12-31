// Spell checking runs here, away from the editor, so typing never stalls while a dictionary loads.
import nspell from 'nspell';
const cache = new Map(),
  COMPOUND = new Set(['da', 'de', 'nb']);
// Hunspell dictionaries may carry morphological fields ("er st:være"); nspell would drop those
// words, so keep only the word and its flags.
const clean = (dic) =>
  dic
    .split('\n')
    .map((l, i) => (i ? l.replace(/^(\S+)\s.*$/, '$1') : l))
    .join('\n');
function load(lang) {
  if (!cache.has(lang)) {
    // keep memory modest: the three most recent languages
    while (cache.size >= 3) cache.delete(cache.keys().next().value);
    cache.set(
      lang,
      (async () => {
        const get = (ext) =>
          fetch(new URL('./dict/' + lang + '.' + ext, self.location.href)).then((r) => {
            if (!r.ok) throw new Error('dictionary ' + lang + ' not available');
            return r.text();
          });
        const [aff, dic] = await Promise.all([get('aff'), get('dic')]);
        return nspell(aff, clean(dic));
      })().catch((e) => {
        cache.delete(lang);
        throw e;
      }),
    );
  }
  return cache.get(lang);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const part = (sp, s) => sp.correct(s) || sp.correct(cap(s));
// Danish, German and Norwegian glue words together ("semesterprojektet"): accept a word made of two
// or three real words (optionally joined by s/e).
function compound(sp, w, depth) {
  if (w.length < 8 || depth > 2) return false;
  for (let i = 3; i <= w.length - 3; i++) {
    const left = w.slice(0, i),
      right = w.slice(i);
    // short words must split into two parts of 4+ letters ("rapprot" is a typo, not rapp+rot)
    if (w.length < 10 && (i < 4 || w.length - i < 4)) continue;
    if (!(
      part(sp, left) ||
      (/[sen]$/.test(left) && left.length > 3 && part(sp, left.slice(0, -1)))
    ))
      continue;
    if (part(sp, right) || compound(sp, right, depth + 1)) return true;
  }
  return false;
}
const okIn = (sp, lang, w) =>
  sp.correct(w) ||
  (COMPOUND.has(lang) && !/[A-ZÆØÅÄÖÜ]{2}/.test(w) && compound(sp, w.toLowerCase(), 0));
const langs = (s) => String(s).split('+').filter(Boolean);
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.t === 'check') {
      const ls = langs(m.lang),
        sps = await Promise.all(ls.map(load)),
        bad = [];
      for (const w of m.words) {
        let ok = false;
        for (let i = 0; i < ls.length && !ok; i++) ok = okIn(sps[i], ls[i], w);
        if (!ok) bad.push(w);
      }
      self.postMessage({ t: 'checked', id: m.id, bad });
    } else if (m.t === 'suggest') {
      const ls = langs(m.lang),
        out = [];
      for (const l of ls) {
        const sp = await load(l);
        for (const s of sp.suggest(m.word)) if (!out.includes(s)) out.push(s);
      }
      self.postMessage({ t: 'suggested', id: m.id, list: out.slice(0, 6) });
    }
  } catch (err) {
    self.postMessage({ t: 'error', id: m.id, msg: String((err && err.message) || err) });
  }
};
