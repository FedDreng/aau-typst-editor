// =====================================================================================
//  screenplay.typ  -  industry-standard screenplay layout for .final files
//
//  Use it from any Typst file:
//      #import "screenplay.typ": screenplay
//      #screenplay(json("script.final"))
//
//  The .final file is plain JSON, so the real Typst compiler can read it directly.
//  This library lays out the pages itself (54 lines of 12 pt Courier Prime on US Letter,
//  6 lines per inch) so it can do what Typst cannot do on its own: break dialogue across
//  pages with (MORE) and NAME (CONT'D), keep scene headings with the text that follows,
//  and set dual dialogue side by side.
//
//  You may edit this file freely. The editor only replaces it when it comes with a newer
//  version (the number below), and then keeps your copy as screenplay-old.typ.
//  final-lib 5
// =====================================================================================

#let CW = 7.2pt // width of one character: Courier Prime 12 pt = 10 characters per inch
#let LH = 12pt // one line = 1/6 inch
#let WIDTH = 60 // characters per line of action (6 inches)

// ---------- inline formatting:  **bold**  *italic*  _underline_  {=y}highlight{=}  \* escapes ----------
// the highlighter's colours, by the letter in the file: {=y}text{=} is yellow
#let HIGHLIGHT = (y: rgb("#fff176"), g: rgb("#b9f0b0"), p: rgb("#ffc2df"), b: rgb("#b5dcff"))

#let parse-runs(s) = {
  let runs = ()
  let buf = ""
  let b = false
  let i = false
  let u = false
  let h = "" // the highlight colour, "" for none
  let cs = s.clusters()
  let n = cs.len()
  let k = 0
  while k < n {
    let c = cs.at(k)
    if c == "\\" and k + 1 < n {
      buf += cs.at(k + 1)
      k += 2
    } else if c == "*" or c == "_" {
      if buf != "" {
        runs.push((t: buf, b: b, i: i, u: u, h: h))
        buf = ""
      }
      if c == "_" {
        u = not u
        k += 1
      } else if k + 1 < n and cs.at(k + 1) == "*" {
        b = not b
        k += 2
      } else {
        i = not i
        k += 1
      }
    } else if c == "{" and k + 1 < n and cs.at(k + 1) == "=" {
      // {=y} starts a highlight, {=} ends it (the letter can be upper case: scene headings are made capitals first)
      let name = ""
      let j = k + 2
      while j < n and j - k < 12 and cs.at(j).match(regex("^[a-zA-Z]$")) != none {
        name += cs.at(j)
        j += 1
      }
      if j < n and cs.at(j) == "}" {
        if buf != "" {
          runs.push((t: buf, b: b, i: i, u: u, h: h))
          buf = ""
        }
        h = lower(name)
        k = j + 1
      } else {
        buf += c
        k += 1
      }
    } else {
      buf += c
      k += 1
    }
  }
  if buf != "" { runs.push((t: buf, b: b, i: i, u: u, h: h)) }
  runs
}

// words = arrays of styled segments; `none` marks a forced line break
#let to-words(runs) = {
  let words = ()
  let cur = ()
  for r in runs {
    for (a, part) in r.t.split("\n").enumerate() {
      if a > 0 {
        if cur.len() > 0 {
          words.push(cur)
          cur = ()
        }
        words.push(none)
      }
      for (j, p) in part.split(" ").enumerate() {
        if j > 0 and cur.len() > 0 {
          words.push(cur)
          cur = ()
        }
        if p != "" { cur.push((t: p, b: r.b, i: r.i, u: r.u, h: r.h)) }
      }
    }
  }
  if cur.len() > 0 { words.push(cur) }
  words
}

#let seglen(segs) = segs.map(s => s.t.clusters().len()).sum(default: 0)

// Break styled text into lines of at most `width` characters (Courier is monospaced, so this is exact).
#let wrap(txt, width) = {
  let lines = ()
  let cur = ()
  let curlen = 0
  for w in to-words(parse-runs(txt)) {
    if w == none {
      lines.push(cur)
      cur = ()
      curlen = 0
      continue
    }
    let wl = seglen(w)
    if curlen > 0 and curlen + 1 + wl > width {
      lines.push(cur)
      cur = ()
      curlen = 0
    }
    if curlen > 0 {
      // the space between two words is underlined or highlighted only when both words are
      let hl = if cur.last().h == w.first().h { w.first().h } else { "" }
      cur.push((t: " ", b: false, i: false, u: cur.last().u and w.first().u, h: hl))
      curlen += 1
    }
    cur += w
    curlen += wl
  }
  lines.push(cur)
  lines
}

#let plain(segs) = segs.map(s => s.t).join()

// ---------- one printed line ----------
#let mk(x, segs, k, p: 0) = (x: x, s: segs, k: k, p: p, l: none, r: none, ex: ())

#let block-lines(txt, width, x, k, p: 0, caps: false, bold: false, align: "l", last-extra: 0) = {
  let t = if caps { upper(txt) } else { txt }
  let out = ()
  for segs in wrap(t, width) {
    let segs2 = if bold { segs.map(s => (..s, b: true)) } else { segs }
    let xx = x
    if align == "r" { xx = calc.max(0, x + width - seglen(segs2)) }
    if align == "c" { xx = calc.max(0, x + calc.quo(width - seglen(segs2), 2)) }
    out.push(mk(xx, segs2, k, p: p))
  }
  out
}

#let seg(s) = {
  let c = text(weight: if s.b { "bold" } else { "regular" }, style: if s.i { "italic" } else { "normal" }, s.t)
  let c = if s.u { underline(c) } else { c }
  let h = s.at("h", default: "")
  if h == "" { c } else { highlight(fill: HIGHLIGHT.at(h, default: HIGHLIGHT.y), c) }
}

#let part(x, segs) = {
  h(x * CW)
  for s in segs { seg(s) }
}

#let row(ln) = box(width: 100% + 3in, height: LH, {
  if ln != none {
    part(ln.x, ln.s)
    for e in ln.ex { place(left + top, dx: e.x * CW, part(0, e.s)) }
    if ln.l != none { place(left + top, dx: -0.95in, box(width: 0.75in, align(right, ln.l))) }
    if ln.r != none { place(left + top, dx: 6.15in, ln.r) }
  }
})

// ---------- speeches (character cue + parentheticals + dialogue) ----------
#let GEO = (cue: 22, par: 16, parw: 24, dlg: 10, dlgw: 35)
#let GEO-DUAL = (cue: 6, par: 3, parw: 22, dlg: 0, dlgw: 28)

#let base-name(cue) = {
  let s = upper(cue).replace(regex("\s*\([^)]*\)"), "").trim()
  s
}

#let cue-extend(cue, contd) = {
  if contd and not upper(cue).contains("CONT'D") and not upper(cue).contains("CONT'D") { cue + " (CONT'D)" } else { cue }
}

#let paren-text(x) = if x.trim().starts-with("(") { x.trim() } else { "(" + x.trim() + ")" }

#let speech-lines(cue, parts, geo) = {
  let lines = ()
  if cue != none { lines += block-lines(cue, 38, geo.cue, "cue", caps: true) }
  let pid = 1
  for b in parts {
    if b.t == "paren" {
      lines += block-lines(paren-text(b.x), geo.parw, geo.par, "paren", p: pid)
    } else {
      lines += block-lines(b.x, geo.dlgw, geo.dlg, "dlg", p: pid)
    }
    pid += 1
  }
  lines
}

// where a speech may break across a page: after >= 2 lines, leaving >= 2 lines of dialogue
#let cuts-of(e) = {
  let ls = e.lines
  let n = ls.len()
  let out = ()
  if e.kind == "action" {
    for i in range(2, n - 1) { out.push(i) }
  } else if e.kind == "speech" {
    let first = if n > 0 and ls.at(0).k == "cue" { 1 } else { 0 }
    for i in range(first + 2, n - 1) {
      if ls.at(i - 1).k == "dlg" and (ls.at(i).k == "dlg" or ls.at(i).k == "paren") { out.push(i) }
    }
  }
  out
}

// the smallest piece of an element that must stay together at the start of a page
#let min-lines(e) = {
  let c = cuts-of(e)
  if c.len() > 0 { c.first() } else { e.lines.len() }
}

// ---------- the page ----------
// top: what goes above the script on this page (a heading), in `top-h` of room, or none
#let screenplay-page(S, n, lines, N, total-h, top: none, top-h: 0pt) = page(
  paper: S.paper,
  margin: (top: 1in, left: 1.5in, right: S.right, bottom: S.bottom),
  header: none,
  footer: none,
  {
    // the heading keeps the look of the document it is in (before the script's own settings)
    if top != none { block(width: 100%, height: top-h, spacing: 0pt, top) }
    set par(leading: 0pt, spacing: 0pt, justify: false, first-line-indent: 0pt)
    set text(font: S.font, size: 12pt, lang: S.lang, hyphenate: false, fill: black)
    // "Print highlights" switched off: the text is printed without its highlighter colours
    show highlight: it => if S.highlights { it } else { it.body }
    block(width: 100%, height: total-h - top-h, {
      if S.pageNumbers and n > 1 { place(top + right, dy: -0.5in, box(height: LH, [#n.])) }
      stack(dir: ttb, ..lines.map(row))
    })
  },
)

// head: a heading for the top of the title page (in the report's own style), or none
#let make-title-page(S, d, head: none) = page(
  paper: S.paper,
  margin: (top: 1in, left: 1.5in, right: S.right, bottom: 1in),
  header: none,
  footer: none,
  {
    if head != none { head }
    set par(leading: 0pt, spacing: 0pt, justify: false, first-line-indent: 0pt)
    set text(font: S.font, size: 12pt, lang: S.lang, hyphenate: false, fill: black)
    let meta = d.at("meta", default: (:))
    let get(k) = {
      let v = meta.at(k, default: "")
      if v == none { "" } else { v }
    }
    let ttl = d.at("title", default: "")
    let lines-of(txt) = {
      let parts = if txt == none { () } else { txt.split("\n") }
      parts.map(l => box(width: 100%, height: LH, l))
    }
    let gap(n) = box(height: LH * n)
    // long lines wrap at word breaks, and a word longer than the column (an e-mail address) is cut
    let fit(txt, n) = {
      let out = ()
      for l in (if txt == none { () } else { txt.split("\n") }) {
        let cur = ""
        for w0 in l.split(" ") {
          let w = w0
          while w.clusters().len() > n {
            if cur != "" { out.push(cur); cur = "" }
            let cs = w.clusters()
            let k = n
            for i in range(n - 1, 5, step: -1) {
              if cs.at(i) in ("@", "-", ".", "/", "_") { k = i + 1; break }
            }
            out.push(cs.slice(0, k).join())
            w = cs.slice(k).join()
          }
          if cur == "" { cur = w } else if cur.clusters().len() + 1 + w.clusters().len() <= n { cur = cur + " " + w } else { out.push(cur); cur = w }
        }
        out.push(cur)
      }
      out.join("\n")
    }
    place(top + left, dy: 2.6in, block(width: 100%, align(center, {
      if ttl.trim() != "" {
        stack(dir: ttb, ..lines-of(upper(ttl)).map(b => text(weight: "bold", b)))
        gap(3)
      }
      if get("credit").trim() != "" {
        stack(dir: ttb, ..lines-of(get("credit")))
        gap(1)
      }
      if get("author").trim() != "" {
        stack(dir: ttb, ..lines-of(get("author")))
        gap(1)
      }
      if get("source").trim() != "" {
        gap(2)
        stack(dir: ttb, ..lines-of(get("source")))
      }
    })))
    place(bottom + left, block(width: 38 * CW, align(left, stack(dir: ttb, ..lines-of(fit(get("contact"), 38))))))
    let right-txt = (get("draft"), get("date"), get("copyright")).filter(l => l.trim() != "").join("\n", default: "")
    place(bottom + right, block(width: 22 * CW, align(right, stack(dir: ttb, ..lines-of(
      right-txt.split("\n").map(l => fit(l, 22)).join("\n"))))))
  },
)

// =====================================================================================
//  The screenplay
// =====================================================================================
// the pages of the script (top: a heading for the first page, taking top-lines lines)
#let screenplay-pages(data, title-page, page-numbers, top, top-lines) = {
  let defaults = (
    sceneNumbers: false,
    sceneSpacing: 2,
    boldScenes: false,
    more: true,
    contd: true,
    pageNumbers: true,
    highlights: true,
    paper: "us-letter",
    font: ("Courier Prime", "DejaVu Sans Mono"),
    lang: "en",
  )
  let S = defaults + data.at("settings", default: (:))
  if page-numbers != auto { S.pageNumbers = page-numbers }
  let page-w = if S.paper == "a4" { 8.27in } else { 8.5in }
  let page-h = if S.paper == "a4" { 11.69in } else { 11in }
  S.right = page-w - 7.5in
  let N = calc.floor((page-h - 2in) / LH + 0.001)
  S.bottom = page-h - 1in - N * LH - 0.02pt
  let total-h = N * LH

  // Is there a title page? Then the heading goes on it, and the script has every line of its
  // first page.
  let has-title = false
  if title-page {
    let ttl = data.at("title", default: "")
    let meta = data.at("meta", default: (:))
    let any = ttl.trim() != "" or meta.values().any(v => v != none and str(v).trim() != "")
    has-title = any and S.at("titlePage", default: true)
  }
  let title-top = none
  if has-title and top != none {
    title-top = top
    top = none
    top-lines = 0
  }

  // ---- 1. blocks -> elements made of printed lines
  let blocks = data.at("blocks", default: ()).filter(b => b.at("x", default: "").trim() != "")
  let items = ()
  let spk = none
  let sc = 0
  let i = 0
  let nb = blocks.len()
  while i < nb {
    let b = blocks.at(i)
    let t = b.at("t", default: "action")
    if t == "scene" {
      sc += 1
      let ls = block-lines(b.x, WIDTH, 0, "scene", caps: true, bold: S.boldScenes)
      if S.sceneNumbers {
        let num = b.at("n", default: "")
        if num == "" or num == none { num = str(sc) }
        ls.at(0).l = num
        ls.at(0).r = num
      }
      items.push((kind: "scene", before: S.sceneSpacing, lines: ls))
      spk = none
      i += 1
    } else if t == "transition" {
      items.push((kind: "transition", before: 1, lines: block-lines(b.x, WIDTH, 0, "trans", caps: true, align: "r")))
      i += 1
    } else if t == "center" {
      items.push((kind: "center", before: 1, lines: block-lines(b.x, WIDTH, 0, "center", align: "c")))
      i += 1
    } else if t == "character" or t == "paren" or t == "dialogue" {
      let cue = none
      let j = i
      if t == "character" {
        cue = b.x
        j = i + 1
      }
      let parts = ()
      while j < nb and (blocks.at(j).at("t", default: "") == "paren" or blocks.at(j).at("t", default: "") == "dialogue") {
        parts.push((t: blocks.at(j).t, x: blocks.at(j).x))
        j += 1
      }
      let dual = t == "character" and b.at("dual", default: false) and items.len() > 0 and items.last().kind == "speech"
      if dual {
        let left = items.pop()
        let right = speech-lines(cue, parts, GEO-DUAL)
        let ll = left.dual-lines
        let rows = ()
        for r in range(calc.max(ll.len(), right.len())) {
          let lln = if r < ll.len() { ll.at(r) } else { mk(0, (), "dual") }
          let rln = if r < right.len() { right.at(r) } else { mk(0, (), "dual") }
          let row = mk(lln.x, lln.s, "dual")
          row.ex = ((x: 31 + rln.x, s: rln.s),)
          rows.push(row)
        }
        items.push((kind: "dual", before: 1, lines: rows))
        spk = none
      } else {
        let name = if cue != none { base-name(cue) } else { none }
        let shown = cue
        if cue != none and S.contd and spk != none and name == spk { shown = cue-extend(cue, true) }
        let ls = speech-lines(shown, parts, GEO)
        items.push((kind: "speech", before: 1, lines: ls, cue: cue, parts: parts, dual-lines: speech-lines(cue, parts, GEO-DUAL)))
        if name != none { spk = name }
      }
      i = j
    } else {
      items.push((kind: "action", before: 1, lines: block-lines(b.x, WIDTH, 0, "action")))
      i += 1
    }
  }

  // ---- 2. elements -> pages (this is where (MORE) and (CONT'D) come from)
  let pages = ()
  let cur = ()
  let k = 0
  let guard = 0
  while k < items.len() and guard < 100000 {
    guard += 1
    let e = items.at(k)
    // the first page has the heading at its top
    let cap = if pages.len() == 0 { N - top-lines } else { N }
    let room = cap - cur.len()
    let before = if cur.len() == 0 { 0 } else { e.before }
    let len = e.lines.len()
    // a scene heading must be followed by the start of the next element on the same page
    let want = before + len
    if e.kind == "scene" and k + 1 < items.len() {
      let nx = items.at(k + 1)
      want += nx.before + min-lines(nx)
    }
    if want <= room {
      for _ in range(before) { cur.push(none) }
      cur += e.lines
      k += 1
    } else if before + len <= room and e.kind == "scene" and cur.len() > 0 {
      pages.push(cur)
      cur = ()
    } else {
      // try to break the element itself
      let cs = cuts-of(e)
      let extra = if e.kind == "speech" and S.more { 1 } else { 0 }
      let usable = cs.filter(c => before + c + extra <= room)
      if usable.len() > 0 {
        let c = usable.last()
        for _ in range(before) { cur.push(none) }
        cur += e.lines.slice(0, c)
        if e.kind == "speech" and S.more { cur.push(mk(GEO.cue, ((t: "(MORE)", b: false, i: false, u: false),), "more")) }
        pages.push(cur)
        cur = ()
        let rest = e.lines.slice(c)
        if e.kind == "speech" {
          let name = if e.cue != none { upper(e.cue) } else { none }
          if name != none {
            let cue2 = cue-extend(e.cue, true)
            rest = block-lines(cue2, 38, GEO.cue, "cue", caps: true) + rest
          }
        }
        items.at(k) = (..e, lines: rest, before: 0)
      } else if cur.len() > 0 {
        pages.push(cur)
        cur = ()
      } else {
        // nothing fits even on an empty page: place what fits and carry on
        cur += e.lines.slice(0, calc.min(len, cap))
        pages.push(cur)
        cur = ()
        if len > cap { items.at(k) = (..e, lines: e.lines.slice(cap), before: 0) } else { k += 1 }
      }
    }
  }
  if cur.len() > 0 { pages.push(cur) }

  // ---- 3. print
  if has-title { make-title-page(S, data, head: title-top) }
  // an empty script with a heading still shows the heading
  if pages.len() == 0 and top != none { pages.push(()) }
  for (idx, ls) in pages.enumerate() {
    if idx == 0 and top != none {
      screenplay-page(S, 1, ls, N, total-h, top: top, top-h: top-lines * LH)
    } else { screenplay-page(S, idx + 1, ls, N, total-h) }
  }
}

// heading: a chapter heading at the top of the title page, or, without a title page, of the first
// page of the script (for a script in the appendix of a report:
// #screenplay(json("/script.final"), heading: [Manuscript])).
// It is a real heading, so it is numbered and in the table of contents like the others.
#let screenplay(data, title-page: true, page-numbers: auto, heading: none) = {
  if heading == none { return screenplay-pages(data, title-page, page-numbers, none, 0) }
  // how many script lines the heading takes, measured where it is (so with the report's style)
  context {
    let h = std.heading(level: 1, heading)
    // the script is 6 inches wide on both paper sizes
    let tall = measure(block(width: 6in, h)).height
    screenplay-pages(data, title-page, page-numbers, h, calc.ceil((tall + 1.5 * LH) / LH))
  }
}
