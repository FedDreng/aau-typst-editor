/*
 * The chart editor (the bar chart icon above the code): type or paste labels and numbers in a
 * small grid, pick bars or lines, and a chart goes into the open .typ file. The drawing itself is
 * page/typst/charts.typ, which is added to the project the first time (as charts.typ), so the
 * code in the report only holds the labels and numbers. With the cursor inside a chart(...), the
 * button opens that chart again to change it. Uses matchClose, splitTop, tdCell and insertAtLine
 * from table-editor.js.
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

async function openChartEditor() {
  if (!view || !proj || !proj.canEdit || !/\.typ$/i.test(active || ''))
    return toast('Open a .typ file to insert a chart');
  if (active === CHART_FILE) return toast('Open the file where the chart should go');
  const src = view.state.doc.toString(),
    pos = view.state.selection.main.head,
    found = findChart(src, pos);
  let st = found && parseChart(found.inner),
    editing = !!st,
    note = '';
  if (found && !st)
    note = 'That chart uses code the chart window cannot read, so this inserts a new one instead.';
  if (!st)
    st = {
      kind: 'bar',
      labels: ['', '', ''],
      series: [{ name: '', vals: [null, null, null] }],
      unit: '',
      extra: [],
    };
  // the grid: one row per label, a column for the labels and one for each series
  const cells = st.labels.map((l, y) => [
    l,
    ...st.series.map((s) => (s.vals[y] == null ? '' : String(s.vals[y]))),
  ]);
  const names = st.series.map((s) => s.name);
  let fig = !editing,
    caption = '',
    bad = '';
  const code = await modal((c, done) => {
    c.classList.add('wide', 'te-card', 'ce-card');
    const ns = () => names.length;
    const read = () => {
      c.querySelectorAll('input[data-y]').forEach((i) => {
        cells[+i.dataset.y][+i.dataset.x] = i.value;
      });
      c.querySelectorAll('input[data-s]').forEach((i) => {
        names[+i.dataset.s] = i.value;
      });
      const u = c.querySelector('[data-t=unit]'),
        ci = c.querySelector('[data-t=cap]');
      if (u) st.unit = u.value;
      if (ci) caption = ci.value;
    };
    const draw = () => {
      c.innerHTML =
        '<b>' +
        (editing ? 'Edit chart' : 'Insert a chart') +
        '</b>' +
        (note ? `<p class="mm">${esc(note)}</p>` : '') +
        '<div class="te-tools"><span class="ce-kind" role="group" aria-label="Kind of chart">' +
        ['bar', 'line']
          .map(
            (k) =>
              `<button data-k="${k}" class="${st.kind === k ? 'on' : ''}" aria-pressed="` +
              `${st.kind === k}">${k === 'bar' ? 'Bars' : 'Lines'}</button>`,
          )
          .join('') +
        '</span><button data-t="ar">+ Row</button>' +
        `<button data-t="dr"${cells.length < 2 ? ' disabled' : ''}>&minus; Row</button>` +
        `<button data-t="as"${ns() >= CHART_MAX_SERIES ? ' disabled' : ''}>+ Series</button>` +
        `<button data-t="ds"${ns() < 2 ? ' disabled' : ''}>&minus; Series</button>` +
        '</div><div class="te-wrap"><table class="te"><thead><tr>' +
        '<th class="ce-h">Label</th>' +
        names
          .map(
            (n, i) =>
              `<th><input type="text" data-s="${i}" value="${esc(n)}" autocomplete="off" ` +
              `placeholder="${ns() > 1 ? 'Series ' + (i + 1) + ' name' : 'Name (optional)'}" ` +
              `aria-label="Name of series ${i + 1}"></th>`,
          )
          .join('') +
        '</tr></thead><tbody>' +
        cells
          .map(
            (r, y) =>
              '<tr>' +
              r
                .map((v, x) => {
                  const wrong = x > 0 && Number.isNaN(chartNum(v));
                  return (
                    `<td${wrong ? ' class="ce-bad"' : ''}><input type="text" data-y="${y}" ` +
                    `data-x="${x}" value="${esc(v)}" autocomplete="off" spellcheck="false"` +
                    (x ? ' inputmode="decimal" style="text-align:right"' : '') +
                    ` placeholder="${x ? 'Number' : 'Label ' + (y + 1)}"></td>`
                  );
                })
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>' +
        `<div class="ce-row"><label>After the numbers <input type="text" data-t="unit" ` +
        `value="${esc(st.unit)}" placeholder="e.g. %, kg or  min" autocomplete="off"></label>` +
        '</div>' +
        (editing
          ? ''
          : `<label class="te-chk"><input type="checkbox" data-t="fg"${fig ? ' checked' : ''}>` +
            ' Numbered figure with a caption</label>' +
            (fig
              ? `<input type="text" data-t="cap" value="${esc(caption)}" ` +
                'placeholder="Caption" autocomplete="off">'
              : '')) +
        (bad ? `<p class="ce-err" role="alert">${esc(bad)}</p>` : '') +
        '<p class="mm">Leave a number empty for no value. You can paste cells straight from ' +
        'Excel or Google Sheets (labels in the first column).</p><div class="row">' +
        '<button data-r="x">Cancel</button><button class="primary" data-r="ok">' +
        (editing ? 'Update chart' : 'Insert chart') +
        '</button></div>';
      bind();
    };
    const finish = () => {
      read();
      // rows with nothing in them are left out
      const rows = cells.filter((r) => r.some((v) => String(v).trim()));
      if (!rows.length) return fail('Type at least one label and number.');
      const wrong = rows.find((r) => r.slice(1).some((v) => Number.isNaN(chartNum(v))));
      if (wrong) return fail('Some cells are not numbers (marked in red).');
      if (!rows.some((r) => r.slice(1).some((v) => chartNum(v) != null)))
        return fail('Type at least one number.');
      const out = {
        kind: st.kind,
        labels: rows.map((r) => String(r[0]).trim()),
        series: names.map((n, i) => ({
          name: String(n).trim() || (names.length > 1 ? 'Series ' + (i + 1) : ''),
          vals: rows.map((r) => chartNum(r[i + 1])),
        })),
        unit: st.unit,
        extra: st.extra,
      };
      let code = genChart(out);
      if (fig && !editing)
        code =
          'figure(\n' +
          code
            .split('\n')
            .map((l) => '  ' + l)
            .join('\n') +
          ',\n  caption: ' +
          tdCell(caption || 'Caption') +
          ',\n)';
      done(code);
    };
    const fail = (m) => {
      bad = m;
      draw();
    };
    const bind = () => {
      c.querySelector('[data-r=x]').onclick = () => done(null);
      c.querySelector('[data-r=ok]').onclick = finish;
      c.querySelectorAll('[data-k]').forEach(
        (b) =>
          (b.onclick = () => {
            read();
            st.kind = b.dataset.k;
            draw();
          }),
      );
      const fg = c.querySelector('[data-t=fg]');
      if (fg)
        fg.onchange = () => {
          read();
          fig = fg.checked;
          draw();
          const f = c.querySelector('[data-t=cap]');
          if (f) f.focus();
        };
      c.querySelectorAll('button[data-t]').forEach((b) => {
        b.onclick = () => {
          read();
          const t = b.dataset.t;
          if (t === 'ar') cells.push(Array(ns() + 1).fill(''));
          else if (t === 'dr' && cells.length > 1) cells.pop();
          else if (t === 'as' && ns() < CHART_MAX_SERIES) {
            names.push('');
            cells.forEach((r) => r.push(''));
          } else if (t === 'ds' && ns() > 1) {
            names.pop();
            cells.forEach((r) => r.pop());
          }
          draw();
        };
      });
      c.querySelectorAll('input[data-y]').forEach((i) => {
        // a cell that is not a number turns red when you leave it
        i.onchange = () => {
          const x = +i.dataset.x;
          if (x) i.parentNode.classList.toggle('ce-bad', Number.isNaN(chartNum(i.value)));
        };
        i.onkeydown = (e) => {
          const y = +i.dataset.y,
            x = +i.dataset.x;
          if (e.key === 'Enter') {
            e.preventDefault();
            const nx = c.querySelector(`input[data-y="${y + 1}"][data-x="${x}"]`);
            if (nx) nx.focus();
            else c.querySelector('[data-r=ok]').focus();
          } else if (e.key === 'Tab' && !e.shiftKey && y === cells.length - 1 && x === ns()) {
            e.preventDefault();
            read();
            cells.push(Array(ns() + 1).fill(''));
            draw();
            const nx = c.querySelector(`input[data-y="${y + 1}"][data-x="0"]`);
            if (nx) nx.focus();
          }
        };
        i.onpaste = (e) => {
          const tx = (e.clipboardData || window.clipboardData).getData('text');
          if (!/[\t\n]/.test(tx.replace(/\r?\n$/, ''))) return;
          e.preventDefault();
          read();
          let rows = tx
            .replace(/\r/g, '')
            .replace(/\n$/, '')
            .split('\n')
            .map((r) => r.split('\t'));
          let y0 = +i.dataset.y;
          const x0 = +i.dataset.x;
          // A first row of headings from a spreadsheet (a label cell, then words where the
          // numbers go) names the series.
          if (
            x0 === 0 &&
            rows.length > 1 &&
            rows[0].slice(1).length &&
            rows[0].slice(1).every((v) => v.trim() && Number.isNaN(chartNum(v))) &&
            rows[1].slice(1).some((v) => chartNum(v) != null)
          ) {
            rows[0].slice(1, CHART_MAX_SERIES + 1).forEach((v, k) => {
              while (names.length <= k) {
                names.push('');
                cells.forEach((r) => r.push(''));
              }
              names[k] = v.trim();
            });
            rows = rows.slice(1);
          }
          const w = Math.min(
            CHART_MAX_SERIES + 1,
            Math.max(ns() + 1, x0 + Math.max(...rows.map((r) => r.length))),
          );
          while (ns() + 1 < w) {
            names.push('');
            cells.forEach((r) => r.push(''));
          }
          rows.forEach((r, dy) => {
            while (cells.length <= y0 + dy && cells.length < 200)
              cells.push(Array(ns() + 1).fill(''));
            if (cells[y0 + dy])
              r.forEach((v, dx) => {
                if (x0 + dx <= ns()) cells[y0 + dy][x0 + dx] = v.trim();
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
  if (!ensureChartLib()) return;
  const now = view.state.doc.toString();
  // the line that loads the chart layout, at the top of the file when it is missing
  const imp = /^[ \t]*#import\s+"\/?charts\.typ"\s*:/m.test(now)
    ? null
    : { from: 0, insert: '#import "/' + CHART_FILE + '": chart\n' };
  if (editing && found && now === src) {
    const ls = src.lastIndexOf('\n', found.from - 1) + 1,
      ind = /^[ \t]*/.exec(src.slice(ls))[0],
      hash = src[found.from] === '#';
    view.dispatch({
      changes: [
        ...(imp ? [imp] : []),
        {
          from: found.from,
          to: found.to,
          insert:
            (hash ? '#' : '') +
            code
              .split('\n')
              .map((l, i) => (i ? ind + l : l))
              .join('\n'),
        },
      ],
      scrollIntoView: true,
    });
  } else {
    insertAtLine('#' + code);
    if (imp) view.dispatch({ changes: imp });
  }
  view.focus();
}
$('chartbtn').onclick = () => openChartEditor();
