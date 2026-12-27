/*
 * Finds the real text in a Typst file (not code, math or comments), and corrects
 * typing mistakes in it while you write. spellcheck.js uses the same text.
 */

import { EditorView, Decoration, keymap } from '@codemirror/view';
import { StateField } from '@codemirror/state';

/* Prose regions: spelling and auto-correct only touch real text. Code (#set, #let, #func(...)),
   math, raw text, comments, labels, references and links are left alone. */
export function codeRanges(text) {
  const out = [],
    n = text.length;
  let i = 0;
  const push = (a, b) => {
    if (b > a) out.push([a, b]);
  };
  const skipBal = (j, open, close) => {
    let d = 0;
    for (; j < n; j++) {
      const c = text[j];
      if (c === '\\') {
        j++;
        continue;
      }
      if (c === '"') {
        j++;
        while (j < n && text[j] !== '"') {
          if (text[j] === '\\') j++;
          j++;
        }
        continue;
      }
      if (c === open) d++;
      else if (c === close) {
        d--;
        if (d === 0) return j + 1;
      }
    }
    return n;
  };
  while (i < n) {
    const c = text[i],
      c2 = text[i + 1];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '/' && c2 === '/' && text[i - 1] !== ':') {
      let e = text.indexOf('\n', i);
      if (e < 0) e = n;
      push(i, e);
      i = e;
      continue;
    }
    if (c === '/' && c2 === '*') {
      let e = text.indexOf('*/', i + 2);
      e = e < 0 ? n : e + 2;
      push(i, e);
      i = e;
      continue;
    }
    if (c === '`') {
      if (text.startsWith('```', i)) {
        let e = text.indexOf('```', i + 3);
        e = e < 0 ? n : e + 3;
        push(i, e);
        i = e;
        continue;
      }
      let e = text.indexOf('`', i + 1);
      e = e < 0 ? n : e + 1;
      push(i, e);
      i = e;
      continue;
    }
    if (c === '$') {
      let e = i + 1;
      while (e < n && text[e] !== '$') {
        if (text[e] === '\\') e++;
        e++;
      }
      e = Math.min(n, e + 1);
      push(i, e);
      i = e;
      continue;
    }
    if (c === '#' && c2 && /[A-Za-z_]/.test(c2)) {
      let j = i + 1;
      while (j < n && /[\w.-]/.test(text[j])) j++;
      const word = text.slice(i + 1, j);
      if (/^(set|show|let|import|include|context)$/.test(word)) {
        let e = j;
        while (e < n && text[e] !== '\n') {
          const ch = text[e];
          if (ch === '(') {
            e = skipBal(e, '(', ')');
            continue;
          }
          if (ch === '{') {
            e = skipBal(e, '{', '}');
            continue;
          }
          if (ch === '[') {
            e = skipBal(e, '[', ']');
            continue;
          }
          if (ch === '"') {
            e++;
            while (e < n && text[e] !== '"') {
              if (text[e] === '\\') e++;
              e++;
            }
            e++;
            continue;
          }
          e++;
        }
        push(i, e);
        i = e;
        continue;
      }
      let e = j;
      for (;;) {
        if (text[e] === '(') {
          e = skipBal(e, '(', ')');
          continue;
        }
        if (text[e] === '.' && /[A-Za-z_]/.test(text[e + 1] || '')) {
          let k = e + 1;
          while (k < n && /[\w-]/.test(text[k])) k++;
          e = k;
          continue;
        }
        break;
      }
      push(i, e);
      i = e;
      continue;
    }
    if (c === '#' && (c2 === '(' || c2 === '{')) {
      const e = skipBal(i + 1, c2, c2 === '(' ? ')' : '}');
      push(i, e);
      i = e;
      continue;
    }
    if (c === '<' && c2 && /\w/.test(c2)) {
      const m = /^<[\w:.-]+>/.exec(text.slice(i, i + 80));
      if (m) {
        push(i, i + m[0].length);
        i += m[0].length;
        continue;
      }
    }
    if (c === '@' && c2 && /\w/.test(c2)) {
      const m = /^@[\w:.-]+/.exec(text.slice(i, i + 80));
      if (m) {
        push(i, i + m[0].length);
        i += m[0].length;
        continue;
      }
    }
    if (c === 'h' && text.startsWith('http', i) && (i === 0 || /[\s(\["]/.test(text[i - 1]))) {
      const m = /^https?:\/\/[^\s)\]]+/.exec(text.slice(i, i + 300));
      if (m) {
        push(i, i + m[0].length);
        i += m[0].length;
        continue;
      }
    }
    i++;
  }
  return out;
}
const MAXLEN = 400000;
export const proseField = StateField.define({
  create: (s) => compute(s),
  update: (v, tr) => (tr.docChanged ? compute(tr.state) : v),
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});
function compute(state) {
  if (state.doc.length > MAXLEN) return { ranges: [], deco: Decoration.none };
  const ranges = codeRanges(state.doc.toString());
  return {
    ranges,
    deco: Decoration.set(
      ranges.map(([a, b]) => Decoration.mark({ attributes: { spellcheck: 'false' } }).range(a, b)),
      true,
    ),
  };
}
export const inCode = (state, pos) => {
  const r = state.field(proseField).ranges;
  let lo = 0,
    hi = r.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (pos < r[m][0]) hi = m - 1;
    else if (pos >= r[m][1]) lo = m + 1;
    else return true;
  }
  return false;
};

/* Auto-correct: a small, careful list of everyday typos, applied when you finish a word in normal
   text. Backspace right after undoes it. */
// Each entry is "typo fix", and entries are separated by | or a line break. The fix is everything
// after the first space, so it can be more than one word ("alot a lot"). An entry whose typo ends
// in _ is switched off (it would also change a real word), and one whose fix is the typo itself
// does nothing.
const EN = `
teh the|adn and|taht that|thsi this|tihs this|hte the|nad and|waht what|wiht with|wih with
wtih with|jsut just|konw know|knwo know|thier their|theirs' theirs|recieve receive
recieved received|reciever receiver|recieving receiving|seperate separate|seperately separately
seperated separated|definately definitely|definatly definitely|defintely definitely
occured occurred|occuring occurring|occurence occurrence|occurences occurrences|untill until
wich which|whcih which|becuase because|becasue because|beacuse because|bcause because
alot a lot|accomodate accommodate|acheive achieve|acheived achieved|adress address
adressed addressed|begining beginning|beleive believe|belive believe|calender calendar
collegue colleague|comming coming|completly completely|concious conscious|dissapear disappear
dissapoint disappoint|enviroment environment|enviromental environmental|existance existence
finaly finally|foriegn foreign|freind friend|freinds friends|goverment government|gaurd guard
happend happened|immediatly immediately|independant independent|knowlege knowledge
lenght length|neccessary necessary|necesary necessary|neccesary necessary|noticable noticeable
paralel parallel|persistant persistent|posession possession|prefered preferred
publically publicly|realy really|refered referred|relevent relevant|sucess success
succesful successful|successfull successful|sucessful successful|suprise surprise
suprised surprised|tommorow tomorrow|tomorow tomorrow|truely truly|wierd weird|writting writing
wether whether|whereever wherever|accross across|agressive aggressive|apparant apparent
arguement argument|assesment assessment|asume assume|basicly basically|buisness business
catagory category|cheif chief|commited committed|commitee committee|comparision comparison
consistant consistent|definitly definitely|desicion decision|diffrent different
diference difference|dependant dependent|developement development|embarass embarrass
excercise exercise|experiance experience|explaination explanation|familar familiar|fourty forty
garantee guarantee|grammer grammar|harrass harass|hieght height|humourous humorous
imediately immediately|inbetween between|incorportate incorporate|intresting interesting
interrest interest|libary library|maintainance maintenance|managment management
millenium millennium|mispell misspell|neice niece|occassion occasion|occassionally occasionally
oppurtunity opportunity|orignal original|overal overall|pasttime pastime|percieve perceive
performace performance|plesant pleasant|potatos potatoes|priviledge privilege|probaly probably
proffesor professor|pronounciation pronunciation|recomend recommend|reccomend recommend
refrence reference|religous religious|remeber remember|resistence resistance
responsability responsibility|rythm rhythm|scedule schedule|sieze seize|similiar similar
speach speech|strenght strength|supercede supersede|tendancy tendency|therefor therefore
threshhold threshold|tounge tongue|unforseen unforeseen|unfortunatly unfortunately
usefull useful|vaccuum vacuum|vegtable vegetable|vehical vehicle|visable visible
wellcome welcome|wich which|withold withhold|dont don't|cant can't|wont won't|doesnt doesn't
isnt isn't|arent aren't|wasnt wasn't|werent weren't|didnt didn't|couldnt couldn't
shouldnt shouldn't|wouldnt wouldn't|hasnt hasn't|havent haven't|hadnt hadn't|thats that's
theres there's|youre you're|theyre they're|ive I've|ill_ I'll|i I|i'm I'm|i'll I'll|i've I've
i'd I'd
`;
const DA = `
paa på|saa så|naar når|gaar går|faar får|baade både|ogsaa også|saadan sådan|saadanne sådanne
vaere være|vaerdi værdi|vaerdier værdier|forskellig forskellig|mulighed mulighed
hvorfor hvorfor|eksemple eksempel|oevrige øvrige|stoerre større|stoerrelse størrelse
foerst først|maaske måske|maade måde|maaneder måneder|aarsag årsag|aar år
gennemsnitlig gennemsnitlig
`;
const mk = (s) => {
  const m = new Map();
  for (const p of s.split(/[|\n]/)) {
    const [a, ...rest] = p.trim().split(' ');
    const b = rest.join(' ');
    if (a && b && a !== b && !a.endsWith('_')) m.set(a, b);
  }
  return m;
};
const DICT = { en: mk(EN), da: mk(DA) };
function fixFor(word, lang) {
  const l = String(lang || 'en').toLowerCase(),
    d = l.startsWith('da') ? DICT.da : l.startsWith('en') || !l ? DICT.en : null;
  if (!d) return null;
  const low = word.toLowerCase();
  let r = d.get(low);
  if (!r) return null;
  if (word === 'i' || low === "i'm" || low === "i'll" || low === "i've" || low === "i'd")
    return word === word.toLowerCase() ? r : null;
  if (word === word.toUpperCase() && word.length > 1) return r.toUpperCase();
  if (word[0] !== word[0].toLowerCase()) return r[0].toUpperCase() + r.slice(1);
  return r;
}
let LAST = null;
export function autocorrectExt(opts) {
  return [
    EditorView.inputHandler.of((view, from, to, text) => {
      if (
        !opts.autocorrect ||
        !opts.autocorrect() ||
        from !== to ||
        text.length !== 1 ||
        !/[ .,;:!?]/.test(text) ||
        view.state.readOnly
      )
        return false;
      const line = view.state.doc.lineAt(from),
        before = line.text.slice(0, from - line.from),
        m = /([A-Za-z']+)$/.exec(before);
      if (!m) return false;
      let word = m[1];
      while (word.startsWith("'")) word = word.slice(1);
      if (!word) return false;
      const ws = from - word.length,
        prev = before[before.length - word.length - 1];
      if (prev && /[\w@#<\/\\_.\-:'$]/.test(prev)) return false;
      if (inCode(view.state, ws) || inCode(view.state, Math.max(0, from - 1))) return false;
      if (word === 'i' && (text !== ' ' || (prev && !/\s/.test(prev)))) return false;
      const fix = fixFor(word, opts.lang && opts.lang());
      if (!fix || fix === word) return false;
      view.dispatch({
        changes: { from: ws, to: from, insert: fix + text },
        selection: { anchor: ws + fix.length + text.length },
        userEvent: 'input.type',
      });
      LAST = { end: ws + fix.length + text.length, start: ws, orig: word, fix, ch: text };
      return true;
    }),
    keymap.of([
      {
        key: 'Backspace',
        run: (view) => {
          const L = LAST;
          LAST = null;
          if (!L) return false;
          const sel = view.state.selection.main;
          if (
            !sel.empty ||
            sel.head !== L.end ||
            view.state.sliceDoc(L.start, L.end) !== L.fix + L.ch
          )
            return false;
          view.dispatch({
            changes: { from: L.start, to: L.end, insert: L.orig + L.ch },
            selection: { anchor: L.start + L.orig.length + L.ch.length },
            userEvent: 'input',
          });
          return true;
        },
      },
    ]),
    EditorView.updateListener.of((u) => {
      if (u.docChanged && LAST && !u.transactions.some((t) => t.isUserEvent('input.type')))
        LAST = null;
    }),
  ];
}
