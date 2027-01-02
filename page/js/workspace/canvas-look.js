/*
 * Small things the canvas asks about a card or a line: what kind it is, which
 * colour it has, and which buttons float over it when it is selected.
 * (canvas.js does the drawing, and says what the buttons do: ctxClick.)
 */

const cvClamp = (v, min, max) => Math.max(min, Math.min(max, v));
// an address as a full link; null: not one that may be opened
const cvUrl = (u) => {
  u = String(u || '').trim();
  if (!u) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
  try {
    const x = new URL(u);
    return /^https?:$/.test(x.protocol) ? x.href : null;
  } catch {
    return null;
  }
};

/* ---- kinds: a text can be a note, a card or plain text; a file a picture or a document ---- */
const cvIsImg = (n) => !wsIsProjRef(n) && IMG_RE.test(n || '') && !(files && files.has(n));
function cvKind({ type, style, file }) {
  if (type === 'text') return style === 'plain' || style === 'card' ? style : 'note';
  if (type === 'file') return cvIsImg(file) ? 'img' : 'doc';
  return ['link', 'item', 'board', 'todo', 'char'].includes(type) ? type : 'group';
}

/* ---- colours: '1' to '6' as in JSON Canvas, or '#rrggbb' from another program ---- */
const CV_HUES = { 1: 4, 2: 28, 3: 46, 4: 145, 5: 188, 6: 275 };
// the hue (0 to 360) of '#rrggbb'; -1: grey, null: not a colour
function cvHexHue(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16),
    r = (n >> 16) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255,
    max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  if (!d) return -1;
  let sixth = (r - g) / d + 4;
  if (max === r) sixth = ((g - b) / d) % 6;
  else if (max === g) sixth = (b - r) / d + 2;
  return Math.round(sixth < 0 ? sixth * 60 + 360 : sixth * 60);
}
const cvHue = (color) => {
  if (color == null || color === '') return null;
  return CV_HUES[color] != null ? CV_HUES[color] : cvHexHue(color);
};
const cvTone = (color) => {
  const h = cvHue(color);
  return h == null ? '' : wsTone(h);
};

/* ---- the toolbar over what is selected ---- */
// the colours to choose from. `a`: 'color' (cards) or 'ecolor' (a line)
const cvSwatches = (now, a) =>
  `<span class="cv-sw">` +
  Object.keys(CV_HUES)
    .map(
      (k) =>
        `<button type="button" class="ws-swb ws-tone${now === k ? ' on' : ''}" ` +
        `style="${cvTone(k)}" data-a="${a}" data-v="${k}" aria-label="Colour ${k}"></button>`,
    )
    .join('') +
  `<button type="button" class="ws-swb none${now ? '' : ' on'}" data-a="${a}" data-v="" ` +
  `aria-label="No colour" title="No colour"></button></span>`;
// one button for the colour, which opens the choices
const cvColorBtn = (now, a) =>
  `<button type="button" class="cv-b" data-a="palette" data-v="${a}" title="Colour" ` +
  `aria-label="Colour"><i class="cv-cd ws-tone${now ? '' : ' none'}" style="${cvTone(now)}">` +
  `</i></button>`;
const CV_SEP = `<i class="cv-sep"></i>`;
const cvTool = (a, title, icon, cls = '') =>
  `<button type="button" class="cv-b${cls}" data-a="${a}" title="${title}">` +
  `${wsIc(icon, 16)}</button>`;

// for a line between two cards
function cvLineTools({ color, fromEnd, toEnd }) {
  const from = fromEnd === 'arrow',
    to = toEnd !== 'none';
  const ends = (v, title, icon, on) =>
    `<button type="button" class="cv-b${on ? ' on' : ''}" data-a="earrow" data-v="${v}" ` +
    `title="${title}">${wsIc(icon, 16)}</button>`;
  return (
    cvColorBtn(color, 'ecolor') +
    CV_SEP +
    ends('none', 'Line', 'minus', !to && !from) +
    ends('to', 'Arrow', 'arrow', to && !from) +
    ends('both', 'Arrow at both ends', 'dep', to && from) +
    CV_SEP +
    cvTool('elabel', 'Label', 'text') +
    cvTool('edel', 'Delete', 'trash', ' dg')
  );
}
/* ---- text sizes, in px; 0: the normal size of that kind (14, and 19 for plain text) ---- */
// the choices for a text, for wsMenu
function cvTextSizes({ style, fs }) {
  const sizes = [
    style === 'plain' ? [14, 'Small'] : null,
    [0, 'Normal'],
    style === 'plain' ? null : [18, 'Medium'],
    [24, 'Large'],
    [32, 'Title'],
  ].filter(Boolean);
  return sizes.map(([v, t]) => ({ v, t, on: v === (+fs || 0) }));
}
// the classes for large text: its lines are closer together, and the largest is bold
const cvBigText = ({ fs }) => (fs >= 28 ? ' cv-big cv-title' : fs >= 22 ? ' cv-big' : '');
// the look of a text: a note, a card or plain text, and how big
const cvTextTools = (kind) =>
  `<span class="ws-seg sm">` +
  [
    ['sticky', 'Note', 'note'],
    ['card', 'Card', 'card'],
    ['plain', 'Text', 'plain'],
  ]
    .map(
      ([v, name, k]) =>
        `<button type="button" data-a="style" data-v="${v}" class="${kind === k ? 'on' : ''}">` +
        `${name}</button>`,
    )
    .join('') +
  `</span><button type="button" class="cv-b cv-fsb" data-a="fs" title="Text size" ` +
  `aria-haspopup="menu">Aa${wsIc('chev', 12)}</button>` +
  CV_SEP;
// what only one kind of card has
function cvKindTools(card, kind) {
  switch (kind) {
    case 'note':
    case 'card':
    case 'plain':
      return cvTool('edit', 'Edit text (Enter)', 'edit');
    case 'todo':
      return cvTool('edit', 'Add an item (Enter)', 'plus');
    case 'char':
      return (
        cvTool('edit', 'Edit the details (Enter)', 'edit') +
        cvTool('open', 'Open the script', 'open')
      );
    case 'link':
      return (
        cvTool('editlink', 'Edit link', 'edit') +
        cvTool('openlink', 'Open the link', 'open') +
        CV_SEP
      );
    case 'doc':
    case 'img':
      return cvTool('open', 'Open', 'open') + CV_SEP;
    case 'item':
      return cvTool('openitem', 'Open the task', 'open') + CV_SEP;
    case 'board':
      return (
        cvTool('open', 'Open the board', 'open') + cvTool('editlabel', 'Rename', 'edit') + CV_SEP
      );
    case 'group':
      return (
        cvTool('editlabel', 'Rename', 'edit') +
        (card.col ? cvTool('coltasks', 'Add tasks to the column', 'task') : '') +
        CV_SEP
      );
  }
  return '';
}
// for one card, or several
function cvCardTools(cards) {
  const one = cards.length === 1 ? cards[0] : null,
    kind = one ? cvKind(one) : '',
    // tasks, links and files have no colour of their own
    colour = cards.every((c) => !['item', 'link', 'file'].includes(c.type));
  return (
    (['note', 'card', 'plain'].includes(kind) ? cvTextTools(kind) : '') +
    (colour ? cvColorBtn(one ? one.color : '', 'color') + CV_SEP : '') +
    (one
      ? cvKindTools(one, kind)
      : cvTool('group', `Put these in a group (${wsKbd('Ctrl')}+G)`, 'group')) +
    `<button type="button" class="cv-b" data-a="cmore" title="More: copy, connect, order…" ` +
    `aria-label="More">${wsIc('more', 16)}</button>` +
    cvTool('del', 'Delete', 'trash', ' dg')
  );
}
