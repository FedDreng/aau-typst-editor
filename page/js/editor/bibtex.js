/*
 * The BibTeX helper: fill in a form (or look up a DOI) and get an entry for the
 * .bib file.
 */

const BIBT = {
  article: {
    label: 'Journal article',
    type: 'article',
    f: [
      ['author', 'Author(s)', 'Smith, Anna and Jones, Ben'],
      ['title', 'Title'],
      ['journal', 'Journal'],
      ['year', 'Year'],
      ['volume', 'Volume'],
      ['number', 'Issue'],
      ['pages', 'Pages', '12--34'],
      ['doi', 'DOI'],
    ],
  },
  book: {
    label: 'Book',
    type: 'book',
    f: [
      ['author', 'Author(s)', 'Smith, Anna'],
      ['title', 'Title'],
      ['publisher', 'Publisher'],
      ['year', 'Year'],
      ['edition', 'Edition'],
      ['address', 'City'],
    ],
  },
  inproceedings: {
    label: 'Conference paper',
    type: 'inproceedings',
    f: [
      ['author', 'Author(s)', 'Smith, Anna and Jones, Ben'],
      ['title', 'Title'],
      ['booktitle', 'Conference / proceedings'],
      ['year', 'Year'],
      ['pages', 'Pages'],
      ['publisher', 'Publisher'],
      ['doi', 'DOI'],
    ],
  },
  online: {
    label: 'Website',
    type: 'online',
    f: [
      ['author', 'Author / organisation'],
      ['title', 'Page title'],
      ['url', 'URL', 'https://'],
      ['year', 'Year published'],
      ['urldate', 'Date accessed', '2026-12-04'],
    ],
  },
  techreport: {
    label: 'Report / thesis',
    type: 'techreport',
    f: [
      ['author', 'Author(s)'],
      ['title', 'Title'],
      ['institution', 'Institution', 'Aalborg University'],
      ['year', 'Year'],
      ['number', 'Report number'],
      ['url', 'URL'],
    ],
  },
  misc: {
    label: 'Other',
    type: 'misc',
    f: [
      ['author', 'Author(s)'],
      ['title', 'Title'],
      ['howpublished', 'Where / how published'],
      ['year', 'Year'],
      ['url', 'URL'],
    ],
  },
};
const bibKey = (v) => {
  const fold = (s) =>
    String(s || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/æ/g, 'ae')
      .replace(/ø/g, 'o')
      .replace(/å/g, 'aa')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const a = String(v.author || '').split(/\s+and\s+/)[0],
    last = a.includes(',') ? a.split(',')[0] : a.trim().split(/\s+/).pop();
  const w =
    (
      String(v.title || '')
        .toLowerCase()
        .match(/[a-zæøå]{4,}/g) || []
    ).find((x) => !['the', 'this', 'that', 'with', 'from', 'about', 'using'].includes(x)) || '';
  return (fold(last) || 'ref') + fold(v.year) + fold(w).slice(0, 12);
};
function bibEntry(type, key, v, fields) {
  const val = (s) => String(s).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim(),
    lines = fields
      .filter(([k]) => val(v[k] || ''))
      .map(([k]) => '  ' + k + ' = {' + val(v[k]) + '}');
  return '@' + type + '{' + key + ',\n' + lines.join(',\n') + '\n}';
}
function toolVis() {
  const e = !!(proj && proj.canEdit),
    a = active || '';
  const t = $('tblbtn'),
    ch = $('chartbtn'),
    b = $('bibbtn');
  if (t) t.style.display = e && /\.typ$/i.test(a) ? 'inline-flex' : 'none';
  if (ch) ch.style.display = e && /\.typ$/i.test(a) ? 'inline-flex' : 'none';
  if (b) b.style.display = e && /\.bib$/i.test(a) ? 'inline-flex' : 'none';
}
async function openBibHelper() {
  if (!proj || !files) return;
  if (!proj.canEdit) return toast('You only have view access to this project');
  const bibs = [...files.keys()].filter((n) => /\.bib$/i.test(n)).sort();
  if (bibs.includes(active)) {
    bibs.splice(bibs.indexOf(active), 1);
    bibs.unshift(active);
  }
  let kind = 'article',
    vals = {},
    key = '',
    keyTouched = false,
    bibTarget = '';
  const hasBibLine = (() => {
    const m = files.get(mainName());
    return !!m && /bibliography\s*\(/.test(m.toString());
  })();
  const r = await modal((c, done) => {
    c.classList.add('wide');
    const T = () => BIBT[kind],
      fieldsOf = () => T().f,
      entryKey = () => key || bibKey(vals) || 'newref';
    const draw = () => {
      const tv = bibTarget || bibs[0] || 'refs.bib';
      bibTarget = tv;
      c.innerHTML =
        `<b>Add a reference</b>` +
        `<p class="mm">Pick the kind of source, fill in what you know and it is added ` +
        `to your .bib file. Or paste a DOI to fill it in for you.</p>` +
        `<div class="bibk">${Object.entries(BIBT)
          .map(
            ([k, t]) =>
              `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${t.label}</button>`,
          )
          .join('')}</div>` +
        `<div class="bibdoi">` +
        `<input type="text" id="bibdoi" placeholder="Have a DOI? e.g. 10.1000/xyz123" autocomplete="off" ` +
        `spellcheck="false"><button id="bibgo">Fill in</button></div>` +
        `<div class="bibf">` +
        fieldsOf()
          .map(
            ([k, l, p]) =>
              `<label>${l}<input type="text" data-f="${k}" value="${esc(vals[k] || '')}" placeholder="${esc(p || '')}` +
              `" autocomplete="off" spellcheck="false"></label>`,
          )
          .join('') +
        `<label>Citation key<input type="text" id="bibkey" value="${esc(entryKey())}` +
        `" autocomplete="off" spellcheck="false"></label></div>` +
        `<div class="bibt"><div class="bibtd"><span>Add to</span>` +
        ddHtml(
          'bibtgt',
          (bibs.length ? bibs : ['refs.bib']).map((n) => [n, n]),
          tv,
        ) +
        `</div>` +
        (hasBibLine
          ? ''
          : '<label class="te-chk">' +
            '<input type="checkbox" id="bibline" checked> Also add <code>#bibliography</code> ' +
            'to the main document</label>') +
        `</div>` +
        `<pre class="bibpre" id="bibpre"></pre><div class="row">` +
        `<button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok">Add reference</button></div>`;
      bind();
      pre();
    };
    const pre = () => {
      const e = c.querySelector('#bibpre');
      if (e) e.textContent = bibEntry(T().type, entryKey(), vals, fieldsOf());
    };
    const bind = () => {
      c.querySelector('[data-r=x]').onclick = () => done(null);
      c.querySelectorAll('[data-k]').forEach(
        (b) =>
          (b.onclick = () => {
            kind = b.dataset.k;
            draw();
          }),
      );
      c.querySelectorAll('[data-f]').forEach(
        (i) =>
          (i.oninput = () => {
            vals[i.dataset.f] = i.value;
            if (!keyTouched) {
              const k = bibKey(vals);
              if (k) {
                key = '';
                c.querySelector('#bibkey').value = k;
              }
            }
            pre();
          }),
      );
      c.querySelector('#bibkey').oninput = (e) => {
        key = e.target.value.replace(/[^\w:.\-]/g, '');
        keyTouched = !!key;
        pre();
      };
      ddOn.bibtgt = (v) => {
        bibTarget = v;
        pre();
      };
      const go = async () => {
        const d = c.querySelector('#bibdoi').value.trim();
        if (!d) return;
        const btn = c.querySelector('#bibgo');
        btn.disabled = true;
        btn.textContent = 'Looking up…';
        try {
          const r = await api('GET', 'cite?doi=' + encodeURIComponent(d));
          kind = BIBT[r.type] ? r.type : 'misc';
          vals = { ...r };
          key = '';
          keyTouched = false;
          draw();
        } catch (e) {
          toast(e.message);
          btn.disabled = false;
          btn.textContent = 'Fill in';
        }
      };
      c.querySelector('#bibgo').onclick = go;
      c.querySelector('#bibdoi').onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          go();
        }
      };
      c.querySelector('[data-r=ok]').onclick = () => {
        const file = bibTarget,
          bl = c.querySelector('#bibline');
        if (!(vals.title || '').trim() && !(vals.author || '').trim())
          return toast('Fill in at least a title or an author');
        done({
          file,
          key: entryKey(),
          text: bibEntry(T().type, entryKey(), vals, fieldsOf()),
          line: !!(bl && bl.checked),
        });
      };
    };
    draw();
    c.querySelector('[data-f]').focus();
  });
  if (!r || !files) return;
  let k = r.key,
    text = r.text;
  const t = files.get(r.file),
    cur = t ? t.toString() : '';
  if (
    new RegExp('@\\w+\\s*\\{\\s*' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*,', 'i').test(
      cur,
    )
  ) {
    let i = 0,
      k2;
    do {
      k2 = k + String.fromCharCode(97 + i++);
    } while (new RegExp('\\{\\s*' + k2 + '\\s*,', 'i').test(cur) && i < 26);
    text = text.replace('{' + k + ',', '{' + k2 + ',');
    k = k2;
  }
  ydoc.transact(() => {
    if (t)
      t.insert(
        t.length,
        (cur && !cur.endsWith('\n') ? '\n' : '') + (cur ? '\n' : '') + text + '\n',
      );
    else files.set(r.file, new Y.Text(text + '\n'));
    const mt = files.get(mainName());
    if (r.line && mt && !/bibliography\s*\(/.test(mt.toString())) {
      const ms = mt.toString();
      mt.insert(mt.length, (ms.endsWith('\n') ? '' : '\n') + '\n#bibliography("' + r.file + '")\n');
    }
  });
  toast(
    'Added. Cite it with @' +
      k +
      (r.line ? '' : ' (and make sure ' + mainName() + ' has #bibliography("' + r.file + '"))'),
  );
}
$('bibbtn').onclick = () => openBibHelper();
