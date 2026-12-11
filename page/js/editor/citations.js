/*
 * Citations: putting in @key from the project's .bib file, and adding a new
 * source.
 */

function bibEntries(text) {
  const out = [],
    re = /@(\w+)\s*\{\s*([^,\s{}]+)\s*,/g;
  let m;
  while ((m = re.exec(text))) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue;
    let j = text.indexOf('{', m.index),
      d = 0;
    for (; j < text.length; j++) {
      if (text[j] === '{') d++;
      else if (text[j] === '}') {
        d--;
        if (!d) break;
      }
    }
    const body = text.slice(m.index + m[0].length, j);
    const f = (name) => {
      const r = new RegExp('(?:^|[,\\s])' + name + '\\s*=\\s*([{"])', 'i').exec(body);
      if (!r) return '';
      let k = r.index + r[0].length,
        d2 = 1,
        q = r[1] === '"',
        v = '';
      for (; k < body.length; k++) {
        const c = body[k];
        if (q) {
          if (c === '"') break;
        } else {
          if (c === '{') d2++;
          else if (c === '}') {
            d2--;
            if (!d2) break;
          }
        }
        v += c;
      }
      return v.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    };
    out.push({
      key: m[2],
      type: m[1].toLowerCase(),
      author: f('author') || f('editor'),
      year: f('year') || (/\d{4}/.exec(f('date')) || [''])[0],
      title: f('title'),
    });
    re.lastIndex = Math.max(re.lastIndex, j);
  }
  return out;
}
function allCites() {
  const out = [];
  if (!files) return out;
  files.forEach((t, n) => {
    if (/\.bib$/i.test(n)) {
      for (const e of bibEntries(t.toString())) out.push(Object.assign(e, { file: n }));
    } else if (/\.ya?ml$/i.test(n)) {
      for (const m of t.toString().matchAll(/^([A-Za-z][\w:.-]*):\s*$/gm))
        out.push({ key: m[1], type: '', author: '', year: '', title: '', file: n });
    }
  });
  return out;
}
const shortAuthor = (a) => {
  if (!a) return '';
  const l = a.split(/\s+and\s+/i),
    f = l[0].trim(),
    last = f.includes(',') ? f.split(',')[0].trim() : f.split(/\s+/).pop();
  return last + (l.length > 1 ? ' et al.' : '');
};
const citeDetail = (c) =>
  [shortAuthor(c.author), c.year].filter(Boolean).join(' ') +
    (c.title
      ? (c.author || c.year ? ' - ' : '') +
        (c.title.length > 42 ? c.title.slice(0, 40) + '...' : c.title)
      : '') || 'citation';
const BIB_SKELETON = `@article{key2024,
  author  = {Last, First and Last, First},
  title   = {Title of the work},
  journal = {Journal name},
  year    = {2024},
  volume  = {1},
  pages   = {1--10},
}`;
function openCite() {
  if (!proj || !files) return Promise.resolve();
  if (!proj.canEdit) {
    toast('This project is view-only');
    return Promise.resolve();
  }
  return modal((c, done) => {
    c.classList.add('wide');
    let q = '',
      adding = false,
      draft = '',
      err = '';
    const hasBib = () => [...files.values()].some((t) => /bibliography\s*\(/.test(t.toString()));
    const paint = () => {
      const list = allCites();
      if (adding) {
        c.innerHTML =
          `<b>Add a reference</b>` +
          `<p class="mm">Paste a BibTeX entry (most library sites, Google Scholar and ` +
          `DOI pages offer one under "Cite" or "Export"). It is saved to your bibliography ` +
          `file.</p>` +
          `<textarea id="bibin" rows="9" spellcheck="false" placeholder="@article{key2024, ...}">` +
          `${esc(draft)}</textarea>` +
          (err ? `<p class="mm" style="color:var(--err)">${esc(err)}</p>` : '') +
          `<div class="row"><button data-r="skel">Insert example</button>` +
          `<button data-r="back">Back</button>` +
          `<button class="primary" data-r="add">Add reference</button></div>`;
        const ta = c.querySelector('#bibin');
        ta.focus();
        ta.oninput = () => {
          draft = ta.value;
        };
        c.querySelector('[data-r=skel]').onclick = () => {
          draft = BIB_SKELETON;
          err = '';
          paint();
        };
        c.querySelector('[data-r=back]').onclick = () => {
          adding = false;
          err = '';
          paint();
        };
        c.querySelector('[data-r=add]').onclick = () => {
          const ents = bibEntries(draft);
          if (!ents.length) {
            err = 'No BibTeX entry found. It should start with something like @article{key, ...';
            paint();
            return;
          }
          const dup = ents.find((e) => list.some((x) => x.key === e.key));
          if (dup) {
            err =
              'A reference with the key "' +
              dup.key +
              '" already exists. Change the key in your entry.';
            paint();
            return;
          }
          const names = [...files.keys()].filter((n) => /\.bib$/i.test(n)),
            target =
              names.find((n) => /^(sources|refs|references|bibliography)\.bib$/i.test(n)) ||
              names[0] ||
              'sources.bib';
          ydoc.transact(() => {
            const t = files.get(target);
            if (t) {
              const cur = t.toString();
              t.insert(
                t.length,
                (cur && !cur.endsWith('\n') ? '\n' : '') + (cur ? '\n' : '') + draft.trim() + '\n',
              );
            } else files.set(target, new Y.Text(draft.trim() + '\n'));
          });
          toast('Added ' + ents.map((e) => e.key).join(', ') + ' to ' + target);
          draft = '';
          adding = false;
          err = '';
          q = ents[0].key;
          paint();
        };
        return;
      }
      const ql = q.toLowerCase(),
        shown = list.filter(
          (x) =>
            !ql ||
            (x.key + ' ' + x.author + ' ' + x.title + ' ' + x.year).toLowerCase().includes(ql),
        );
      c.innerHTML =
        `<b>Cite a source</b><input type="text" id="cq" value="${esc(q)}` +
        `" placeholder="Search by author, title, year or key" autocomplete="off" spellcheck="false">` +
        `<div class="ppl">` +
        (shown.length
          ? shown
              .map(
                (x) =>
                  `<button class="cit" data-k="${esc(x.key)}"><span><b>${esc(x.key)}` +
                  `</b> <small>${esc(citeDetail(x))}</small></span></button>`,
              )
              .join('')
          : `<p class="mm">` +
            (list.length
              ? 'Nothing matches your search.'
              : 'No references yet. Add one to get started.') +
            `</p>`) +
        `</div>` +
        (!hasBib()
          ? `<p class="mm">Your document does not print a reference list yet. <button class="link" data-r="addbib">Add ` +
            `one to main.typ</button></p>`
          : '') +
        `<div class="row"><button data-r="new">+ Add a reference</button><button data-r="x">Close</button></div>`;
      const qi = c.querySelector('#cq');
      qi.focus();
      qi.setSelectionRange(q.length, q.length);
      qi.oninput = () => {
        q = qi.value;
        const pos = qi.selectionStart;
        paint();
        const n = c.querySelector('#cq');
        n.focus();
        n.setSelectionRange(pos, pos);
      };
      qi.onkeydown = (e) => {
        if (e.key === 'Enter') {
          const b = c.querySelector('.cit');
          if (b) {
            e.preventDefault();
            b.click();
          }
        }
      };
      c.querySelectorAll('.cit').forEach(
        (b) =>
          (b.onclick = () => {
            insert(b.dataset.k);
            done(true);
          }),
      );
      c.querySelector('[data-r=new]').onclick = () => {
        adding = true;
        paint();
      };
      c.querySelector('[data-r=x]').onclick = () => done(null);
      const ab = c.querySelector('[data-r=addbib]');
      if (ab)
        ab.onclick = () => {
          const bibs = [...files.keys()].filter((n) => /\.(bib|ya?ml)$/i.test(n)),
            b = bibs[0] || 'sources.bib',
            m = files.get(mainName());
          if (m) {
            m.insert(m.length, '\n#bibliography("' + b + '")\n');
          }
          paint();
          toast('Added #bibliography("' + b + '") to main.typ');
        };
    };
    const insert = (key) => {
      if (!view || !/\.typ$/i.test(active || '')) {
        toast('Open a .typ file to insert a citation');
        return;
      }
      const sel = view.state.selection.main,
        text = '@' + key;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
        scrollIntoView: true,
      });
      view.focus();
    };
    paint();
  });
}
document.addEventListener('keydown', (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.shiftKey &&
    e.key.toLowerCase() === 'k' &&
    mode === 'editor' &&
    !document.querySelector('.modal')
  ) {
    e.preventDefault();
    openCite().catch((x) => toast(x.message));
  }
});
const projectNames = () => {
  const lab = new Set();
  files.forEach((t) => {
    for (const m of t.toString().matchAll(/<([A-Za-z][\w:.-]*)>/g)) lab.add(m[1]);
  });
  return {
    files: [...files.keys()],
    assets: [...assets.keys()],
    labels: [...lab],
    cites: allCites().map((c) => ({ key: c.key, detail: citeDetail(c) })),
  };
};
