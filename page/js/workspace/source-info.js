/*
 * What a source says: its title, authors and link as people read them, and what
 * the team added to it (tags, notes, who has read it). Used by the list
 * (sources.js), the source beside it (source-pane.js) and the Cite window.
 */

const SRCI = (function () {
  const P = BIBLIB.plain;
  const title = (s) => P(s.f.title) || P(s.f.url) || s.key;
  const authors = (s) => P(s.f.author || s.f.editor);
  const venue = (s) =>
    P(s.f.journal || s.f.booktitle || s.f.publisher || s.f.institution || s.f.howpublished);
  const by = (s) => {
    const l = authors(s).split(/\s+and\s+/i),
      last = (a) => (a.includes(',') ? a.split(',')[0] : a.split(/\s+/).pop()).trim();
    if (!l[0]) return '';
    // (an organisation in braces is one name)
    if (/^\{.*\}$/.test(s.f.author || '')) return P(s.f.author);
    return l.length > 2 ? `${last(l[0])} et al.` : l.map(last).join(' and ');
  };
  // where it can be read; only ever a web address
  const link = (s) => {
    const d = BIBLIB.doiOf(s.f),
      u = P(s.f.url);
    if (/^https?:\/\/\S+$/i.test(u)) return u;
    return /^10\.\d{4,9}\/\S+$/.test(d) ? 'https://doi.org/' + encodeURI(d) : '';
  };
  const stateOf = (s, email) => s['s:' + email] | 0;
  const readers = (s) =>
    Object.keys(s)
      .filter((k) => k.startsWith('s:') && s[k])
      .map((k) => ({ e: k.slice(2), v: s[k] }))
      .sort((a, b) => b.v - a.v);
  const notes = (s) =>
    Object.keys(s)
      .filter((k) => k.startsWith('n:'))
      .map((k) => ({ id: k, ...s[k] }))
      .sort((a, b) => a.at - b.at);
  // a note's page as it is written in a report: "p. 12", "pp. 12–14", or what it says ("ch. 3")
  const pageOf = (n) =>
    n.p && /^\d/.test(n.p) ? (/[-–,]/.test(n.p) ? 'pp. ' : 'p. ') + n.p : n.p || '';
  const tagsOf = (s) => (Array.isArray(s.tags) ? s.tags : []);
  // tags as they are typed, with commas between
  const splitTags = (v) =>
    [...new Set(v.split(',').map((t) => t.trim().slice(0, 40)))].filter(Boolean).slice(0, 20);
  return {
    authors,
    by,
    byline: (s) => [by(s), BIBLIB.yearOf(s.f)].filter(Boolean).join(' '),
    link,
    notes,
    pageOf,
    readers,
    splitTags,
    stateOf,
    tagsOf,
    title,
    venue,
  };
})();
