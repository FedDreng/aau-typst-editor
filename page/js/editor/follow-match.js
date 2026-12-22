/*
 * Finding the cursor's place in the preview, for follow-cursor.js: the words of a source file that
 * can show in the preview (pvSrcWords), the words of the preview (pvViewWords), and which of the
 * preview's words belong to the one at the cursor (pvFollowPick). Nothing here touches the page.
 */

// words as both sides see them; "well-known" and "well-" + "known" (split over two lines) compare
// the same
const PV_WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const pvKey = (w) => w.toLowerCase().replace(/[-'’]/g, '');
// The words of a source file that can show in the preview. Returns [{k, at, end, b}] (offsets
// in t); b marks the first word of a block (a heading, a list item, a paragraph after an empty
// line, a [cell] of a grid, and so on). Words of two blocks are never matched together: in the
// preview there is often something between them, like the "2.1" of a heading, or the cells are
// side by side, and the same words further down would be taken instead.
// Left out: comments, maths, @references, <labels>, and code: #set/#show/#let/#import lines and
// what is inside #function(...) except its [content] and "strings", so `columns: 2, gutter:
// 1em` of a grid is not taken for text.
function pvSrcWords(t) {
  const blank = (m) => m.replace(/[^\n]/g, ' '); // keep the offsets
  t = t
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:/])(\/\/[^\n]*)/g, (m, a, c) => a + blank(c));
  const out = [],
    n = t.length,
    word = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/uy,
    ident = /[\p{L}_][\p{L}\p{N}_.-]*/uy,
    // a line that starts a block of its own: a heading, a list item, a #function, a blank line
    blockLine = (i) => {
      const e = t.indexOf('\n', i);
      return /^[ \t]*(=|[-+][ \t]|\d+\.[ \t]|\/[ \t]|#|$)/.test(t.slice(i, e < 0 ? n : e));
    };
  // what we are in: m = markup, b = [content] (markup too), c = code, l = a #set/#show/#let line,
  // s = "string", $ = maths, r = `raw`
  const stack = [{ k: 'm' }];
  let fresh = true,
    lineBlock = blockLine(0);
  const top = () => stack[stack.length - 1],
    // after a call's ")" or "]", a "[" right behind it is more content of that call
    contentAfter = (i) => {
      if (t[i] === '[') {
        stack.push({ k: 'b' });
        fresh = true;
        return i + 1;
      }
      return i;
    };
  for (let i = 0; i < n;) {
    const k = top().k,
      ch = t[i];
    if (k === 'm' || k === 'b') {
      if (ch === '\n') {
        i++;
        const next = blockLine(i);
        if (next || lineBlock) fresh = true; // a heading or list item ends here, or one starts
        lineBlock = next;
        continue;
      }
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === ']' && k === 'b') {
        stack.pop();
        fresh = true;
        i = contentAfter(i + 1);
        continue;
      }
      if (ch === '$') {
        stack.push({ k: '$' });
        i++;
        continue;
      }
      if (ch === '`') {
        const fence = /^`{3,}/.exec(t.slice(i, i + 20));
        stack.push({ k: 'r', end: fence ? fence[0] : '`' });
        i += fence ? fence[0].length : 1;
        continue;
      }
      if (ch === '#') {
        ident.lastIndex = i + 1;
        const m = ident.exec(t);
        if (!m) {
          i++;
          continue;
        }
        fresh = true;
        i = ident.lastIndex;
        // the strings of a #set, #import or #include line are settings and paths, not text
        if (/^(set|show|let|import|include)$/.test(m[0]))
          stack.push({ k: 'l', quiet: /^(set|import|include)$/.test(m[0]) });
        else if (t[i] === '(') {
          stack.push({ k: 'c', call: true });
          i++;
        } else i = contentAfter(i);
        continue;
      }
      if (ch === '@' || ch === '<') {
        ident.lastIndex = i + 1; // a reference or a label is not text
        i = ident.exec(t) ? ident.lastIndex : i + 1;
        continue;
      }
      word.lastIndex = i;
      const m = word.exec(t);
      if (m) {
        out.push({ k: pvKey(m[0]), at: i, end: i + m[0].length, b: fresh });
        fresh = false;
        i += m[0].length;
      } else i++;
      continue;
    }
    if (k === 'c' || k === 'l') {
      if (ch === '\n' && k === 'l') {
        stack.pop(); // the end of a #set/#show/#let line
        fresh = true;
        i++;
        lineBlock = blockLine(i);
        continue;
      }
      if (ch === '(' || ch === '{') stack.push({ k: 'c', quiet: top().quiet });
      else if (ch === ')' || ch === '}') {
        if (k === 'c') {
          const was = stack.pop();
          i++;
          if (was.call && top().k !== 'c' && top().k !== 'l') i = contentAfter(i);
          continue;
        }
      } else if (ch === '[') {
        stack.push({ k: 'b' });
        fresh = true;
      } else if (ch === '"') stack.push({ k: 's', quiet: top().quiet });
      else {
        ident.lastIndex = i; // names and numbers in code are not text
        if (ident.exec(t)) {
          i = ident.lastIndex;
          continue;
        }
      }
      i++;
      continue;
    }
    if (k === 's') {
      if (ch === '\\') i += 2;
      else if (ch === '"') {
        stack.pop();
        i++;
      } else {
        word.lastIndex = i; // a string can be shown, like a title
        const m = word.exec(t);
        if (m) {
          if (!top().quiet) out.push({ k: pvKey(m[0]), at: i, end: i + m[0].length, b: fresh });
          fresh = false;
          i += m[0].length;
        } else i++;
      }
      continue;
    }
    if (k === '$') {
      if (ch === '\\') i += 2;
      else {
        if (ch === '$') stack.pop();
        i++;
      }
      continue;
    }
    // raw text is shown as it is: its words count, nothing in it is markup
    const fence = top().end;
    if (t.startsWith(fence, i)) {
      stack.pop();
      i += fence.length;
      continue;
    }
    word.lastIndex = i;
    const m = word.exec(t);
    if (m) {
      out.push({ k: pvKey(m[0]), at: i, end: i + m[0].length, b: fresh });
      fresh = false;
      i += m[0].length;
    } else i++;
  }
  return out;
}
// the words of the preview, from its text runs in order: [{k, ri}] (ri = the run it starts in)
function pvViewWords(runs) {
  const out = [];
  runs.forEach((r, ri) => {
    // Typst can draw the hyphen of a word split over two lines as a piece of its own (its text is
    // a soft hyphen, which pvFollow passes on as "‐"); the word goes on in the next piece
    if (r.trim() === '\u2010') {
      const last = out[out.length - 1];
      if (last && last.ri === ri - 1) last.cut = true;
      return;
    }
    let first = true;
    for (const m of r.matchAll(PV_WORD)) {
      const last = out[out.length - 1];
      // a word hyphenated at the end of the line before continues here
      if (first && last && last.cut) {
        last.k += pvKey(m[0]);
        last.cut = false;
      } else out.push({ k: pvKey(m[0]), ri });
      first = false;
    }
    // (only a hyphen right after a letter: "4.7 -", a heading's number and dash, is no split word,
    // and taking it for one glued the number to the heading's first word: "7calendar")
    const last = out[out.length - 1];
    if (last && last.ri === ri && /[\p{L}\p{N}]-$/u.test(r.trimEnd())) last.cut = true;
  });
  return out;
}
// where `n` words starting at src[s] occur in a word list
function pvFind(list, src, s, n) {
  const hits = [];
  for (let i = 0; i + n <= list.length; i++) {
    let j = 0;
    while (j < n && list[i + j].k === src[s + j].k) j++;
    if (j === n) hits.push(i);
  }
  return hits;
}
// whether the `n` source words at src[i] run from one block into the next
const pvCrosses = (src, i, n) => src.slice(i + 1, i + n).some((x) => x.b);
// the words within `w` of the `n` words at list[i] (not those words themselves), as a set
function pvNear(list, i, n, w) {
  const out = new Set();
  for (let j = Math.max(0, i - w); j < Math.min(list.length, i + n + w); j++)
    if (j < i || j >= i + n) out.add(list[j].k);
  return out;
}
// how many of the words in `near` are also within `w` of the `n` words at list[i]
function pvNearCount(near, list, i, n, w) {
  let c = 0;
  for (const k of pvNear(list, i, n, w)) if (near.has(k)) c++;
  return c;
}
/* The preview run to show for the word at src[g]. `src` is the words of the whole document,
   `vw` those of the preview. Returns a run index, or -1.

   First it looks for an anchor: a few words near the cursor (up to PV_REACH words away) whose
   copy in the preview clearly sits among the same words as in the text: more of the words just
   before and after it match there than at any other copy. That holds while you type, when the
   preview is a step behind: the words just typed are not in it yet, but the words around them
   are. (Matching only the words at the cursor found short, common ones like "of the" somewhere
   else, or a heading's line in the table of contents, and the preview jumped there.) The nearest
   anchor wins, longer before shorter, the cursor's own block before its neighbours (a short
   heading is found together with the text under it).
   Only when `guess` is set and there is no anchor, the older way below guesses among the copies:
   for moving the cursor, not while typing, when staying put is better than a guess. */
const PV_REACH = 12;
function pvFollowPick(src, g, vw, guess = true) {
  if (!src.length || !vw.length || g < 0) return -1;
  g = Math.min(g, src.length - 1);
  const a = pvFollowAnchor(src, g, vw);
  return a >= 0 || !guess ? a : pvFollowGuess(src, g, vw);
}
// How many of the 5 words on one side of an anchor are the same in the text (from src[i],
// going by `d` = -1 or +1) and in the preview (from vw[j]). A few words may be in one and not
// the other (just typed, or a heading's number in the preview), so the sides may be shifted by
// up to 3 words; the best fit counts.
function pvSideFit(src, i, vw, j, d) {
  let best = 0;
  for (let sh = -3; sh <= 3; sh++) {
    let c = 0;
    for (let k = 0; k < 5; k++) {
      const a = i + d * (k + Math.max(0, sh)),
        b = j + d * (k + Math.max(0, -sh));
      if (a < 0 || b < 0 || a >= src.length || b >= vw.length) break;
      if (src[a].k === vw[b].k) c++;
    }
    best = Math.max(best, c);
  }
  return best;
}
function pvFollowAnchor(src, g, vw) {
  // the cursor's own word, if the document and the preview both have it just once ("```python"
  // shows as a "Python" label); a word being typed is not in the preview, or not once on both
  if (src[g].k.length >= 4) {
    const inView = pvFind(vw, src, g, 1);
    if (inView.length === 1 && pvFind(src, src, g, 1).length === 1) return vw[inView[0]].ri;
  }
  const cands = [];
  for (let n = 4; n >= 2; n--)
    for (let s = Math.max(0, g - PV_REACH - n + 1); s <= g + PV_REACH && s + n <= src.length; s++)
      cands.push({ s, n, d: s > g ? s - g : s + n - 1 < g ? g - (s + n - 1) : 0 });
  // nearest first, then longer ones
  const near = [...cands].sort((x, y) => x.d - y.d || y.n - x.n),
    // Words of the blocks next to the cursor's (when its own block has no anchor): the cursor's
    // own word if it is part of one ("= Two", a short heading, found with the text under it),
    // else the block before it. A paragraph you have just started is not in the preview yet; it
    // will show after the text above it, not at the heading below it, maybe on the next page.
    beside = [...cands].sort(
      (x, y) => (x.d > 0) - (y.d > 0) || (x.s > g) - (y.s > g) || x.d - y.d || y.n - x.n,
    );
  for (const cross of [false, true])
    for (const { s, n } of cross ? beside : near) {
      const a = Math.min(s, g);
      if (!cross && pvCrosses(src, a, Math.max(s + n, g + 1) - a)) continue;
      if (
        src
          .slice(s, s + n)
          .map((x) => x.k)
          .join(' ').length < 6
      )
        continue; // too short to tell places apart
      const inView = pvFind(vw, src, s, n);
      if (!inView.length || inView.length > 60) continue; // nowhere, or everywhere
      // the copy among the same words as the text around the anchor, if one clearly is
      let best = -1,
        bestFit = 0,
        second = 0;
      for (const v of inView) {
        const fit = pvSideFit(src, s - 1, vw, v - 1, -1) + pvSideFit(src, s + n, vw, v + n, 1);
        if (fit > bestFit) [best, bestFit, second] = [v, fit, bestFit];
        else if (fit > second) second = fit;
      }
      // (common words fit a few neighbours anywhere by chance, so a clear fit is asked for)
      if (best < 0 || bestFit < 5 || bestFit - second < 2) continue;
      // the cursor's word: inside the anchor, or right beside it (up to 2 words away) if the
      // preview has it there (a heading above the text the anchor is in; its number may be in
      // between), else the anchor's word nearest to it (what you just typed is not in the
      // preview yet; further away, a common word like "the" would be found there by chance)
      const want = best + g - s;
      if (g >= s && g < s + n) return vw[want].ri;
      if (g >= s - 2 && g < s + n + 2)
        for (const d of [0, -1, 1, -2, 2, -3, 3]) {
          const j = want + d;
          if (j >= 0 && j < vw.length && (j < best || j >= best + n) && vw[j].k === src[g].k)
            return vw[j].ri;
        }
      return vw[best + Math.max(0, Math.min(n - 1, g - s))].ri;
    }
  return -1;
}
function pvFollowGuess(src, g, vw) {
  // a few words around the cursor's word, longest first; first only words of the cursor's own
  // block, and only if that finds nothing, also words of the blocks next to it (a short heading
  // like "= Two" is only found together with the text under it)
  const tries = [];
  for (const cross of [false, true])
    for (const [s, n] of [
      [g, 3],
      [g - 1, 3],
      [g - 2, 3],
      [g, 2],
      [g - 1, 2],
      [g, 1],
      [g - 1, 1],
    ])
      tries.push([s, n, cross]);
  for (const [s, n, cross] of tries) {
    if (s < 0 || s + n > src.length) continue;
    // the words tried, together with the cursor's word, all in one block
    const a = Math.min(s, g);
    if (!cross && pvCrosses(src, a, Math.max(s + n, g + 1) - a)) continue;
    const len = src
      .slice(s, s + n)
      .map((x) => x.k)
      .join(' ').length;
    if (len < (n > 1 ? 5 : 4)) continue; // too short to tell places apart
    const inSrc = pvFind(src, src, s, n).filter((i) => cross || !pvCrosses(src, i, n)),
      inView = pvFind(vw, src, s, n);
    if (!inView.length) continue;
    // the cursor is at copy number `nth` of `inSrc.length`; the preview may have extra copies (the
    // table of contents, page headers) or fewer (text that is not shown), so the right one is
    // somewhere in this range, and the one at the same place in the document is taken
    const nth = inSrc.indexOf(s),
      extra = inView.length - inSrc.length;
    const lo = Math.max(0, nth + Math.min(0, extra)),
      hi = Math.min(inView.length - 1, nth + Math.max(0, extra));
    // First choice: the copy whose neighbouring words match the text around the cursor best.
    // A heading in the body sits among the same words as in the source; its copy in the table
    // of contents sits among other headings and page numbers. Ties go to the copy at the same
    // place in the document.
    const want = s / src.length,
      near = pvNear(src, s, n, 12);
    const score = (i) => pvNearCount(near, vw, inView[i], n, 16);
    let best = lo,
      bestScore = score(lo);
    for (let i = lo + 1; i <= hi; i++) {
      const sc = score(i);
      const closer =
        Math.abs(inView[i] / vw.length - want) < Math.abs(inView[best] / vw.length - want);
      if (sc > bestScore || (sc === bestScore && closer)) [best, bestScore] = [i, sc];
    }
    // the run of the cursor's own word inside the match (it may have wrapped onto the next line)
    return vw[inView[best] + Math.max(0, Math.min(n - 1, g - s))].ri;
  }
  return -1;
}
