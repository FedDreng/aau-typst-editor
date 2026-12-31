// The code editor of the page: CodeMirror 6 wired to live editing with Yjs.
// Built into ../collab.js (see README.md), which sets `window.Collab` (at the bottom of this file).
// The page creates an editor with `Collab.makeEditor(...)` and uses the other functions on it.

import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
  Decoration,
  hoverTooltip,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';
import {
  EditorState,
  EditorSelection,
  StateEffect,
  StateField,
  Compartment,
} from '@codemirror/state';
import { vim, CodeMirror } from '@replit/codemirror-vim';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { search, searchKeymap, openSearchPanel } from '@codemirror/search';
import {
  StreamLanguage,
  HighlightStyle,
  syntaxHighlighting,
  bracketMatching,
} from '@codemirror/language';
import {
  closeBrackets,
  closeBracketsKeymap,
  autocompletion,
  acceptCompletion,
} from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { diffLines, diffWordsWithSpace } from 'diff';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { typstSource } from './typst-complete.js';
import { proseField, autocorrectExt } from './autocorrect.js';
import { spellExt, refreshSpell, spellInfo } from './spellcheck.js';

// ---- Typst colours: a simple line-by-line highlighter (not a full Typst parser)

// Labels (<intro>) and references to them (@intro) get a colour of their own, also at the end
// of a heading ("== Intro <intro>"), so they are easy to spot.
const LABEL = /^<[\w:.-]+>/,
  REF = /^@[\w:.-]*\w/;
const typst = StreamLanguage.define({
  startState: () => ({ head: false, block: 0 }),
  token(s, st) {
    // inside a /* block comment */ (which can span lines, and nest, as in Typst): grey until its
    // */, whatever else is in it
    if (st.block) {
      while (!s.eol()) {
        if (s.match('/*')) st.block++;
        else if (s.match('*/')) {
          if (!--st.block) break;
        } else s.next();
      }
      return 'comment';
    }
    if (s.sol()) st.head = false;
    if (s.sol() && s.match(/^=+\s/)) {
      st.head = true; // the rest of the line is the heading's text
      return 'heading';
    }
    if (s.match(LABEL)) return 'labelName';
    // (not the middle of an e-mail address: name@aau.dk)
    if ((s.pos === 0 || !/\w/.test(s.string[s.pos - 1])) && s.match(REF)) return 'labelName';
    if (st.head) {
      if (!s.match(/^[^<@]+/)) s.next();
      return 'heading';
    }
    if (s.match('//')) {
      s.skipToEnd();
      return 'comment';
    }
    if (s.match('/*')) {
      st.block = 1;
      return 'comment';
    }
    if (s.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (s.match(/^#[A-Za-z_][\w.-]*/)) return 'keyword';
    if (s.match(/^\$[^$]*\$?/)) return 'atom';
    if (s.match(/^\*[^*\n]+\*/)) return 'strong';
    if (s.match(/^_[^_\n]+_/)) return 'emphasis';
    if (s.match(/^\d+(\.\d+)?(pt|cm|mm|em|%|in)?/)) return 'number';
    s.next();
    return null;
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
});

// ---- Keys

// A command that puts `open` and `close` around the selection (or takes them away if they are
// already there). Used for Ctrl+B (*bold*), Ctrl+I (_italic_) and Ctrl+U (#underline[...]).
const wrap = (open, close) => (view) => {
  const st = view.state;
  if (st.readOnly) return false;
  view.dispatch(
    st.changeByRange((r) => {
      const before = st.sliceDoc(Math.max(0, r.from - open.length), r.from),
        after = st.sliceDoc(r.to, r.to + close.length);
      if (before === open && after === close)
        return {
          changes: [
            { from: r.from - open.length, to: r.from },
            { from: r.to, to: r.to + close.length },
          ],
          range: EditorSelection.range(r.from - open.length, r.to - open.length),
        };
      if (r.empty)
        return {
          changes: { from: r.from, insert: open + close },
          range: EditorSelection.cursor(r.from + open.length),
        };
      return {
        changes: [
          { from: r.from, insert: open },
          { from: r.to, insert: close },
        ],
        range: EditorSelection.range(r.from + open.length, r.to + open.length),
      };
    }),
    { scrollIntoView: true, userEvent: 'input' },
  );
  return true;
};
const editKeys = [
  { key: 'Mod-b', run: wrap('*', '*'), preventDefault: true },
  { key: 'Mod-i', run: wrap('_', '_'), preventDefault: true },
  { key: 'Mod-u', run: wrap('#underline[', ']'), preventDefault: true },
  { key: 'Mod-h', run: openSearchPanel, preventDefault: true },
  // Ctrl+Shift+K opens Cite (the page handles it). Without this the default keymap would also
  // delete the line.
  { key: 'Mod-Shift-k', run: () => true, preventDefault: true },
];

// ---- Looks. The colours come from the page's CSS variables, so light and dark mode just work.

const hl = HighlightStyle.define([
  { tag: t.heading, color: '#7c6cff', fontWeight: 'bold' },
  { tag: t.comment, color: '#8d95a8', fontStyle: 'italic' },
  { tag: t.string, color: '#3a9d6b' },
  { tag: t.keyword, color: '#d6538b' },
  { tag: t.atom, color: '#3b82f6' },
  { tag: t.number, color: '#b7791f' },
  { tag: t.labelName, color: '#0d9488', fontWeight: '600' },
  { tag: t.strong, fontWeight: 'bold' },
  { tag: t.emphasis, fontStyle: 'italic' },
]);
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'var(--panel)' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    fontSize: '13.5px',
    lineHeight: '1.55',
  },
  // room on the right, so a scroll bar drawn over the text (as on a Mac) does not hide its end
  '.cm-content': { paddingRight: '16px' },
  '.cm-gutters': { backgroundColor: 'var(--panel)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine,.cm-activeLineGutter': { backgroundColor: 'rgba(128,128,160,.12)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
  // The editor asks for "size style" here. "style" makes the browser lay out the whole page again
  // when the layer goes, as it does each time you open another file: slow next to a long preview.
  '.cm-layer': { contain: 'size !important' },
  // (the blinking: see cursorBlink)
  '.cm-cursorLayer': { animation: 'none !important' },
  '&.cm-focused .cm-cursorLayer': { animation: 'aau-blink 1.2s steps(1) infinite !important' },
  '&.cm-focused .cm-cursorLayer.cm-typing': { animation: 'none !important' },
  '@keyframes aau-blink': { '50%': { opacity: 0 } },
  '.cm-tooltip': {
    backgroundColor: 'var(--panel)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    boxShadow: '0 6px 24px rgba(0,0,0,.18)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    fontSize: '12.5px',
    maxHeight: '260px',
  },
  '.cm-tooltip-autocomplete ul li': { padding: '3px 10px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-t)',
  },
  '.cm-completionDetail': { color: 'var(--muted)', fontStyle: 'normal', marginLeft: '.8em' },
  '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail': {
    color: 'inherit',
    opacity: '.8',
  },
  '.cm-completionIcon': { opacity: '.6' },
  // Vim: the command line at the bottom, and the block cursor
  '.cm-vim-panel': {
    padding: '2px 10px',
    fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    fontSize: '12px',
    color: 'var(--text)',
  },
  '.cm-vim-panel input': {
    backgroundColor: 'transparent',
    color: 'var(--text)',
    border: 'none',
    outline: 'none',
    fontFamily: 'inherit',
  },
  '.cm-fat-cursor': {
    background: 'var(--accent) !important',
    color: 'var(--accent-t) !important',
  },
  '&:not(.cm-focused) .cm-fat-cursor': {
    background: 'none !important',
    outline: '1px solid var(--accent)',
    color: 'inherit !important',
  },
  // Find and replace
  '.cm-panels': {
    backgroundColor: 'var(--panel)',
    color: 'var(--text)',
    borderColor: 'var(--border)',
  },
  '.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-search': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '4px 6px',
    padding: '8px 30px 8px 10px',
    fontSize: '13px',
  },
  '.cm-search br': { display: 'none' },
  '.cm-search input.cm-textfield': {
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: '6px',
    padding: '4px 8px',
    margin: '0',
    width: '170px',
  },
  '.cm-search button.cm-button': {
    backgroundImage: 'none',
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: '6px',
    padding: '3px 9px',
    margin: '0',
  },
  '.cm-search label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    color: 'var(--muted)',
    fontSize: '12px',
  },
  '.cm-search [name=close]': { color: 'var(--muted)', right: '8px', top: '6px' },
  // Text that has a comment on it: a soft yellow with round corners and a thin line under it (an
  // inset shadow, so the line follows the corners), stronger for the comment that is open
  '.cm-cmt': {
    backgroundColor: 'rgba(245,190,50,.13)',
    boxShadow: 'inset 0 -1.5px 0 rgba(225,160,30,.4)',
    borderRadius: '4px',
    padding: '1px 0',
    cursor: 'pointer',
  },
  '.cm-cmt.on': {
    backgroundColor: 'rgba(245,190,50,.28)',
    boxShadow: 'inset 0 -1.5px 0 rgba(225,160,30,.7)',
  },
  // Suggested edits: what would go is struck through, what would come stands after it in green
  '.cm-sug-del': {
    backgroundColor: 'rgba(230,70,70,.16)',
    textDecoration: 'line-through',
    textDecorationColor: 'rgba(230,70,70,.9)',
    borderRadius: '3px',
    cursor: 'pointer',
  },
  '.cm-sug-ins': {
    backgroundColor: 'rgba(40,170,100,.18)',
    boxShadow: 'inset 0 -1.5px 0 rgba(40,170,100,.7)',
    borderRadius: '3px',
    whiteSpace: 'pre-wrap',
    margin: '0 1px 0 2px',
    cursor: 'pointer',
  },
  '.cm-sug-del.on': { backgroundColor: 'rgba(230,70,70,.32)' },
  '.cm-sug-ins.on': { backgroundColor: 'rgba(40,170,100,.36)' },
  '.cm-searchMatch': {
    backgroundColor: 'rgba(255,200,0,.28)',
    outline: '1px solid rgba(255,200,0,.5)',
  },
  '.cm-searchMatch-selected': { backgroundColor: 'rgba(108,99,255,.38)' },
});

// ---- Comment marks: yellow highlights on text that has a comment.
// The page sends the whole list with setCommentMarks(view, [{ id, from, to, on }]); `on` is the
// comment that is open. Clicking a mark calls opts.onMarkClick(id).

const setMarks = StateEffect.define();
const markField = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(setMarks))
        marks = Decoration.set(
          e.value
            .filter((m) => m.to > m.from)
            .map((m) =>
              Decoration.mark({
                class: 'cm-cmt' + (m.on ? ' on' : ''),
                attributes: { 'data-cid': m.id },
              }).range(m.from, m.to),
            ),
          true,
        );
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---- Suggested edits: shown in the text, which stays as it is until somebody accepts.
// The page sends the whole list with setSuggestions(view, [{ id, from, was, to, on }]): at `from`
// stands the text `was`, and it should become `to`. Clicking one calls opts.onMarkClick(id).

class NewText extends WidgetType {
  constructor(id, text, on) {
    super();
    Object.assign(this, { id, text, on });
  }
  eq(o) {
    return o.id === this.id && o.text === this.text && o.on === this.on;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-sug-ins' + (this.on ? ' on' : '');
    el.dataset.cid = this.id;
    el.textContent = this.text;
    el.title = 'Suggested text';
    return el;
  }
  ignoreEvent() {
    return false; // (a click goes to onMarkClick)
  }
}
const setSugs = StateEffect.define();
function suggestionDecorations(doc, list) {
  const out = [];
  for (const s of list) {
    // somebody changed the text since: nothing sensible to show
    if (doc.sliceString(s.from, s.from + s.was.length) !== s.was) continue;
    let p = s.from;
    for (const d of s.parts) {
      if (d.added) {
        const widget = new NewText(s.id, d.value, s.on);
        out.push(Decoration.widget({ widget, side: 1 }).range(p));
      } else {
        const end = p + d.value.length;
        if (d.removed)
          out.push(
            Decoration.mark({
              class: 'cm-sug-del' + (s.on ? ' on' : ''),
              attributes: { 'data-cid': s.id },
            }).range(p, end),
          );
        p = end;
      }
    }
  }
  return Decoration.set(out, true);
}
const sugField = StateField.define({
  create: () => ({ list: [], decos: Decoration.none }),
  update(v, tr) {
    let list = v.list;
    if (tr.docChanged && list.length)
      list = list.map((s) => {
        // text typed right before the first letter pushes the suggestion along; when that does
        // not fit (the text came back with undo), it is the other side
        const here = [1, -1].map((side) => tr.changes.mapPos(s.from, side)),
          fits = (p) => tr.newDoc.sliceString(p, p + s.was.length) === s.was;
        return { ...s, from: here.find(fits) ?? here[1] };
      });
    for (const e of tr.effects)
      if (e.is(setSugs))
        list = e.value.map((s) => ({ ...s, parts: diffWordsWithSpace(s.was, s.to) }));
    return list === v.list ? v : { list, decos: suggestionDecorations(tr.newDoc, list) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decos),
});
function setSuggestions(view, list) {
  try {
    view.dispatch({ effects: setSugs.of(list || []) });
  } catch {}
}

// ---- Compiler errors: wavy underlines, a coloured line, and the message when you hover.
// The page sends them with setDiagnostics(view, [{ from, to, severity, message, hints }]),
// where severity is 'error', 'warning' or 'hint'. Styled by .cm-dg* in the page's CSS.

const setDiags = StateEffect.define();
function diagnosticDecorations(state, diags) {
  const doc = state.doc,
    len = doc.length,
    decos = [],
    worstOnLine = new Map(); // line start → the most serious severity on that line
  for (const d of diags || []) {
    let from = Math.max(0, Math.min(len, d.from)),
      to = Math.max(from, Math.min(len, d.to));
    // An empty range would show nothing: widen it by one character
    if (to === from) {
      if (to < len && doc.sliceString(to, to + 1) !== '\n') to++;
      else if (from > 0) from--;
    }
    const severity = d.severity === 'warning' || d.severity === 'hint' ? d.severity : 'error';
    if (to > from)
      decos.push(
        Decoration.mark({
          class: 'cm-dg cm-dg-' + severity,
          diag: { severity, message: d.message || '', hints: d.hints || [] },
        }).range(from, to),
      );
    const lineStart = doc.lineAt(Math.min(from, len)).from,
      rank = { error: 0, warning: 1, hint: 2 };
    if (!worstOnLine.has(lineStart) || rank[severity] < rank[worstOnLine.get(lineStart)])
      worstOnLine.set(lineStart, severity);
  }
  for (const [lineStart, severity] of worstOnLine)
    decos.push(Decoration.line({ class: 'cm-dgline cm-dgline-' + severity }).range(lineStart));
  return Decoration.set(decos, true);
}
const diagField = StateField.define({
  create: () => Decoration.none,
  update(decos, tr) {
    decos = decos.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(setDiags)) decos = diagnosticDecorations(tr.state, e.value);
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});
const diagTooltip = hoverTooltip(
  (view, pos) => {
    const hits = [];
    view.state.field(diagField).between(pos, pos, (from, to, deco) => {
      if (deco.spec.diag && pos >= from && pos <= to) hits.push({ from, to, d: deco.spec.diag });
    });
    if (!hits.length) return null;
    return {
      pos: Math.min(...hits.map((h) => h.from)),
      end: Math.max(...hits.map((h) => h.to)),
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = 'cm-dgtip';
        for (const h of hits) {
          const row = document.createElement('div');
          row.className = 'cm-dgrow';
          const sev = document.createElement('b');
          sev.className = 'cm-dgsev ' + h.d.severity;
          sev.textContent = h.d.severity;
          row.appendChild(sev);
          row.appendChild(document.createTextNode(' ' + h.d.message));
          for (const hint of h.d.hints) {
            const el = document.createElement('div');
            el.className = 'cm-dghint';
            el.textContent = 'hint: ' + hint;
            row.appendChild(el);
          }
          dom.appendChild(row);
        }
        return { dom };
      },
    };
  },
  { hoverTime: 150 },
);
function setDiagnostics(view, diags) {
  try {
    view.dispatch({ effects: setDiags.of(diags || []) });
  } catch {}
}

// ---- Bookmarks: a mark on whole lines (.cm-bm in the page's CSS). They move with the text as
// people type, so bookmarkLines(view) reads back where they are now.

const setBookmarksEffect = StateEffect.define();
const bookmarkField = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(setBookmarksEffect)) {
        const doc = tr.state.doc;
        marks = Decoration.set(
          e.value
            .filter((b) => b.line >= 1 && b.line <= doc.lines)
            .map((b) =>
              Decoration.line({ class: 'cm-bm', attributes: { 'data-bm': b.id } }).range(
                doc.line(b.line).from,
              ),
            ),
          true,
        );
      }
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});
// bookmarks: [{ id, line }], line numbers start at 1
function setBookmarks(view, bookmarks) {
  try {
    view.dispatch({ effects: setBookmarksEffect.of(bookmarks || []) });
  } catch {}
}
// → [{ id, line, text }], text being the start of that line
function bookmarkLines(view) {
  const out = [];
  try {
    const doc = view.state.doc;
    view.state.field(bookmarkField).between(0, doc.length, (from, to, deco) => {
      const id = deco.spec.attributes && deco.spec.attributes['data-bm'];
      if (id) {
        const line = doc.lineAt(from);
        out.push({ id, line: line.number, text: line.text.trim().slice(0, 120) });
      }
    });
  } catch {}
  return out;
}

function setCommentMarks(view, marks) {
  try {
    view.dispatch({ effects: setMarks.of(marks || []) });
  } catch {}
}

// ---- Vim keys, switched on and off with setVim(view, on) without making a new editor

const vimMode = new Compartment();
// Undo goes through Yjs (see makeEditor), so that it only undoes your own typing.
// Vim's u and Ctrl+R have to use the same undo, not CodeMirror's.
const undoManagers = new WeakMap(); // EditorView → Y.UndoManager
CodeMirror.commands.undo = (cm) => {
  const um = undoManagers.get(cm.cm6);
  if (um) um.undo();
};
CodeMirror.commands.redo = (cm) => {
  const um = undoManagers.get(cm.cm6);
  if (um) um.redo();
};
function setVim(view, on) {
  try {
    view.dispatch({ effects: vimMode.reconfigure(on ? vim() : []) });
  } catch {}
}

// ---- The blinking cursor

// CodeMirror restarts the cursor's animation on every key, so that it shows while you type. Chrome
// keeps something of each animation it started, for as long as the editor is open: after 1800
// keys a key took twice as long, and it went on growing. So the theme (above) takes no notice of
// those restarts. Here the cursor stops blinking while you type or move it, and the animation
// starts again only once you pause.
const cursorBlink = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view;
      this.t = 0;
    }
    update(u) {
      if (!u.transactions.some((tr) => tr.selection)) return;
      if (!this.t) this.typing(true);
      clearTimeout(this.t);
      this.t = setTimeout(() => {
        this.t = 0;
        this.typing(false);
      }, 500);
    }
    // (there are two layers with Vim keys on)
    typing(on) {
      for (const l of this.view.scrollDOM.querySelectorAll('.cm-cursorLayer'))
        l.classList.toggle('cm-typing', on);
    }
    destroy() {
      clearTimeout(this.t);
    }
  },
);

// ---- The editor

// parent:    the element to put the editor in
// ytext:     the Y.Text of the file (live editing keeps it in step with everyone else)
// awareness: the WebsocketProvider's awareness (other people's cursors)
// readOnly:  true for people who may only read
// names():   → { files, assets, labels, cites }, for autocomplete (see typst-complete.js)
// opts:      all optional (the page passes them in ../page/js/app/projects.js):
//   vim                    true: start with Vim keys on
//   onUpdate(update)       the text or the selection changed
//   onMarkClick(id)        a comment mark was clicked
//   onComment()            Ctrl+Alt+M or Ctrl+Shift+L: comment on the selection
//   onSuggest()            Ctrl+Shift+X: suggest a change to the selection
//   onBookmark()           Ctrl+Alt+B: bookmark this line
//   diags()                → the compiler errors to show at the start
//   autocorrect(), lang()  is auto-correct on, and in which language (autocorrect.js)
//   spellEnabled(), spellLang(), personal(), addWord(word), onSpell(...), onSpellError(...)
//                          spell checking (spellcheck.js)
function makeEditor(parent, ytext, awareness, readOnly, names, opts) {
  opts = opts || {};
  const undoManager = new Y.UndoManager(ytext);
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: ytext.toString(),
      extensions: [
        vimMode.of(opts.vim ? vim() : []),
        lineNumbers(),
        highlightActiveLine(),
        drawSelection(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({
          override: [typstSource(names || (() => ({ files: [], assets: [], labels: [] })))],
          icons: true,
          maxRenderedOptions: 40,
        }),
        diagField,
        diagTooltip,
        proseField,
        autocorrectExt(opts),
        spellExt({
          enabled: opts.spellEnabled || (() => false),
          lang: opts.spellLang,
          personal: opts.personal,
          addWord: opts.addWord,
          onStatus: opts.onSpell,
          onError: opts.onSpellError,
        }),
        markField,
        sugField,
        bookmarkField,
        EditorView.updateListener.of((u) => {
          if (opts.onUpdate && (u.docChanged || u.selectionSet)) opts.onUpdate(u);
        }),
        EditorView.domEventHandlers({
          click(e) {
            const el = e.target && e.target.closest && e.target.closest('[data-cid]');
            if (el && opts.onMarkClick) opts.onMarkClick(el.dataset.cid);
          },
        }),
        keymap.of([
          {
            key: 'Mod-Alt-b',
            run: () => {
              if (opts.onBookmark) opts.onBookmark();
              return true;
            },
            preventDefault: true,
          },
          {
            key: 'Mod-Alt-m',
            run: () => {
              if (opts.onComment) opts.onComment();
              return true;
            },
            preventDefault: true,
          },
          {
            key: 'Mod-Shift-x',
            run: () => {
              if (opts.onSuggest) opts.onSuggest();
              return true;
            },
            preventDefault: true,
          },
          {
            key: 'Mod-Shift-l',
            run: () => {
              if (opts.onComment) opts.onComment();
              return true;
            },
            preventDefault: true,
          },
        ]),
        search({ top: true }),
        keymap.of([
          { key: 'Tab', run: acceptCompletion },
          // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y use the Yjs undo (see yCollab below). Without
          // these keys Ctrl+Z only worked while the browser's own undo had something, and the
          // browser never sees a paste or a deleted selection (CodeMirror makes those changes
          // itself).
          ...yUndoManagerKeymap,
          ...editKeys,
          ...searchKeymap,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        typst,
        syntaxHighlighting(hl),
        theme,
        EditorView.lineWrapping,
        yCollab(ytext, awareness, { undoManager }),
        cursorBlink,
        // the undo history goes with the editor (it went on listening to the whole project, one
        // more for each file opened, until the project was closed)
        ViewPlugin.define(() => ({ destroy: () => undoManager.destroy() })),
        EditorState.readOnly.of(!!readOnly),
        EditorView.editable.of(!readOnly),
      ],
    }),
  });
  undoManagers.set(view, undoManager);
  if (opts.diags)
    try {
      setDiagnostics(view, opts.diags());
    } catch {}
  return view;
}

window.Collab = {
  Y,
  WebsocketProvider,
  makeEditor,
  diffLines,
  diffWords: diffWordsWithSpace,
  setCommentMarks,
  setSuggestions,
  setVim,
  setBookmarks,
  bookmarkLines,
  refreshSpell,
  spellInfo,
  setDiagnostics,
};
