/*
 * Autocomplete: what the editor offers while you type Typst code (commands,
 * their options, and the files, labels and references of the project).
 */

import { snippetCompletion as sc } from '@codemirror/autocomplete';
const fn = (l, d, t) => sc(t, { label: l, detail: d, type: 'function', boost: 1 });
const kw = (l, d, t) => sc(t, { label: l, detail: d, type: 'keyword' });
const HASH = [
  kw('let', 'define a variable', 'let ${name} = ${value}'),
  kw('set', 'set rule', 'set ${text}(${size: 12pt})'),
  kw('show', 'show rule', 'show ${heading}: ${set text(fill: blue)}'),
  kw('import', 'import a module', 'import "${file.typ}": ${*}'),
  kw('include', 'include a file', 'include "${file.typ}"'),
  kw('if', 'conditional', 'if ${condition} {\n  ${}\n}'),
  kw('for', 'loop', 'for ${x} in ${range(3)} {\n  ${}\n}'),
  kw('while', 'loop', 'while ${condition} {\n  ${}\n}'),
  kw('context', 'context expression', 'context ${}'),
  fn('image', 'insert an image', 'image("${path}", width: ${80%})'),
  fn(
    'figure',
    'figure with caption',
    'figure(\n  ${image("path.png", width: 80%)},\n  caption: [${Caption}],\n)',
  ),
  fn('table', 'table', 'table(\n  columns: ${2},\n  [${A}], [${B}],\n)'),
  fn('grid', 'grid layout', 'grid(\n  columns: ${2},\n  gutter: ${1em},\n  [${A}], [${B}],\n)'),
  fn('align', 'align content', 'align(${center})[${content}]'),
  fn('text', 'style text', 'text(${size: 12pt})[${content}]'),
  fn('heading', 'heading', 'heading(level: ${1})[${Title}]'),
  fn('par', 'paragraph', 'par(justify: true)[${}]'),
  fn('page', 'page settings', 'page(${paper: "a4"})'),
  fn('pagebreak', 'start a new page', 'pagebreak()'),
  fn('colbreak', 'start a new column', 'colbreak()'),
  fn('columns', 'columns', 'columns(${2})[${}]'),
  fn('v', 'vertical space', 'v(${1em})'),
  fn('h', 'horizontal space', 'h(${1em})'),
  fn('box', 'inline box', 'box(${width: 5cm})[${}]'),
  fn('block', 'block', 'block(${fill: luma(240)}, ${inset: 8pt})[${}]'),
  fn('rect', 'rectangle', 'rect(${width: 100%}, ${fill: luma(240)})[${}]'),
  fn('circle', 'circle', 'circle(${radius: 1cm})[${}]'),
  fn('line', 'line', 'line(length: ${100%})'),
  fn('stack', 'stack', 'stack(dir: ${ttb}, spacing: ${1em}, ${[A]}, ${[B]})'),
  fn('pad', 'padding', 'pad(${x: 1em})[${}]'),
  fn('place', 'place content', 'place(${top + right})[${}]'),
  fn('rotate', 'rotate', 'rotate(${90deg})[${}]'),
  fn('scale', 'scale', 'scale(${80%})[${}]'),
  fn('link', 'hyperlink', 'link("${https://}")[${text}]'),
  fn('ref', 'reference', 'ref(<${label}>)'),
  fn('label', 'label', 'label("${name}")'),
  fn('cite', 'citation', 'cite(<${key}>)'),
  fn('bibliography', 'bibliography', 'bibliography("${refs.bib}", style: "${apa}")'),
  fn('outline', 'table of contents', 'outline()'),
  fn('footnote', 'footnote', 'footnote[${text}]'),
  fn('strong', 'bold', 'strong[${text}]'),
  fn('emph', 'italic', 'emph[${text}]'),
  fn('underline', 'underline', 'underline[${text}]'),
  fn('strike', 'strikethrough', 'strike[${text}]'),
  fn('highlight', 'highlight', 'highlight[${text}]'),
  fn('smallcaps', 'small caps', 'smallcaps[${text}]'),
  fn('upper', 'uppercase', 'upper[${text}]'),
  fn('lower', 'lowercase', 'lower[${text}]'),
  fn('sub', 'subscript', 'sub[${text}]'),
  fn('super', 'superscript', 'super[${text}]'),
  fn('quote', 'quote', 'quote(block: true, attribution: [${Author}])[${text}]'),
  fn('raw', 'code block', 'raw("${code}", lang: "${python}", block: true)'),
  fn('list', 'bullet list', 'list(${[A]}, ${[B]})'),
  fn('enum', 'numbered list', 'enum(${[A]}, ${[B]})'),
  fn('terms', 'term list', 'terms.item[${Term}][${Description}]'),
  fn('numbering', 'format a number', 'numbering("${1.}", ${n})'),
  fn('counter', 'counter', 'counter(${page}).display()'),
  fn('datetime', 'date', 'datetime.today().display("${[day]-[month]-[year]}")'),
  fn('lorem', 'placeholder text', 'lorem(${50})'),
  fn('repeat', 'repeat content', 'repeat[${.}]'),
  fn('hide', 'hide content', 'hide[${text}]'),
  fn('document', 'document metadata', 'document(title: "${Title}", author: "${Name}")'),
  fn('luma', 'grey colour', 'luma(${240})'),
  fn('rgb', 'colour', 'rgb("${#1d4ed8}")'),
  fn('calc.', 'math functions', 'calc.${pow}(${2}, ${3})'),
];
const ELEMENTS = [
  'page',
  'text',
  'heading',
  'par',
  'document',
  'figure',
  'table',
  'grid',
  'list',
  'enum',
  'terms',
  'raw',
  'link',
  'image',
  'align',
  'block',
  'box',
  'columns',
  'quote',
  'footnote',
  'outline',
  'bibliography',
  'strong',
  'emph',
  'underline',
  'math.equation',
  'figure.caption',
  'table.cell',
  'cite',
  'ref',
  'smallcaps',
  'rect',
  'line',
  'circle',
];
const ELEMENT_OPTS = ELEMENTS.map((n) =>
  sc(n + '(${})', { label: n, type: 'class', detail: 'element' }),
);
const PARAMS = {
  text: [
    'font',
    'size',
    'weight',
    'style',
    'fill',
    'lang',
    'region',
    'tracking',
    'spacing',
    'hyphenate',
    'stroke',
    'baseline',
    'top-edge',
    'bottom-edge',
    'number-type',
    'features',
  ],
  page: [
    'paper',
    'width',
    'height',
    'margin',
    'flipped',
    'numbering',
    'number-align',
    'columns',
    'fill',
    'header',
    'footer',
    'background',
    'foreground',
  ],
  heading: ['level', 'numbering', 'supplement', 'outlined', 'bookmarked', 'offset', 'depth'],
  par: ['justify', 'leading', 'spacing', 'first-line-indent', 'hanging-indent', 'linebreaks'],
  image: ['width', 'height', 'fit', 'alt', 'format'],
  figure: ['caption', 'kind', 'supplement', 'numbering', 'placement', 'gap', 'outlined', 'scope'],
  table: [
    'columns',
    'rows',
    'gutter',
    'column-gutter',
    'row-gutter',
    'inset',
    'align',
    'stroke',
    'fill',
  ],
  grid: [
    'columns',
    'rows',
    'gutter',
    'column-gutter',
    'row-gutter',
    'inset',
    'align',
    'stroke',
    'fill',
  ],
  align: [],
  box: ['width', 'height', 'fill', 'stroke', 'inset', 'outset', 'radius', 'baseline', 'clip'],
  block: [
    'width',
    'height',
    'fill',
    'stroke',
    'inset',
    'outset',
    'radius',
    'spacing',
    'above',
    'below',
    'breakable',
    'clip',
  ],
  rect: ['width', 'height', 'fill', 'stroke', 'inset', 'outset', 'radius'],
  circle: ['radius', 'width', 'height', 'fill', 'stroke', 'inset', 'outset'],
  line: ['start', 'end', 'length', 'angle', 'stroke'],
  stack: ['dir', 'spacing'],
  pad: ['x', 'y', 'top', 'bottom', 'left', 'right', 'rest'],
  place: ['alignment', 'float', 'clearance', 'dx', 'dy'],
  rotate: ['angle', 'origin', 'reflow'],
  scale: ['x', 'y', 'origin', 'reflow'],
  columns: ['gutter'],
  link: [],
  outline: ['title', 'depth', 'indent', 'target', 'fill'],
  bibliography: ['title', 'style', 'full'],
  document: ['title', 'author', 'date', 'keywords'],
  raw: ['lang', 'block', 'align', 'syntaxes', 'theme', 'tab-size'],
  quote: ['block', 'quotes', 'attribution'],
  list: ['tight', 'marker', 'indent', 'body-indent', 'spacing'],
  enum: ['tight', 'numbering', 'start', 'full', 'indent', 'body-indent', 'spacing'],
  footnote: ['numbering'],
  underline: ['stroke', 'offset', 'extent', 'evade'],
  highlight: ['fill', 'stroke', 'top-edge', 'bottom-edge', 'radius'],
  lorem: [],
  numbering: [],
  counter: [],
};
const PATH_KINDS = {
  include: (f) => /\.typ$/i.test(f),
  import: (f) => /\.typ$/i.test(f),
  image: (f) => /\.(png|jpe?g|gif|svg|webp|pdf)$/i.test(f),
  bibliography: (f) => /\.(bib|ya?ml)$/i.test(f),
  csv: (f) => /\.csv$/i.test(f),
  json: (f) => /\.json$/i.test(f),
  yaml: (f) => /\.ya?ml$/i.test(f),
  toml: (f) => /\.toml$/i.test(f),
  xml: (f) => /\.xml$/i.test(f),
  pdf: (f) => /\.pdf$/i.test(f),
};

// Values offered after `name:` inside a call, e.g. `fill: ` → colours, `paper: ` → paper sizes.
const values = (list, detail) => list.map((v) => ({ label: v, type: 'constant', detail }));
const ALIGN = ['left', 'center', 'right', 'top', 'horizon', 'bottom', 'start', 'end'];
const COLOURS = [
  'black',
  'gray',
  'silver',
  'white',
  'navy',
  'blue',
  'aqua',
  'teal',
  'eastern',
  'purple',
  'fuchsia',
  'maroon',
  'red',
  'orange',
  'yellow',
  'olive',
  'green',
  'lime',
];
const VALUES = {
  align: ALIGN,
  alignment: ALIGN,
  'number-align': ALIGN,
  fill: COLOURS.concat(['none', 'auto']),
  stroke: COLOURS.concat(['none', 'auto']),
  weight: [
    'thin',
    'extralight',
    'light',
    'regular',
    'medium',
    'semibold',
    'bold',
    'extrabold',
    'black',
  ],
  style: ['normal', 'italic', 'oblique'],
  fit: ['cover', 'contain', 'stretch'],
  dir: ['ltr', 'rtl', 'ttb', 'btt'],
  justify: ['true', 'false'],
  tight: ['true', 'false'],
  breakable: ['true', 'false'],
  hyphenate: ['auto', 'true', 'false'],
  flipped: ['true', 'false'],
  float: ['true', 'false'],
  clip: ['true', 'false'],
  outlined: ['true', 'false'],
  block: ['true', 'false'],
  paper: [
    '"a4"',
    '"a5"',
    '"a3"',
    '"us-letter"',
    '"us-legal"',
    '"presentation-16-9"',
    '"presentation-4-3"',
  ],
  numbering: ['"1."', '"1)"', '"a)"', '"A."', '"I."', '"i."', '"1.1"'],
  lang: ['"en"', '"da"', '"de"', '"sv"', '"no"', '"fr"', '"es"'],
  columns: ['auto', '1', '2', '3'],
};

// The name of the call the cursor is inside, e.g. `text` for `#text(size: |`. null if none.
function enclosingCall(text) {
  let paren = 0,
    brack = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    const c = text[i];
    if (c === ')') paren++;
    else if (c === '(') {
      if (paren > 0) paren--;
      else {
        const m = /([A-Za-z][\w.-]*)\s*$/.exec(text.slice(0, i));
        return m ? m[1].split('.').pop() : null;
      }
    } else if (c === ']') brack++;
    else if (c === '[') {
      if (brack > 0) brack--;
      else return null;
    }
  }
  return null;
}
/* What to offer, by what stands before the cursor. Each of these looks at one situation, and gives
   { from: where the word being typed starts, options, validFor: keep the list while the word still
   looks like this }, false when it is that situation but there is nothing to offer, or undefined
   when it is something else.
   `at` is { before: the line up to the cursor, pos, state, explicit: asked for with Ctrl+Space,
   names: the files, labels and sources of the project }. */

const NAME = /^[\w.]*$/,
  WORD = /^[\w-]*$/,
  LABEL = /^[\w:.-]*$/;

// `image("|` → the files that fit
function filePath({ before, pos, names }) {
  const m =
    /(image|include|import|bibliography|read|csv|json|yaml|toml|xml|cbor|pdf)\s*\(?\s*"([^"\n]*)$/.exec(
      before,
    );
  if (!m) return;
  const [, command, typed] = m,
    { files, assets } = names(),
    all = command === 'include' || command === 'import' ? files : files.concat(assets);
  // with a / in front: Typst reads a path from the folder of the file it is written in, so
  // "/figures/a.png" works from every file while "figures/a.png" breaks in a subfolder
  return {
    from: pos - typed.length,
    options: all
      .filter(PATH_KINDS[command] || (() => true))
      .map((n) => ({ label: '/' + n, type: 'file' })),
    validFor: /^[\w .\/-]*$/,
  };
}
// in any other "text": nothing
const inString = ({ before }) =>
  (before.match(/"/g) || []).length % 2 === 1 ? false : undefined;
// `@|` → sources and labels
function reference({ before, pos, names }) {
  const m = /@([\w:.-]*)$/.exec(before);
  if (!m) return;
  const { cites = [], labels = [] } = names();
  const options = [
    ...cites.map((c) => ({ label: c.key, type: 'text', detail: c.detail || 'citation', boost: 2 })),
    ...labels
      .filter((x) => !cites.some((c) => c.key === x))
      .map((x) => ({ label: x, type: 'constant', detail: 'label' })),
  ];
  return options.length > 0 && { from: pos - m[1].length, options, validFor: LABEL };
}
// `cite(<|` → sources
function citation({ before, pos, names }) {
  const m = /cite\(\s*<([\w:.-]*)$/.exec(before);
  if (!m) return;
  const options = (names().cites || []).map((c) => ({
    label: c.key,
    apply: c.key + '>',
    type: 'text',
    detail: c.detail || 'citation',
  }));
  return options.length > 0 && { from: pos - m[1].length, options, validFor: LABEL };
}
// `#set |` and `#show |` → elements
function element({ before, pos }) {
  const m = /#(?:set|show)\s+([\w.]*)$/.exec(before);
  return m && { from: pos - m[1].length, options: ELEMENT_OPTS, validFor: NAME };
}
// `#|` → commands
function command({ before, pos }) {
  const m = /#([\w.]*)$/.exec(before);
  return m && { from: pos - m[1].length, options: HASH, validFor: NAME };
}
// `fill: |` → the values that parameter takes
function parameterValue({ before, pos }) {
  const m = /([\w-]+)\s*:\s*([\w.-]*)$/.exec(before);
  if (!m || !VALUES[m[1]]) return;
  return {
    from: pos - m[2].length,
    options: values(VALUES[m[1]], m[1]),
    validFor: /^[\w.-]*$/,
  };
}
// the call the cursor is in, not counting the word being typed
const callAt = ({ state, pos }, typed) =>
  enclosingCall(state.sliceDoc(Math.max(0, pos - 3000), pos - typed.length));
// `top + |` inside align(...) or place(...) → alignments
function secondAlignment(at) {
  const m = /\+\s*([\w-]*)$/.exec(at.before);
  if (!m) return;
  const fits =
    /\b(align|alignment)\s*:[^,()]*\+\s*[\w-]*$/.test(at.before) ||
    ['align', 'place'].includes(callAt(at, m[1]));
  if (!fits) return;
  return { from: at.pos - m[1].length, options: values(ALIGN, 'alignment'), validFor: WORD };
}
// `#text(|` or `#text(size: 12pt, |` → the call's parameters, and once you start typing (or press
// Ctrl+Space) also alignments, colours and auto / none / true / false
function parameter(at) {
  const m = /[(,]\s*([\w-]*)$/.exec(at.before);
  if (!m) return;
  const call = callAt(at, m[1]);
  if (!call) return;
  const alignments = values(ALIGN, 'alignment'),
    alignFirst = call === 'align' || call === 'place',
    options = alignFirst ? [...alignments] : [];
  for (const p of PARAMS[call] || [])
    options.push({ label: p, apply: p + ': ', type: 'property', detail: call + ' parameter' });
  if (m[1] || at.explicit) {
    if (!alignFirst) options.push(...alignments);
    options.push(
      ...values(COLOURS, 'colour'),
      ...values(['auto', 'none', 'true', 'false'], 'value'),
    );
  }
  return options.length ? { from: at.pos - m[1].length, options, validFor: WORD } : undefined;
}
// Ctrl+Space anywhere else → commands
function askedFor({ before, pos, explicit }) {
  return explicit
    ? { from: pos - /[\w.]*$/.exec(before)[0].length, options: HASH, validFor: NAME }
    : undefined;
}

// the first situation that fits decides
const SITUATIONS = [
  filePath,
  inString,
  reference,
  citation,
  element,
  command,
  parameterValue,
  secondAlignment,
  parameter,
  askedFor,
];
// For the editor (collab-entry.js). `names()` gives { files, assets, labels, cites } of the project.
export function typstSource(names) {
  return ({ state, pos, explicit }) => {
    const line = state.doc.lineAt(pos),
      at = { before: line.text.slice(0, pos - line.from), pos, state, explicit, names };
    for (const look of SITUATIONS) {
      const found = look(at);
      if (found) return found;
      if (found === false) return null;
    }
    return null;
  };
}
