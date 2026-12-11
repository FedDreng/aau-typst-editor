/*
 * Screenplay starting points: SP_LIB is screenplay.typ, the layout of the pages. Its only copy is
 * templates/screenplay/files/screenplay.typ: the server puts that file's text in place of the
 * empty string below when it builds the page (an include-text, see server/page-build.js).
 * SP_MAIN is the main.typ of a new screenplay. Then the screenplay icons and the state of the
 * writing view.
 */

const SP_LIB = /* include-text ../../../templates/screenplay/files/screenplay.typ */ '';
const SP_MAIN =
  '// A screenplay. The pages are made from script.final: open that file to ' +
  'write.\n' +
  '// The layout is in screenplay.typ; edit it to change how the script looks.\n' +
  '#import "screenplay.typ": screenplay\n' +
  '#screenplay(json("script.final"))\n';
const SP_ORI = { sp: 1 };
/* icons for the screenplay interface, drawn like the rest of the app's icons (24 grid, rounded
   strokes) */
Object.assign(WSI, {
  sp:
    '<rect x="3.5" y="10.5" width="17" height="10" rx="2"/>' +
    '<path d="m3.5 10.5.9-4.3 16.1 2.6-.6 1.7M8.2 7l-1.4 3.5M12.9 7.8l-1.4 2.7M17.6 8.6l-1.4 1.9"/>',
  folder:
    '<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.3h8A1.5 1.5 0 0 1 20.5 9.3v8.2A1.5 1.5 0 0 1 19 ' +
    '19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  docadd:
    '<path d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13.5 3v5.5H19M12 ' +
    '12v5.5M9.2 14.8h5.6"/>',
  foldadd:
    '<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.3h8A1.5 1.5 0 0 1 20.5 9.3v8.2A1.5 1.5 0 0 1 19 ' +
    '19H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M12 10.8v5.4M9.3 13.5h5.4"/>',
  split:
    '<rect x="5" y="3.5" width="14" height="6" rx="1.6"/>' +
    '<rect x="5" y="14.5" width="14" height="6" rx="1.6"/>' +
    '<path d="M3 12h2.5M9 12h2M13 12h2M18.5 12H21"/>',
  moveup: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>',
  movedn: '<path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/>',
  indent: '<path d="M4 5.5h16M12 10h8M12 14.5h8M4 19h16M4 9.5 7.5 12.2 4 14.9z"/>',
  outdent: '<path d="M4 5.5h16M12 10h8M12 14.5h8M4 19h16M7.5 9.5 4 12.2l3.5 2.7z"/>',
  merge: '<path d="M12 4v7M12 11l-4.2 4.2M12 11l4.2 4.2M5 20h14"/>',
  titlep:
    '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8.5h7M10 12h4M9 16h6"/>',
  scenes:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/>' +
    '<path d="M8.5 4.5v15M15.5 4.5v15M3.5 9.5h5M15.5 9.5h5M3.5 14.5h5M15.5 14.5h5"/>',
  cast:
    '<circle cx="9" cy="8.5" r="3"/>' +
    '<path d="M3.5 19.5a5.5 5.5 0 0 1 11 0M16 5.8a3 3 0 0 1 0 5.4M17.5 14.2a5.5 5.5 0 0 1 3 5.3"/>',
  pin: '<path d="M12 21s6.5-5.7 6.5-11a6.5 6.5 0 0 0-13 0c0 5.3 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  pencil: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4"/>',
  outl: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  exportp: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  dual: '<rect x="3.5" y="4.5" width="7" height="15" rx="1.6"/><rect x="13.5" y="4.5" width="7" height="15" rx="1.6"/>',
  sceneadd: '<path d="M4 6h16M4 11h9M4 16h6M17 14v6M14 17h6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>',
  code: '<path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5"/>',
  bold: '<path d="M7 4.5h6a3.5 3.5 0 0 1 0 7H7zM7 11.5h7a3.5 3.5 0 0 1 0 7H7z"/>',
  ital: '<path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15"/>',
  undl: '<path d="M7 4.5v7a5 5 0 0 0 10 0v-7M5 20.5h14"/>',
  mark: '<path d="m15 4 5 5-8.5 8.5H7V13zM9.5 10.5l4 4M4 20.5h9"/>',
  eye:
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/>' +
    '<circle cx="12" cy="12" r="2.8"/>',
  chevr: '<path d="m9.5 6 6 6-6 6"/>',
  back: '<path d="m14.5 6-6 6 6 6"/>',
  sel: '<path d="m6 9 6 6 6-6"/>',
});

let spOn = false,
  spName = null,
  spYT = null,
  spLines = [],
  spDoc = null,
  spReg = null,
  spTop = null,
  spErr = null,
  spFix = null,
  spView = 'write',
  spRaw = false,
  spUM = null;
let spFocus = null,
  spDrag = null;
let spDom = null,
  spCur = 0,
  spBind = true,
  spInsp = false,
  spSug = null,
  spRO = null,
  spTimer = 0,
  spComp = false,
  spPanelT = 0,
  spSelT = 0,
  spHl = 'y'; // the highlighter colour Ctrl/Cmd+Shift+H uses: the last one picked
const spCan = () => !!(proj && proj.canEdit);
const spEl = (id) => document.getElementById(id);
