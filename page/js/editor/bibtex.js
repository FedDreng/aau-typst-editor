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
// Shows the buttons that fit the open file: tables and charts for .typ, references for .bib.
function toolVis() {
  const edit = !!(proj && proj.canEdit),
    show = (id, ending) => {
      const b = $(id);
      if (b) b.style.display = edit && ending.test(active || '') ? 'inline-flex' : 'none';
    };
  show('tblbtn', /\.typ$/i);
  show('chartbtn', /\.typ$/i);
  show('bibbtn', /\.bib$/i);
}
// Puts entries at the end of a .bib file, with an empty line before them. Makes the file if needed.
function appendBib(file, text) {
  const t = files.get(file);
  if (!t) return files.set(file, new Y.Text(text + '\n'));
  const cur = t.toString();
  t.insert(t.length, (cur && !cur.endsWith('\n') ? '\n' : '') + (cur ? '\n' : '') + text + '\n');
}
const printsBib = (t) => /bibliography\s*\(/.test(t.toString());
// `key`, or with a letter after it (key2024a) when `bib` has an entry of that name
function freeBibKey(key, bib) {
  const taken = (k) =>
    new RegExp('@\\w+\\s*\\{\\s*' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*,', 'i').test(
      bib,
    );
  if (!taken(key)) return key;
  const free = [...'abcdefghijklmnopqrstuvwxyz'].find((x) => !taken(key + x));
  return key + (free || 'z');
}

// `w`: the window's state, see askReference; `key`: the citation key to show
function bibHelperHtml(w, key) {
  const kind = ([k, t]) =>
    `<button data-k="${k}" class="${k === w.kind ? 'on' : ''}">${t.label}</button>`;
  const field = ([k, label, hint]) =>
    `<label>${label}<input type="text" data-f="${k}" value="${esc(w.vals[k] || '')}" ` +
    `placeholder="${esc(hint || '')}" autocomplete="off" spellcheck="false"></label>`;
  return (
    `<b>Add a reference</b>` +
    `<p class="mm">Pick the kind of source, fill in what you know and it is added ` +
    `to your .bib file. Or paste a DOI to fill it in for you.</p>` +
    `<div class="bibk">${Object.entries(BIBT).map(kind).join('')}</div>` +
    `<div class="bibdoi"><input type="text" id="bibdoi" ` +
    `placeholder="Have a DOI? e.g. 10.1000/xyz123" autocomplete="off" spellcheck="false">` +
    `<button id="bibgo">Fill in</button></div>` +
    `<div class="bibf">${BIBT[w.kind].f.map(field).join('')}` +
    `<label>Citation key<input type="text" id="bibkey" value="${esc(key)}" ` +
    `autocomplete="off" spellcheck="false"></label></div>` +
    `<div class="bibt"><div class="bibtd"><span>Add to</span>` +
    ddHtml(
      'bibtgt',
      w.bibs.map((n) => [n, n]),
      w.file,
    ) +
    `</div>` +
    (w.printed
      ? ''
      : `<label class="te-chk"><input type="checkbox" id="bibline" checked> Also add ` +
        `<code>#bibliography</code> to the main document</label>`) +
    `</div>` +
    `<pre class="bibpre" id="bibpre"></pre><div class="row">` +
    `<button data-r="x">Cancel</button>` +
    `<button class="primary" data-r="ok">Add reference</button></div>`
  );
}

// The window where you fill in a source. `bibs`: the .bib files to choose from, `printed`: whether
// the main document prints a reference list. → { file, key, text, line: also print the list }
function askReference(bibs, printed) {
  const w = {
    bibs,
    printed,
    file: bibs[0], // the .bib file to add it to
    kind: 'article',
    vals: {}, // the fields
    key: '', // the citation key, when you typed one yourself
  };
  const keyOf = () => w.key || bibKey(w.vals) || 'newref',
    textOf = () => bibEntry(BIBT[w.kind].type, keyOf(), w.vals, BIBT[w.kind].f);
  return modal((c, done) => {
    c.classList.add('wide');
    const q = (sel) => c.querySelector(sel),
      showCode = () => (q('#bibpre').textContent = textOf());
    const draw = () => {
      c.innerHTML = bibHelperHtml(w, keyOf());
      bind();
      showCode();
    };
    const lookUp = async () => {
      const doi = q('#bibdoi').value.trim(),
        btn = q('#bibgo');
      if (!doi) return;
      btn.disabled = true;
      btn.textContent = 'Looking up…';
      try {
        const r = await api('GET', 'cite?doi=' + encodeURIComponent(doi));
        w.kind = BIBT[r.type] ? r.type : 'misc';
        w.vals = { ...r };
        w.key = '';
        draw();
      } catch (e) {
        toast(e.message);
        btn.disabled = false;
        btn.textContent = 'Fill in';
      }
    };
    const bind = () => {
      q('[data-r=x]').onclick = () => done(null);
      c.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => {
          w.kind = b.dataset.k;
          draw();
        };
      });
      c.querySelectorAll('[data-f]').forEach((i) => {
        i.oninput = () => {
          w.vals[i.dataset.f] = i.value;
          // the key follows the author and year, until you type one yourself
          if (!w.key && bibKey(w.vals)) q('#bibkey').value = bibKey(w.vals);
          showCode();
        };
      });
      q('#bibkey').oninput = (e) => {
        w.key = e.target.value.replace(/[^\w:.\-]/g, '');
        showCode();
      };
      ddOn.bibtgt = (v) => (w.file = v);
      q('#bibgo').onclick = lookUp;
      q('#bibdoi').onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        lookUp();
      };
      q('[data-r=ok]').onclick = () => {
        if (!(w.vals.title || '').trim() && !(w.vals.author || '').trim())
          return toast('Fill in at least a title or an author');
        const line = q('#bibline');
        done({ file: w.file, key: keyOf(), text: textOf(), line: !!(line && line.checked) });
      };
    };
    draw();
    q('[data-f]').focus();
  });
}

async function openBibHelper() {
  if (!proj || !files) return;
  if (!proj.canEdit) return toast('You only have view access to this project');
  // the .bib files, the open one first
  const bibs = [...files.keys()]
    .filter((n) => /\.bib$/i.test(n))
    .sort((a, b) => (b === active) - (a === active) || (a < b ? -1 : 1));
  const main = files.get(mainName()),
    r = await askReference(bibs.length ? bibs : ['refs.bib'], !!main && printsBib(main));
  if (!r || !files) return;
  const bib = files.get(r.file),
    key = freeBibKey(r.key, bib ? bib.toString() : ''),
    text = r.text.replace('{' + r.key + ',', '{' + key + ','),
    list = `#bibliography("${r.file}")`;
  ydoc.transact(() => {
    appendBib(r.file, text);
    const t = files.get(mainName());
    if (r.line && t && !printsBib(t))
      t.insert(t.length, (t.toString().endsWith('\n') ? '' : '\n') + `\n${list}\n`);
  });
  toast(
    `Added. Cite it with @${key}` + (r.line ? '' : ` (and make sure ${mainName()} has ${list})`),
  );
}
$('bibbtn').onclick = () => openBibHelper();
