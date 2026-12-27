/*
 * The chart editor (the bar chart icon above the code): type or paste labels and numbers in a
 * small grid, pick bars or lines, and a chart goes into the open .typ file. The drawing itself is
 * page/typst/charts.typ, which is added to the project the first time (as charts.typ), so the
 * code in the report only holds the labels and numbers. With the cursor inside a chart(...), the
 * button opens that chart again to change it. Uses matchClose, splitTop, tdCell, insertAtLine and
 * the grid of cells (gridKeys, gridPaste, replaceCall) from table-editor.js.
 */

// the text of page/typst/charts.typ, put in by the server when it builds the page
const CHART_LIB = /* include-text ../../typst/charts.typ */ '';
const CHART_FILE = 'charts.typ';
const CHART_MAX_SERIES = 4;

// a Typst string, and back
const tyStr = (s) =>
  '"' +
  String(s == null ? '' : s)
    .replace(/[\\"]/g, '\\$&')
    .replace(/\r?\n/g, ' ') +
  '"';
function unStr(s) {
  const m = /^"((?:[^"\\]|\\.)*)"$/s.exec(String(s).trim());
  if (!m) return null;
  return m[1].replace(/\\(u\{([0-9a-f]+)\}|.)/gi, (_, c, h) =>
    h ? String.fromCodePoint(parseInt(h, 16)) : { n: '\n', t: '\t', r: '\r' }[c] || c,
  );
}
// the items of a Typst array written as (a, b, c), or null
function tupleItems(s) {
  s = String(s).trim();
  if (s[0] !== '(' || matchClose(s, 0) !== s.length - 1) return null;
  return splitTop(s.slice(1, -1));
}
// A number typed in a cell: "12", "19.5", "19,5" (a decimal comma), "1 200", "-3". Empty is
// no value (null); anything else is NaN, which the window marks in red.
function chartNum(s) {
  s = String(s == null ? '' : s)
    .trim()
    .replace(/[\s\u00a0']/g, '')
    .replace(/^\u2212/, '-');
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
}
const numStr = (v) => (v == null ? 'none' : String(+v.toFixed(10)));
const tuple = (a) => (a.length === 1 ? '(' + a[0] + ',)' : '(' + a.join(', ') + ')');

// the chart(...) call around position pos in src: {from, to, inner} (from includes a "#")
function findChart(src, pos) {
  const re = /(?<![\w.-])chart\(/g;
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
// The chart's settings from the code, or null when it has something the window cannot show
// (such as numbers worked out in code). Arguments the window has no field for are kept as they
// are (height, colors, values).
function parseChart(inner) {
  const st = { kind: 'bar', labels: [], series: [], unit: '', extra: [] };
  for (const a of splitTop(inner)) {
    const m = /^([\w-]+)\s*:\s*([\s\S]*)$/.exec(a);
    if (!m) return null;
    const [, k, v] = m;
    if (k === 'kind') {
      const s = unStr(v);
      if (s !== 'bar' && s !== 'line') return null;
      st.kind = s;
    } else if (k === 'unit') {
      if ((st.unit = unStr(v)) == null) return null;
    } else if (k === 'labels') {
      const it = tupleItems(v);
      if (!it) return null;
      st.labels = it.map(unStr);
      if (st.labels.includes(null)) return null;
    } else if (k === 'series') {
      const it = tupleItems(v);
      if (!it) return null;
      for (const s of it) {
        const p = tupleItems(s),
          name = p && p.length === 2 && unStr(p[0]),
          nums = p && p.length === 2 && tupleItems(p[1]);
        if (name == null || name === false || !nums) return null;
        const vals = nums.map((x) => (x.trim() === 'none' ? null : chartNum(x)));
        if (vals.some((x) => Number.isNaN(x))) return null;
        st.series.push({ name, vals });
      }
    } else st.extra.push(a.trim());
  }
  if (!st.series.length || st.series.length > CHART_MAX_SERIES) return null;
  return st;
}
// the chart(...) code for the settings (without "#")
function genChart(st) {
  const n = st.labels.length,
    L = [
      'chart(',
      '  kind: ' + tyStr(st.kind) + ',',
      '  labels: ' + tuple(st.labels.map(tyStr)) + ',',
      '  series: (',
    ];
  for (const s of st.series) {
    const v = [];
    for (let i = 0; i < n; i++) v.push(numStr(s.vals[i] == null ? null : s.vals[i]));
    L.push('    (' + tyStr(s.name) + ', ' + tuple(v) + '),');
  }
  L.push('  ),');
  if (st.unit) L.push('  unit: ' + tyStr(st.unit) + ',');
  for (const e of st.extra) L.push('  ' + e + ',');
  L.push(')');
  return L.join('\n');
}

// Adds charts.typ to the project when it is not there. False when a different file of that name
// is in the way.
function ensureChartLib() {
  const f = files.get(CHART_FILE);
  if (f) {
    if (/#let chart\(/.test(f.toString())) return true;
    toast(
      'This project already has a file called ' +
        CHART_FILE +
        ' that is not the chart layout. Rename it, then try again.',
    );
    return false;
  }
  if (!CHART_LIB) {
    toast('The chart layout could not be loaded. Reload the page and try again.');
    return false;
  }
  files.set(CHART_FILE, new Y.Text(CHART_LIB));
  return true;
}

/* ---------- the window ---------- */

/* What it shows, `w`: { kind, unit, extra, names: the names of the series, cells: a row per label,
   with the label first and then a number (as typed) for each series, editing, note, fig, caption,
   bad: what is wrong }. */

const addChartRow = (w) => w.cells.push(Array(w.names.length + 1).fill(''));
function addChartSeries(w) {
  w.names.push('');
  w.cells.forEach((r) => r.push(''));
}
// what the four buttons do, by their data-t
const CHART_TOOLS = {
  ar: addChartRow,
  dr: (w) => w.cells.length > 1 && w.cells.pop(),
  as: (w) => w.names.length < CHART_MAX_SERIES && addChartSeries(w),
  ds: (w) => {
    if (w.names.length < 2) return;
    w.names.pop();
    w.cells.forEach((r) => r.pop());
  },
};

function chartEditorHtml(w) {
  const n = w.names.length,
    off = (test) => (test ? ' disabled' : '');
  const kind = (k, name) =>
    `<button data-k="${k}" class="${w.kind === k ? 'on' : ''}" ` +
    `aria-pressed="${w.kind === k}">${name}</button>`;
  const head = (name, i) =>
    `<th><input type="text" data-s="${i}" value="${esc(name)}" autocomplete="off" ` +
    `placeholder="${n > 1 ? 'Series ' + (i + 1) + ' name' : 'Name (optional)'}" ` +
    `aria-label="Name of series ${i + 1}"></th>`;
  const cell = (v, y, x) =>
    `<td${x > 0 && Number.isNaN(chartNum(v)) ? ' class="ce-bad"' : ''}>` +
    `<input type="text" data-y="${y}" data-x="${x}" value="${esc(v)}" autocomplete="off" ` +
    `spellcheck="false"${x ? ' inputmode="decimal" style="text-align:right"' : ''} ` +
    `placeholder="${x ? 'Number' : 'Label ' + (y + 1)}"></td>`;
  const figure =
    `<label class="te-chk"><input type="checkbox" data-t="fg"${w.fig ? ' checked' : ''}>` +
    ` Numbered figure with a caption</label>` +
    (w.fig
      ? `<input type="text" data-t="cap" value="${esc(w.caption)}" ` +
        `placeholder="Caption" autocomplete="off">`
      : '');
  return (
    `<b>${w.editing ? 'Edit chart' : 'Insert a chart'}</b>` +
    (w.note ? `<p class="mm">${esc(w.note)}</p>` : '') +
    `<div class="te-tools"><span class="ce-kind" role="group" aria-label="Kind of chart">` +
    `${kind('bar', 'Bars')}${kind('line', 'Lines')}</span>` +
    `<button data-t="ar">+ Row</button>` +
    `<button data-t="dr"${off(w.cells.length < 2)}>&minus; Row</button>` +
    `<button data-t="as"${off(n >= CHART_MAX_SERIES)}>+ Series</button>` +
    `<button data-t="ds"${off(n < 2)}>&minus; Series</button></div>` +
    `<div class="te-wrap"><table class="te"><thead><tr><th class="ce-h">Label</th>` +
    `${w.names.map(head).join('')}</tr></thead><tbody>` +
    w.cells.map((r, y) => `<tr>${r.map((v, x) => cell(v, y, x)).join('')}</tr>`).join('') +
    `</tbody></table></div>` +
    `<div class="ce-row"><label>After the numbers <input type="text" data-t="unit" ` +
    `value="${esc(w.unit)}" placeholder="e.g. %, kg or  min" autocomplete="off"></label></div>` +
    (w.editing ? '' : figure) +
    (w.bad ? `<p class="ce-err" role="alert">${esc(w.bad)}</p>` : '') +
    `<p class="mm">Leave a number empty for no value. You can paste cells straight from ` +
    `Excel or Google Sheets (labels in the first column).</p><div class="row">` +
    `<button data-r="x">Cancel</button><button class="primary" data-r="ok">` +
    `${w.editing ? 'Update chart' : 'Insert chart'}</button></div>`
  );
}

// → { code }, or { bad: what is wrong }
function chartFromWindow(w) {
  // rows with nothing in them are left out
  const rows = w.cells.filter((r) => r.some((v) => String(v).trim())),
    nums = rows.flatMap((r) => r.slice(1).map(chartNum));
  if (!rows.length) return { bad: 'Type at least one label and number.' };
  if (nums.some((v) => Number.isNaN(v)))
    return { bad: 'Some cells are not numbers (marked in red).' };
  if (nums.every((v) => v == null)) return { bad: 'Type at least one number.' };
  const code = genChart({
    kind: w.kind,
    labels: rows.map((r) => String(r[0]).trim()),
    series: w.names.map((name, i) => ({
      name: String(name).trim() || (w.names.length > 1 ? 'Series ' + (i + 1) : ''),
      vals: rows.map((r) => chartNum(r[i + 1])),
    })),
    unit: w.unit,
    extra: w.extra,
  });
  if (!w.fig || w.editing) return { code };
  const inside = code.split('\n').join('\n  ');
  return { code: `figure(\n  ${inside},\n  caption: ${tdCell(w.caption || 'Caption')},\n)` };
}

// Puts pasted cells in the grid from row y0 and column x0 on, making it bigger where needed.
function pasteInChart(w, rows, y0, x0) {
  // A first row of headings from a spreadsheet (a label cell, then words where the numbers go)
  // names the series.
  const [head, next] = rows.map((r) => r.slice(1));
  if (
    x0 === 0 &&
    next &&
    head.length &&
    head.every((v) => v.trim() && Number.isNaN(chartNum(v))) &&
    next.some((v) => chartNum(v) != null)
  ) {
    head.slice(0, CHART_MAX_SERIES).forEach((v, k) => {
      while (w.names.length <= k) addChartSeries(w);
      w.names[k] = v.trim();
    });
    rows = rows.slice(1);
  }
  const width = Math.min(CHART_MAX_SERIES + 1, x0 + Math.max(...rows.map((r) => r.length)));
  while (w.names.length + 1 < width) addChartSeries(w);
  rows.forEach((r, dy) => {
    const y = y0 + dy;
    while (w.cells.length <= y && w.cells.length < GRID_MAX_ROWS) addChartRow(w);
    if (!w.cells[y]) return;
    r.forEach((v, dx) => {
      if (x0 + dx <= w.names.length) w.cells[y][x0 + dx] = v.trim();
    });
  });
}

// The window. → the chart's code, or null
function askChart(w) {
  return modal((c, done) => {
    c.classList.add('wide', 'te-card', 'ce-card');
    const q = (sel) => c.querySelector(sel);
    // what was typed, before the window is drawn again
    const read = () => {
      c.querySelectorAll('input[data-y]').forEach((i) => {
        w.cells[+i.dataset.y][+i.dataset.x] = i.value;
      });
      c.querySelectorAll('input[data-s]').forEach((i) => {
        w.names[+i.dataset.s] = i.value;
      });
      w.unit = q('[data-t=unit]').value;
      const cap = q('[data-t=cap]');
      if (cap) w.caption = cap.value;
    };
    const draw = () => {
      c.innerHTML = chartEditorHtml(w);
      bind();
    };
    // reads what was typed, does `fn`, and draws the window again
    const change = (fn) => {
      read();
      fn();
      draw();
    };
    const bind = () => {
      q('[data-r=x]').onclick = () => done(null);
      q('[data-r=ok]').onclick = () => {
        read();
        const { code, bad } = chartFromWindow(w);
        if (code) return done(code);
        w.bad = bad;
        draw();
      };
      c.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => change(() => (w.kind = b.dataset.k));
      });
      c.querySelectorAll('button[data-t]').forEach((b) => {
        b.onclick = () => change(() => CHART_TOOLS[b.dataset.t](w));
      });
      const fig = q('[data-t=fg]');
      if (fig)
        fig.onchange = () => {
          change(() => (w.fig = fig.checked));
          if (w.fig) q('[data-t=cap]').focus();
        };
      // a cell that is not a number turns red when you leave it
      c.querySelectorAll('input[data-y]').forEach((i) => {
        if (+i.dataset.x)
          i.onchange = () =>
            i.parentNode.classList.toggle('ce-bad', Number.isNaN(chartNum(i.value)));
      });
      gridKeys(
        c,
        (y, x) => y === w.cells.length - 1 && x === w.names.length,
        () => change(() => addChartRow(w)),
      );
      gridPaste(c, (rows, y, x) => change(() => pasteInChart(w, rows, y, x)));
    };
    draw();
    q('input[data-y]')?.focus();
  });
}

async function openChartEditor() {
  if (!view || !proj || !proj.canEdit || !/\.typ$/i.test(active || ''))
    return toast('Open a .typ file to insert a chart');
  if (active === CHART_FILE) return toast('Open the file where the chart should go');
  // with the cursor in a chart, that one is changed
  const src = view.state.doc.toString(),
    found = findChart(src, view.state.selection.main.head),
    old = found && parseChart(found.inner);
  const st = old || {
    kind: 'bar',
    labels: ['', '', ''],
    series: [{ name: '', vals: [] }],
    unit: '',
    extra: [],
  };
  const code = await askChart({
    kind: st.kind,
    unit: st.unit,
    extra: st.extra,
    names: st.series.map((s) => s.name),
    cells: st.labels.map((label, y) => [
      label,
      ...st.series.map((s) => (s.vals[y] == null ? '' : String(s.vals[y]))),
    ]),
    editing: !!old,
    note:
      found && !old
        ? 'That chart uses code the chart window cannot read, so this inserts a new one instead.'
        : '',
    fig: !old,
    caption: '',
    bad: '',
  });
  if (!code || !view) return;
  if (!ensureChartLib()) return;
  const now = view.state.doc.toString();
  // the line that loads the chart layout, at the top of the file when it is missing
  const load = /^[ \t]*#import\s+"\/?charts\.typ"\s*:/m.test(now)
    ? []
    : [{ from: 0, insert: `#import "/${CHART_FILE}": chart\n` }];
  if (old && now === src)
    view.dispatch({ changes: [...load, replaceCall(src, found, code)], scrollIntoView: true });
  else {
    insertAtLine('#' + code);
    if (load.length) view.dispatch({ changes: load });
  }
  view.focus();
}
$('chartbtn').onclick = () => openChartEditor();
