/*
 * /api/packages, cite and cal: the list of Typst packages, looking up a
 * DOI for BibTeX, and the calendar feed settings.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { APP_DIR } = require('../config.js');
const { cleanText, limited, send } = require('../util.js');
const { save } = require('../store.js');
const { calCache } = require('../rooms.js');
const { findDoc } = require('../projects.js');
const { calIdx } = require('../calendar.js');

let pkgCache = null,
  pkgAt = 0;
async function packagesRoute({ res }) {
  if (!pkgCache || Date.now() - pkgAt > 20000) {
    let list = [];
    try {
      list = fs
        .readdirSync(path.join(APP_DIR, 'pkg'))
        .filter((f) => f.endsWith('.tar.gz'))
        .map((f) => {
          const x = /^(.+)-(\d+\.\d+\.\d+)\.tar\.gz$/.exec(f);
          return x ? { name: x[1], version: x[2] } : null;
        })
        .filter(Boolean);
    } catch {}
    // older versions stay in pkg/ for the projects that use them, but only the newest is offered
    const newer = (a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }) > 0;
    list = list.filter((p) => !list.some((q) => q.name === p.name && newer(q, p)));
    pkgCache = list;
    pkgAt = Date.now();
  }
  return send(res, 200, pkgCache);
}
// ---- BibTeX helper: look a DOI up at Crossref (fixed host, DOI is URL-encoded)
async function citeRoute({ req, res, me }) {
  const doi = cleanText(
    String(new URL(req.url, 'http://x').searchParams.get('doi') || '').replace(
      /^https?:\/\/(dx\.)?doi\.org\//i,
      '',
    ),
    200,
  );
  if (!/^10\.\d{4,9}\/\S+$/.test(doi))
    return send(res, 400, { error: 'That does not look like a DOI (it starts with 10.)' });
  if (limited('cite:' + me.email, 40, 3600e3))
    return send(res, 429, { error: 'Too many lookups. Try again later.' });
  try {
    const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(doi), {
      signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'aau-typst-editor (student project)', Accept: 'application/json' },
    });
    if (r.status === 404) return send(res, 404, { error: 'No entry found for that DOI' });
    if (!r.ok) return send(res, 502, { error: 'The DOI service did not answer. Try again later.' });
    const w = ((await r.json()) || {}).message || {},
      one = (a) => (Array.isArray(a) ? a[0] : a),
      yr =
        ((w.issued || {})['date-parts'] || [[]])[0][0] ||
        ((w.published || {})['date-parts'] || [[]])[0][0] ||
        '';
    const type =
      {
        'journal-article': 'article',
        'proceedings-article': 'inproceedings',
        book: 'book',
        monograph: 'book',
        'book-chapter': 'incollection',
        report: 'techreport',
        'posted-content': 'misc',
        dissertation: 'phdthesis',
      }[w.type] || 'misc';
    return send(res, 200, {
      type,
      doi: w.DOI || doi,
      title: cleanText(one(w.title), 400),
      year: String(yr),
      author: (w.author || [])
        .slice(0, 30)
        .map((a) =>
          a.family
            ? cleanText(a.family, 80) + (a.given ? ', ' + cleanText(a.given, 80) : '')
            : cleanText(a.name, 120),
        )
        .filter(Boolean)
        .join(' and '),
      journal: type === 'article' ? cleanText(one(w['container-title']), 200) : '',
      booktitle:
        type === 'inproceedings' || type === 'incollection'
          ? cleanText(one(w['container-title']), 200)
          : '',
      volume: cleanText(w.volume, 30),
      number: cleanText(w.issue, 30),
      pages: cleanText(w.page, 40).replace('-', '--'),
      publisher: cleanText(w.publisher, 160),
      url: cleanText(w.URL, 300),
    });
  } catch {
    return send(res, 502, { error: 'Could not reach the DOI service right now.' });
  }

  return send(res, 404, { error: 'Not found' });
}
async function calRoute({ req, res, key, m, j, me }) {
  const [d, edit] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  if (!edit)
    return send(res, 403, {
      error: 'Only people who can edit the project can manage its calendar feed',
    });
  const out = () => ({
    on: !!d.calToken,
    path: d.calToken ? '/cal/' + d.calToken + '.ics' : null,
    base: String(process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
  });
  if (m === 'GET') return send(res, 200, out());
  if (m === 'POST') {
    const a = String(j.action || '');
    if (!['enable', 'regen', 'off'].includes(a)) return send(res, 400, { error: 'Unknown action' });
    if (limited('calmk:' + me.email, 60, 3600e3))
      return send(res, 429, { error: 'Too many changes. Try again later.' });
    if (d.calToken && (a === 'regen' || a === 'off')) {
      calIdx.delete(d.calToken);
      calCache.delete(d.calToken);
      delete d.calToken;
    }
    if ((a === 'enable' || a === 'regen') && !d.calToken) {
      d.calToken = crypto.randomBytes(24).toString('base64url');
      calIdx.set(d.calToken, d.id);
    }
    save();
    return send(res, 200, out());
  }
  return send(res, 405, { error: 'Method not allowed' });
}

module.exports = { calRoute, citeRoute, packagesRoute };
