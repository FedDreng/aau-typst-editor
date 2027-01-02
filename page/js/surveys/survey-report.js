/*
 * The "In your report" tab of a survey: the projects that use its data, and the
 * Typst to copy for each question. surveys.js does what the buttons say.
 */

// a results section with a heading and the first way to show it for every question
function svResultsText(sv, qs) {
  const keys = SVL.assignKeys(qs),
    name = SVL.modName(sv),
    // (what Typst would take for markup)
    plain = (s) => String(s == null ? '' : s).replace(/[\\#$*_`<@~[\]]/g, (c) => '\\' + c),
    out = [];
  for (const q of qs) {
    if (q.type === 'section') {
      out.push('== ' + (plain(q.title) || 'Section'), '');
      continue;
    }
    const [first] = SVL.snippets(q, keys.get(q.id), name);
    out.push('=== ' + (plain(q.title) || 'Question'), '');
    if (first) out.push(first.code, '');
  }
  return out.join('\n');
}
/* Where the data of a survey is used: the projects that hold its data file. `links`: those projects
   (null: not known yet, and `err` can say why), `now`: how many answers there are (null: not
   known). */
function svLinksHtml({ links: L, err }, now) {
  if (L == null)
    return (
      `<div class="sv-card sv-rs none" data-links><div class="sv-rsh">` +
      `<div class="sv-rst"><span class="sv-rsi">${wsIc('surveys', 20)}</span>` +
      `<div><b>In your reports</b><small>${err ? esc(err) : 'Checking…'}` +
      `</small></div></div></div></div>`
    );
  if (!L.length)
    return (
      `<div class="sv-card sv-rs none" data-links><div class="sv-rsh">` +
      `<div class="sv-rst"><span class="sv-rsi">${wsIc('surveys', 20)}</span>` +
      `<div><b>Not in a report yet</b>` +
      `<small>Add the data to one of your projects. It becomes a normal Typst file ` +
      `there, and you reload it whenever you like.</small></div></div>` +
      `<div class="sv-rsb">` +
      `<button type="button" class="wsbtn pri" data-a="addproj">` +
      `${wsIc('plus', 15)}Add to a project</button></div></div></div>`
    );
  const rows = L.map((l) => {
    const fresh = now == null ? 0 : Math.max(0, now - l.n),
      chg = now != null && now < l.n;
    const line =
      (fresh
        ? svPlural(fresh, 'new answer') + ' since the last reload · '
        : chg
          ? 'Some answers were deleted · '
          : 'Up to date · ') +
      esc(l.file) +
      ' · ' +
      svPlural(l.n, 'answer') +
      (l.at ? ' · ' + esc(svAgo(l.at)) : '');
    return (
      `<div class="sv-lk${fresh || chg ? ' stale' : ''}"><span class="sv-rsi">` +
      `${wsIc('docs', 18)}</span><div class="sv-lkt"><b>` +
      `${esc(l.title || 'Project')}</b><small>${line}</small></div>` +
      `<div class="sv-rsb">` +
      `<button type="button" class="wsbtn" data-a="openproj" data-c="${esc(l.code)}">` +
      `${wsIc('open', 15)}Open</button>` +
      `<button type="button" class="wsbtn pri" data-a="reloadlink" data-c="${esc(l.code)}">` +
      `${wsIc('refresh', 15)}Reload data</button>` +
      `<button type="button" class="wsbtn" data-a="unlink" data-c="${esc(l.code)}" ` +
      `title="Take the survey data out of this project">Remove</button></div></div>`
    );
  }).join('');
  return (
    `<div class="sv-card sv-rs ok" data-links><h4>In your reports</h4>${rows}` +
    `<div class="sv-codeb">` +
    `<button type="button" class="wsbtn" data-a="addproj">${wsIc('plus', 15)}` +
    `Add to another project</button>` +
    (L.length > 1
      ? `<button type="button" class="wsbtn" data-a="reloadall">` +
        `${wsIc('refresh', 15)}Reload in all ${L.length} projects</button>`
      : '') +
    `</div></div>`
  );
}
// The tab itself. `sv`: the survey, `qs`: its questions.
function svReportHtml(sv, qs) {
  const keys = SVL.assignKeys(qs),
    m = SVL.modName(sv),
    fname = SVL.dataFileName(sv);
  const rows = qs
    .filter((q) => q.type !== 'section')
    .map((q, i) => {
      const s = SVL.snippets(q, keys.get(q.id), m),
        first = s[0];
      return (
        `<div class="sv-sn" data-q="${esc(q.id)}"><span class="sv-qn">${i + 1}` +
        `</span><div class="sv-snb"><b>` +
        (esc(q.title) || '<span class="sv-un">Untitled question</span>') +
        `</b><code>` +
        esc(first ? first.code.split('\n')[0] : '') +
        `</code></div><div class="sv-sna">` +
        `<button type="button" class="wsbtn" data-a="snip" data-q="${esc(q.id)}" data-i="0"` +
        `${first ? '' : ' disabled'}>${wsIc('copy2', 15)}Copy</button>` +
        `<button type="button" class="wsbtn gh sq" data-a="snipmenu" ` +
        `data-q="${esc(q.id)}" aria-label="More ways to show this question" ` +
        `title="More ways to show this question"` +
        `${s.length > 1 ? '' : ' disabled'}>${wsIc('chev', 14)}</button></div>` +
        `</div>`
      );
    })
    .join('');
  return (
    `<div class="sv-card"><h4>Use it in a report</h4>` +
    `<p class="sv-p">The data is a normal Typst file in the project (<code>` +
    `${esc(fname)}` +
    `</code>). Press <b>Reload data</b> here, or the survey button above the ` +
    `preview inside the project, to bring in the newest answers. The preview ` +
    `updates by itself.</p>` +
    `<div class="sv-code"><code>#import "/${esc(fname)}" as ${esc(m)}</code>` +
    `<button type="button" class="wsbtn gh" data-a="copyimp">` +
    `${wsIc('copy2', 15)}Copy</button></div>` +
    `<div class="sv-codeb">` +
    `<button type="button" class="wsbtn" data-a="fullsection">` +
    `${wsIc('copy2', 15)}Copy a results section for every question</button>` +
    `<button type="button" class="wsbtn" data-a="overview">` +
    `${wsIc('copy2', 15)}Copy an overview table</button>` +
    `<button type="button" class="wsbtn" data-a="allcharts">` +
    `${wsIc('copy2', 15)}Copy charts of every question</button></div></div>` +
    `<div class="sv-card"><h4>Questions</h4>` +
    (rows ? `<div class="sv-sns">${rows}</div>` : '<p class="sv-none">Add questions first.</p>') +
    `<p class="sv-p">Charts, tables and answer lists are ready-made. Paste them ` +
    `where the results belong. For your own layout, <code>${esc(m)}` +
    `.questions</code> and <code>${esc(m)}` +
    `.responses</code> hold all the data.</p></div>` +
    `<div class="sv-card"><h4>Data file</h4>` +
    `<label class="sv-lab">File name<input type="text" data-sf="slug" data-k="s:slug" ` +
    `value="${esc(sv.slug || '')}" placeholder="${esc(SVL.slug(sv.title, 30) || 'survey')}" ` +
    `maxlength="40" spellcheck="false" autocomplete="off">` +
    `<small>Used for <code>survey-NAME.typ</code>. Changing it creates a new ` +
    `file the next time you reload.</small></label>` +
    `<label class="sv-opt2"><input type="checkbox" data-sf="raw"` +
    `${sv.raw ? ' checked' : ''}><span><b>Include every individual answer</b>` +
    `<small>Needed for a table of all answers (<code>${esc(m)}` +
    `.data-table()</code>) and your own calculations. Turn it off to keep the ` +
    `file small.</small></span></label>` +
    `<p class="sv-p warn">${wsIc('lock', 15)}` +
    `<span>The data file becomes part of each project you add it to, so everyone ` +
    `with access to that project can read the answers in it, and it goes to GitHub ` +
    `if the project is synced. The answers are anonymous: no names, no e-mail ` +
    `addresses, no IP addresses.</span></p></div>`
  );
}
