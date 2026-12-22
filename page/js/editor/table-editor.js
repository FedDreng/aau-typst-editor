/*
 * Word and character counts for the open file, and the visual table editor: edit
 * a Typst table as a grid and get the markup back.
 */

const fmtI = (n) => Number(n || 0).toLocaleString();
// counted the same way as on the server (src/wslib.js), for the Stats tab
const countText = (src) => WSLIB.countText(src);
let wcLast = null,
  wcT;
const wcSoon = () => {
  clearTimeout(wcT);
  wcT = setTimeout(updateCounts, 350);
};
/* Report pages: in a project made with the AAU template, how many pages the main text takes,
   without the front page, colophon, abstract, preface, table of contents, references and
   appendix. The template numbers its pages I, II, … before the main text, 1, 2, … in it, and A,
   B, … in the appendix, so the number at the bottom of each preview page tells which is which.
   The references go on with 1, 2, … too, and are found by their heading. */
// a chapter number may come first ("7 References", "7. References")
const REPORT_REFS =
  /^(\d+\.?\s*)?(references|reference list|bibliography|works cited|sources|literature|referencer|referenceliste|litteratur|litteraturliste|kilder|kildeliste|bibliografi)$/i;
// how far down its page a piece of text is (in points), from the moves of the groups around it
function runTop(g, page) {
  let y = 0;
  for (let n = g; n && n !== page; n = n.parentElement) {
    const t = (n.getAttribute && n.getAttribute('transform')) || '';
    const m =
      /translate\(\s*[-\d.e]+[ ,]+([-\d.e]+)\s*\)/.exec(t) ||
      /matrix\((?:\s*[-\d.e]+[ ,]+){5}([-\d.e]+)\s*\)/.exec(t);
    if (m) y += +m[1];
  }
  return y;
}
// what each preview page is: 'main', 'refs' or 'other'. Kept per page element: the preview
// makes new ones when it changes, and the counts are asked for on every keystroke in between.
const reportPageKind = new WeakMap();
// → the number of main text pages, from the preview's pages (svg.pg elements)
function reportPages(pgs) {
  let n = 0;
  for (const s of pgs) {
    let k = reportPageKind.get(s);
    if (!k) reportPageKind.set(s, (k = pageKind(s)));
    if (k === 'refs') break;
    if (k === 'main') n++;
  }
  return n;
}
function pageKind(s) {
  const p = s.querySelector('.typst-page');
  if (!p) return 'other';
  const h = parseFloat(p.getAttribute('data-page-height')) || 842;
  const runs = [];
  for (const g of p.querySelectorAll('.typst-text')) {
    const t = ((g.querySelector('.tsel') || {}).textContent || '').trim();
    if (t) runs.push({ t, y: runTop(g, p) });
  }
  // the page number: digits at the bottom of the page
  if (!runs.some((r) => r.y > h * 0.9 && /^\d+$/.test(r.t))) return 'other';
  // "References" as a line of its own near the top starts the list of sources. Not only the
  // first line: something can come before it on that page (a figure that floats there from the
  // last chapter). A heading can be in more than one piece, so the pieces of a line are joined.
  const lines = new Map();
  for (const r of runs) {
    if (r.y <= h * 0.08 || r.y > h * 0.45) continue;
    const k = Math.round(r.y);
    lines.set(k, (lines.has(k) ? lines.get(k) + ' ' : '') + r.t);
  }
  for (const t of lines.values())
    if (REPORT_REFS.test(t.replace(/\s+/g, ' ').trim())) return 'refs';
  return 'main';
}
// The main text pages of a project, as last counted in this browser, for Stats (which only has
// the text from the server, not the pages): { n, d } with d the day it was counted
const mainPagesKey = (code) => 'aau-mainpages:' + code;
function rememberMainPages(code, n) {
  const d = new Date().toISOString().slice(0, 10),
    old = mainPagesOf(code);
  if (!old || old.n !== n || old.d !== d) store.set(mainPagesKey(code), JSON.stringify({ n, d }));
}
function mainPagesOf(code) {
  try {
    const v = JSON.parse(store.get(mainPagesKey(code)) || 'null');
    return v && v.n > 0 ? v : null;
  } catch {
    return null;
  }
}
function updateCounts() {
  try {
    applySpell();
  } catch {}
  const b = $('wc');
  if (!b) return;
  if (!proj || !files) {
    b.textContent = '';
    wcLast = null;
    return;
  }
  let all = '';
  files.forEach((t, n) => {
    if (/\.typ$/i.test(n)) all += t.toString() + '\n';
  });
  const c = countText(all),
    pgs = document.querySelectorAll('#view svg.pg'),
    pg = pgs.length;
  // report pages, only for the AAU template (it marks where the main text starts), and only
  // when the preview shows the whole report
  const rp =
    pg && all.includes('<body-start>') && previewName() === mainName() && !supLimited()
      ? reportPages(pgs)
      : 0;
  let sel = null;
  if (view) {
    const s = view.state.selection.main;
    if (!s.empty) sel = countText(view.state.sliceDoc(s.from, s.to));
  }
  wcLast = { ...c, pg, rp, sel };
  if (rp) rememberMainPages(proj.code, rp);
  b.textContent =
    (sel && sel.words ? fmtI(sel.words) + ' / ' : '') +
    fmtI(c.words) +
    ' words' +
    (pg ? ' · ' + pg + (pg === 1 ? ' page' : ' pages') : '') +
    (rp ? ' · ' + rp + ' main text' : '');
  b.title = rp
    ? 'Main text: the pages numbered 1, 2, 3 …, without the front pages, table of contents, ' +
      'references and appendix. Click for more.'
    : 'Word, character and page count';
}
function showCounts() {
  updateCounts();
  const c = wcLast;
  if (!c) return;
  modal((m, done) => {
    const row = (a, b) => `<tr><td>${a}</td><td><b>${b}</b></td></tr>`;
    m.innerHTML =
      `<b>Document statistics</b><table class="wct">` +
      (row('Words', fmtI(c.words)) +
        row('Characters (with spaces)', fmtI(c.chars)) +
        row('Characters (no spaces)', fmtI(c.nospace)) +
        row('Pages', c.pg ? fmtI(c.pg) : 'Not compiled yet') +
        (c.rp ? row('Pages of main text', fmtI(c.rp)) : '') +
        row('Reading time', 'about ' + Math.max(1, Math.round(c.words / 200)) + ' min') +
        (c.sel && c.sel.words ? row('Selected words', fmtI(c.sel.words)) : '')) +
      `</table>` +
      `<p class="mm">Counted from the text in your .typ files. Code and comments ` +
      `are skipped, so Word may count slightly differently.</p>` +
      (c.rp
        ? `<p class="mm">Pages of main text: the pages numbered 1, 2, 3 …, so without the ` +
          `front page, abstract, preface, table of contents, references and appendix.</p>`
        : '') +
      `<div class="row"><button class="primary" data-r="x">Close</button></div>`;
    m.querySelector('[data-r=x]').onclick = () => done(null);
    m.querySelector('[data-r=x]').focus();
  });
}
$('wc').onclick = showCounts;

/* ---------- visual table editor ---------- */
const bracketsOk = (s) => {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '[') d++;
    else if (ch === ']') {
      d--;
      if (d < 0) return false;
    }
  }
  return d === 0;
};
const tdCell = (t) => {
  t = String(t).replace(/\n/g, ' ');
  return '[' + (bracketsOk(t) ? t : t.replace(/\\?([\[\]])/g, '\\$1')) + ']';
};
function matchClose(src, open) {
  // index of the ")" that closes the "(" at src[open]; skips [content] and strings
  let d = 0,
    br = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (br > 0) {
      if (ch === '[') br++;
      else if (ch === ']') br--;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '\\') i++;
        i++;
      }
      continue;
    }
    if (ch === '[') br = 1;
    else if (ch === '(') d++;
    else if (ch === ')') {
      d--;
      if (d === 0) return i;
    }
  }
  return -1;
}
function splitTop(s) {
  // top-level comma split
  const out = [];
  let d = 0,
    br = 0,
    cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') {
      cur += ch + (s[i + 1] || '');
      i++;
      continue;
    }
    if (br > 0) {
      cur += ch;
      if (ch === '[') br++;
      else if (ch === ']') br--;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\') j++;
        j++;
      }
      cur += s.slice(i, j + 1);
      i = j;
      continue;
    }
    if (ch === '[') {
      br = 1;
      cur += ch;
      continue;
    }
    if (ch === '(' || ch === '{') d++;
    else if (ch === ')' || ch === '}') d--;
    if (ch === ',' && d === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}
function findTable(src, pos) {
  const re = /(?<![\w.])table\(/g;
  let m,
    best = null;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1,
      close = matchClose(src, open);
    if (close < 0) continue;
    let from = m.index;
    if (src[from - 1] === '#') from--;
    if (pos >= from && pos <= close + 1)
      best = { from, to: close + 1, inner: src.slice(open + 1, close) };
  }
  return best;
}
function parseTable(t) {
  const args = splitTop(t.inner),
    st = { cols: 0, colsRaw: '', alignRaw: '', aligns: [], header: false, extra: [], rows: [] };
  let cells = [],
    hdr = [];
  const isCell = (a) => a[0] === '[' && a[a.length - 1] === ']' && bracketsOk(a.slice(1, -1));
  for (const a of args) {
    let n;
    if ((n = /^columns\s*:\s*([\s\S]+)$/.exec(a))) {
      st.colsRaw = n[1].trim();
    } else if ((n = /^align\s*:\s*([\s\S]+)$/.exec(a))) {
      st.alignRaw = n[1].trim();
    } else if (/^[A-Za-z][\w-]*\s*:/.test(a)) {
      st.extra.push(a);
    } else if ((n = /^table\.header\(([\s\S]*)\)$/.exec(a))) {
      const hs = splitTop(n[1]);
      if (!hs.every((x) => isCell(x) || /^[A-Za-z][\w-]*\s*:/.test(x))) return null;
      hdr = hs.filter(isCell).map((x) => x.slice(1, -1));
      st.header = true;
    } else if (isCell(a)) cells.push(a.slice(1, -1));
    else return null;
  }
  if (/^\d+$/.test(st.colsRaw)) st.cols = +st.colsRaw;
  else if (st.colsRaw[0] === '(' && st.colsRaw.slice(-1) === ')')
    st.cols = splitTop(st.colsRaw.slice(1, -1)).length;
  else if (!st.colsRaw) st.cols = hdr.length || 0;
  if (!st.cols || st.cols > 12) return null;
  const al = st.alignRaw;
  if (al) {
    if (/^(left|center|right|auto)$/.test(al)) st.aligns = Array(st.cols).fill(al);
    else if (al[0] === '(' && al.slice(-1) === ')') {
      const p = splitTop(al.slice(1, -1));
      if (p.length === st.cols && p.every((x) => /^(left|center|right|auto)$/.test(x)))
        st.aligns = p;
      else st.keepAlign = true;
    } else st.keepAlign = true;
  }
  if (st.header)
    hdr = hdr.map((x) => {
      const m = /^\s*\*([^*]*)\*\s*$/.exec(x);
      return m ? m[1] : x;
    });
  const all = hdr.concat(cells);
  for (let i = 0; i < all.length; i += st.cols) {
    const r = all.slice(i, i + st.cols);
    while (r.length < st.cols) r.push('');
    st.rows.push(r);
  }
  if (!st.rows.length) st.rows.push(Array(st.cols).fill(''));
  while (st.aligns.length < st.cols) st.aligns.push('left');
  st.aligns = st.aligns.map((x) => (x === 'auto' ? 'left' : x));
  return st;
}
function genTable(st, fig, caption) {
  const n = st.cols,
    L = [];
  L.push('  columns: ' + (st.colsRaw && st.colsRawN === n ? st.colsRaw : n) + ',');
  if (st.keepAlign && st.alignRaw && st.colsRawN === n) L.push('  align: ' + st.alignRaw + ',');
  else if (st.aligns.some((a) => a !== 'left')) L.push('  align: (' + st.aligns.join(', ') + '),');
  st.extra.forEach((x) => L.push('  ' + x + ','));
  st.rows.forEach((r, i) => {
    if (i === 0 && st.header)
      L.push(
        '  table.header(' +
          r
            .map((x) => tdCell(/^\s*\*/.test(x) || !x.trim() ? x : '*' + x.trim() + '*'))
            .join(', ') +
          '),',
      );
    else L.push('  ' + r.map(tdCell).join(', ') + ',');
  });
  const tbl = 'table(\n' + L.join('\n') + '\n)';
  if (fig)
    return (
      '#figure(\n' +
      tbl
        .split('\n')
        .map((l) => '  ' + l)
        .join('\n') +
      ',\n  caption: ' +
      tdCell(caption || 'Caption') +
      ',\n)'
    );
  return tbl;
}
function insertAtLine(code) {
  if (!view) return;
  const ln = view.state.doc.lineAt(view.state.selection.main.head),
    empty = !ln.text.trim();
  view.dispatch({
    changes: empty
      ? { from: ln.from, to: ln.to, insert: code }
      : { from: ln.to, insert: '\n\n' + code },
    scrollIntoView: true,
  });
  view.focus();
}
async function openTableEditor() {
  if (!view || !proj || !proj.canEdit || !/\.typ$/i.test(active || ''))
    return toast('Open a .typ file to insert a table');
  const src = view.state.doc.toString(),
    pos = view.state.selection.main.head,
    found = findTable(src, pos);
  let st = found && parseTable(found),
    editing = !!st,
    note = '';
  if (found && !st)
    note = 'That table uses code the visual editor cannot read, so this inserts a new one instead.';
  if (!st)
    st = {
      cols: 3,
      colsRaw: '',
      alignRaw: '',
      aligns: ['left', 'left', 'left'],
      header: true,
      extra: [],
      rows: [
        ['Name', 'Value', 'Notes'],
        ['', '', ''],
        ['', '', ''],
      ],
    };
  st.colsRawN = st.cols;
  let fig = false,
    caption = '';
  const code = await modal((c, done) => {
    c.classList.add('wide', 'te-card');
    const draw = () => {
      c.innerHTML =
        `<b>` +
        (editing ? 'Edit table' : 'Insert a table') +
        `</b>` +
        (note ? `<p class="mm">${esc(note)}</p>` : '') +
        `<div class="te-tools"><button data-t="ar">+ Row</button>` +
        `<button data-t="dr"${st.rows.length < 2 ? ' disabled' : ''}` +
        `>&minus; Row</button><button data-t="ac"` +
        `${st.cols >= 12 ? ' disabled' : ''}>+ Column</button><button data-t="dc"` +
        `${st.cols < 2 ? ' disabled' : ''}>&minus; Column</button>` +
        `<label class="te-chk"><input type="checkbox" data-t="hd"` +
        `${st.header ? ' checked' : ''}> Header row</label></div>` +
        `<div class="te-wrap"><table class="te"><thead><tr>` +
        st.aligns
          .map(
            (a, i) =>
              `<th><button data-al="${i}" title="Column alignment: click to change">` +
              (a === 'left'
                ? '&#8676; Left'
                : a === 'center'
                  ? '&#8596; Center'
                  : 'Right &#8677;') +
              `</button></th>`,
          )
          .join('') +
        `</tr></thead><tbody>` +
        st.rows
          .map(
            (r, y) =>
              `<tr` +
              (y === 0 && st.header ? ' class="hr"' : '') +
              `>` +
              r
                .map(
                  (v, x) =>
                    `<td><input type="text" data-y="${y}" data-x="${x}" value="${esc(v)}` +
                    `" autocomplete="off" spellcheck="false" style="text-align:${st.aligns[x]}">` +
                    `</td>`,
                )
                .join('') +
              `</tr>`,
          )
          .join('') +
        '</tbody></table></div>' +
        (editing
          ? ''
          : `<label class="te-chk"><input type="checkbox" data-t="fg"` +
            `${fig ? ' checked' : ''}> Wrap in a figure with a caption</label>` +
            (fig
              ? `<input type="text" data-t="cap" value="${esc(caption)}" placeholder="Caption" autocomplete="off">`
              : '')) +
        `<p class="mm">Tab moves between cells (and adds a row at the end). You can ` +
        `paste cells straight from Excel or Google Sheets.</p><div class="row">` +
        `<button data-r="x">Cancel</button><button class="primary" data-r="ok">` +
        (editing ? 'Update table' : 'Insert table') +
        `</button></div>`;
      bind();
    };
    const grid = () => {
      c.querySelectorAll('input[data-y]').forEach((i) => {
        st.rows[+i.dataset.y][+i.dataset.x] = i.value;
      });
    };
    const bind = () => {
      c.querySelector('[data-r=x]').onclick = () => done(null);
      c.querySelector('[data-r=ok]').onclick = () => {
        grid();
        if (fig) {
          const ci = c.querySelector('[data-t=cap]');
          if (ci) caption = ci.value;
        }
        done(genTable(st, fig && !editing, caption));
      };
      c.querySelectorAll('[data-t]').forEach((b) => {
        const t = b.dataset.t;
        if (t === 'cap') {
          b.oninput = () => {
            caption = b.value;
          };
          return;
        }
        if (t === 'hd' || t === 'fg') {
          b.onchange = () => {
            grid();
            if (t === 'hd') st.header = b.checked;
            else fig = b.checked;
            draw();
            const f = c.querySelector(t === 'fg' ? '[data-t=cap]' : 'input[data-y]');
            if (f) f.focus();
          };
          return;
        }
        b.onclick = () => {
          grid();
          if (t === 'ar') st.rows.push(Array(st.cols).fill(''));
          else if (t === 'dr' && st.rows.length > 1) st.rows.pop();
          else if (t === 'ac' && st.cols < 12) {
            st.cols++;
            st.aligns.push('left');
            st.rows.forEach((r) => r.push(''));
          } else if (t === 'dc' && st.cols > 1) {
            st.cols--;
            st.aligns.pop();
            st.rows.forEach((r) => r.pop());
          }
          draw();
        };
      });
      c.querySelectorAll('[data-al]').forEach(
        (b) =>
          (b.onclick = () => {
            grid();
            const i = +b.dataset.al,
              o = ['left', 'center', 'right'];
            st.aligns[i] = o[(o.indexOf(st.aligns[i]) + 1) % 3];
            st.keepAlign = false;
            draw();
            const f = c.querySelector('input[data-y]');
            if (f) f.focus();
          }),
      );
      c.querySelectorAll('input[data-y]').forEach((i) => {
        i.onkeydown = (e) => {
          const y = +i.dataset.y,
            x = +i.dataset.x;
          if (e.key === 'Enter') {
            e.preventDefault();
            const nx = c.querySelector(`input[data-y="${y + 1}"][data-x="${x}"]`);
            if (nx) nx.focus();
            else c.querySelector('[data-r=ok]').focus();
          } else if (
            e.key === 'Tab' &&
            !e.shiftKey &&
            y === st.rows.length - 1 &&
            x === st.cols - 1
          ) {
            e.preventDefault();
            grid();
            st.rows.push(Array(st.cols).fill(''));
            draw();
            const nx = c.querySelector(`input[data-y="${y + 1}"][data-x="0"]`);
            if (nx) nx.focus();
          }
        };
        i.onpaste = (e) => {
          const tx = (e.clipboardData || window.clipboardData).getData('text');
          if (!/[\t\n]/.test(tx.replace(/\r?\n$/, ''))) return;
          e.preventDefault();
          grid();
          const rows = tx
              .replace(/\r/g, '')
              .replace(/\n$/, '')
              .split('\n')
              .map((r) => r.split('\t')),
            y0 = +i.dataset.y,
            x0 = +i.dataset.x;
          const w = Math.min(12, Math.max(st.cols, x0 + Math.max(...rows.map((r) => r.length))));
          while (st.cols < w) {
            st.cols++;
            st.aligns.push('left');
            st.rows.forEach((r) => r.push(''));
          }
          rows.forEach((r, dy) => {
            while (st.rows.length <= y0 + dy && st.rows.length < 200)
              st.rows.push(Array(st.cols).fill(''));
            if (st.rows[y0 + dy])
              r.forEach((v, dx) => {
                if (x0 + dx < st.cols) st.rows[y0 + dy][x0 + dx] = v;
              });
          });
          draw();
        };
      });
    };
    draw();
    const f = c.querySelector('input[data-y]');
    if (f) f.focus();
  });
  if (!code || !view) return;
  if (editing && found && view.state.doc.toString() === src) {
    const ls = src.lastIndexOf('\n', found.from - 1) + 1,
      ind = /^[ \t]*/.exec(src.slice(ls))[0],
      hash = src[found.from] === '#';
    view.dispatch({
      changes: {
        from: found.from,
        to: found.to,
        insert:
          (hash ? '#' : '') +
          code
            .split('\n')
            .map((l, i) => (i ? ind + l : l))
            .join('\n'),
      },
      scrollIntoView: true,
    });
  } else insertAtLine(code[0] === '#' ? code : '#' + code);
  view.focus();
}
$('tblbtn').onclick = () => openTableEditor();
