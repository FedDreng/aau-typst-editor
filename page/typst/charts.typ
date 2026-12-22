// Bar and line charts, made by the Chart button above the code (the bar chart icon).
// The editor adds this file to a project the first time a chart is inserted, and the charts in
// your files only hold their labels and numbers, so you can change the colours or sizes here
// for every chart at once. Click inside a chart in your file and press the Chart button to edit
// its numbers again.
//
//   #import "/charts.typ": chart
//   #chart(
//     kind: "bar",                          // "bar" or "line"
//     labels: ("Group A", "Group B"),       // along the bottom
//     series: (("Minutes", (12, 19.5)),),   // (name, numbers) for each series; none = no value
//     unit: " min",                         // after the numbers (optional)
//   )
//
// Also: height (5.5cm), values (true: write the numbers on the chart), colors (a list).

#let chart-colors = (rgb("#4c6ef5"), rgb("#f08c00"), rgb("#2f9e44"), rgb("#e64980"))

// a round step for the axis: 1, 2 or 5 times a power of ten
#let chart-step(x) = {
  if x <= 0 { return 1 }
  let e = calc.pow(10.0, calc.floor(calc.log(x, base: 10)))
  let f = x / e
  (if f <= 1 { 1 } else if f <= 2 { 2 } else if f <= 5 { 5 } else { 10 }) * e
}
// a number as text, without ".0" and with at most two decimals
#let chart-num(v) = {
  let r = calc.round(v, digits: 2)
  if r == calc.round(r) { str(int(r)) } else { str(r) }
}

#let chart(
  kind: "bar",
  labels: (),
  series: (),
  unit: "",
  height: 5.5cm,
  values: true,
  colors: chart-colors,
) = layout(size => {
  let n = labels.len()
  let ns = series.len()
  let vals = series.map(s => s.at(1)).flatten().filter(v => v != none)
  if n == 0 or ns == 0 or vals.len() == 0 { return [_(no data)_] }
  // the axis: from 0 (or the lowest number below 0) to a round number above the highest
  let lo = calc.min(0, ..vals)
  let hi = calc.max(0, ..vals)
  if hi == lo { hi = lo + 1 }
  let step = chart-step((hi - lo) / 4)
  let top = calc.ceil(hi / step - 0.000001) * step
  let bot = calc.floor(lo / step + 0.000001) * step
  // room under the lowest bar for its number
  if values and lo < 0 and lo - bot < step * 0.3 { bot -= step }
  let axis-w = 2.6em
  let w = size.width - axis-w
  let slot = w / n
  let y(v) = height * (top - v) / (top - bot)
  let col(i) = colors.at(calc.rem(i, colors.len()))
  let small(body) = text(size: 0.8em, body)

  let plot = box(width: w, height: height, {
    // the grid lines and the numbers on the axis
    let t = bot
    while t <= top + step / 1000 {
      place(dx: 0pt, dy: y(t), line(length: w, stroke: (paint: luma(225), thickness: 0.5pt)))
      place(dx: -axis-w, dy: y(t) - 0.5em, box(width: axis-w - 0.4em, align(right, small(chart-num(t)))))
      t += step
    }
    place(dx: 0pt, dy: y(0), line(length: w, stroke: 0.7pt))
    if kind == "line" {
      for (si, s) in series.enumerate() {
        let pts = s.at(1).enumerate().filter(((i, v)) => v != none and i < n)
          .map(((i, v)) => (slot * (i + 0.5), y(v), v))
        for k in range(1, pts.len()) {
          let (x1, y1, _) = pts.at(k - 1)
          let (x2, y2, _) = pts.at(k)
          place(line(start: (x1, y1), end: (x2, y2), stroke: 1.6pt + col(si)))
        }
        for (x, yy, v) in pts {
          place(dx: x - 3pt, dy: yy - 3pt, circle(radius: 3pt, fill: col(si), stroke: white + 0.8pt))
          if values and ns == 1 {
            place(dx: x - slot / 2, dy: yy - 1.4em, box(width: slot, align(center, small[#chart-num(v)#unit])))
          }
        }
      }
    } else {
      // bars: one group per label, one bar per series
      let gw = slot * 0.75
      let bw = gw / ns
      for i in range(n) {
        for (si, s) in series.enumerate() {
          let v = s.at(1).at(i, default: none)
          if v == none { continue }
          let x = slot * i + (slot - gw) / 2 + bw * si
          let y0 = y(calc.max(v, 0))
          let bh = calc.abs(y(v) - y(0))
          place(dx: x + bw * 0.06, dy: y0, rect(width: bw * 0.88, height: bh, fill: col(si), stroke: none))
          if values {
            let above = if v >= 0 { y0 - 1.2em } else { y0 + bh + 0.2em }
            place(dx: x - slot / 2 + bw / 2, dy: above, box(width: slot, align(center, small[#chart-num(v)#unit])))
          }
        }
      }
    }
  })

  // the labels under the chart, one per slot
  let names = grid(
    columns: (slot,) * n,
    ..labels.map(l => align(center, small(l))),
  )
  let legend = if ns > 1 {
    v(0.3em)
    align(center, stack(dir: ltr, spacing: 1em, ..series.enumerate().map(((i, s)) => stack(
      dir: ltr, spacing: 0.35em,
      box(width: 0.8em, height: 0.8em, fill: col(i), baseline: 0.1em),
      small(s.at(0)),
    ))))
  }
  block(breakable: false, {
    v(1.2em)
    pad(left: axis-w, plot)
    v(0.25em)
    pad(left: axis-w, names)
    legend
  })
})
