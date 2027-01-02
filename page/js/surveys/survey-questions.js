/*
 * The question builder of a survey: what the questions look like, closed (as
 * people see them) and open for editing. surveys.js does what the buttons and
 * fields say, by their data-a (something to do) and data-f (a field to change).
 */

// the icon of each kind of question
const SV_ICONS = {
  short: 'qshort',
  long: 'qlong',
  choice: 'qchoice',
  multi: 'qmulti',
  drop: 'qdrop',
  scale: 'qscale',
  number: 'qnum',
  date: 'qdate',
  file: 'qfile',
  section: 'qsect',
};
// what each kind is for
const SV_ABOUT = {
  short: 'One line of text',
  long: 'A longer written answer',
  choice: 'Pick one option',
  multi: 'Pick as many as apply',
  drop: 'Pick one from a dropdown list',
  scale: 'Rate on a scale, like 1 to 5',
  number: 'A number',
  date: 'A date',
  file: 'People drop in a text file, like a game log (up to 2 MB)',
  section: 'A heading with some text, no answer',
};
// the kinds where people pick from options
const SV_PICK = new Set(['choice', 'multi', 'drop']);

// How a question looks to the people who answer it, in small.
function svPreview(q) {
  const t = q.type;
  if (t === 'short') return '<div class="sv-ph">Short answer</div>';
  if (t === 'long') return '<div class="sv-ph tall">Long answer</div>';
  if (t === 'date') return '<div class="sv-ph">Date</div>';
  if (t === 'file') return '<div class="sv-ph tall">Choose a file, or drop it here</div>';
  if (t === 'number')
    return (
      '<div class="sv-ph">Number' +
      (q.nmin != null || q.nmax != null
        ? ` <small>${q.nmin != null ? esc(q.nmin) : ''} to ` +
          `${q.nmax != null ? esc(q.nmax) : ''}</small>`
        : '') +
      '</div>'
    );
  if (t === 'drop') return '<div class="sv-ph">Choose… ' + wsIc('chev', 14) + '</div>';
  if (t === 'scale') {
    const a = [];
    for (let v = q.lo; v <= q.hi; v++) a.push(`<i>${v}</i>`);
    return (
      `<div class="sv-sc">` +
      (q.lmin ? `<small>${esc(q.lmin)}</small>` : '') +
      `<span>${a.join('')}</span>` +
      (q.lmax ? `<small>${esc(q.lmax)}</small>` : '') +
      `</div>`
    );
  }
  if (t === 'choice' || t === 'multi') {
    const sh = q.opts.slice(0, 6);
    return (
      '<div class="sv-po">' +
      sh.map((o) => `<div><span class="sv-mark ${t}"></span>${esc(o)}</div>`).join('') +
      (q.opts.length > 6 ? `<div class="more">and ${q.opts.length - 6} more</div>` : '') +
      (q.other ? `<div><span class="sv-mark ${t}"></span><em>Other…</em></div>` : '') +
      '</div>'
    );
  }
  return '';
}
// The dots you drag a question by.
const svGrip = () =>
  `<button type="button" class="sv-grip" draggable="true" data-drag title="Drag to move" ` +
  `aria-label="Drag to move">${wsIc('grip', 16)}</button>`;
// A question as people see it, with its number. A click opens it.
function svClosedCard(q, num) {
  const t = q.type,
    eid = esc(q.id);
  return (
    `<div class="sv-q${t === 'section' ? ' sec' : ''}" data-qid="${eid}">` +
    `<div class="sv-qp" data-a="act">${svGrip()}` +
    (t === 'section' ? '' : `<span class="sv-qn">${num}</span>`) +
    `<div class="sv-qpt"><b>` +
    (esc(q.title) || '<span class="sv-un">Untitled question</span>') +
    (q.req ? '<i class="req" title="Required">*</i>' : '') +
    `</b>` +
    (q.desc ? `<small>${esc(q.desc)}</small>` : '') +
    `${svPreview(q)}</div><span class="sv-qtype" title="${esc(SV_ABOUT[t])}">` +
    `${wsIc(SV_ICONS[t], 14)}<span>${esc(SVL.TYPE_NAMES[t])}</span></span></div></div>`
  );
}
// the settings of a question where people pick from options
function svPickSettings(rec) {
  const t = rec.type,
    eid = esc(rec.id),
    opts = Array.isArray(rec.opts) ? rec.opts : [];
  return (
    `<div class="sv-opts">` +
    opts
      .map(
        (o, j) =>
          `<div class="sv-opt"><span class="sv-mark ${t}"></span>` +
          `<input type="text" data-oi="${j}" data-k="o:${eid}:${j}" value="${esc(o)}" ` +
          `placeholder="Option ${j + 1}" maxlength="${SVL.LIM.optLen}" ` +
          `aria-label="Option ${j + 1}">` +
          `<button type="button" class="wsbtn gh sq" data-a="odel" ` +
          `data-i="${j}" title="Remove option" aria-label="Remove option">${wsIc('x', 14)}` +
          `</button></div>`,
      )
      .join('') +
    (rec.other && t !== 'drop'
      ? `<div class="sv-opt oth"><span class="sv-mark ${t}"></span>` +
        `<span class="sv-oth">Other <small>(people type their own answer)</small>` +
        `</span>` +
        `<button type="button" class="wsbtn gh sq" data-a="othoff" title="Remove Other" ` +
        `aria-label="Remove Other">` +
        `${wsIc('x', 14)}</button></div>`
      : '') +
    `<div class="sv-opt add"><span class="sv-mark ${t}"></span>` +
    `<button type="button" class="sv-lnk" data-a="oadd">Add option</button>` +
    (t !== 'drop' && !rec.other
      ? `<span class="sv-or">or</span>` +
        `<button type="button" class="sv-lnk" data-a="othon">add “Other”</button>`
      : '') +
    `</div></div>` +
    `<div class="sv-row"><label class="sv-sw">` +
    `<input type="checkbox" data-f="shuffle"${rec.shuffle ? ' checked' : ''}` +
    `> Shuffle the order for each person</label>` +
    (t === 'multi'
      ? `<label class="sv-num">Most choices allowed <input type="number" min="1" ` +
        `max="${SVL.LIM.opts}" data-f="maxsel" data-k="m:${eid}" ` +
        `value="${rec.maxsel > 0 ? +rec.maxsel : ''}" placeholder="any">` +
        `</label>`
      : '') +
    `</div>`
  );
}
function svScaleSettings(rec) {
  const eid = esc(rec.id);
  const lo = Math.floor(+rec.lo) === 0 ? 0 : 1,
    hi = Math.min(10, Math.max(lo + 1, Math.floor(+rec.hi) || 5));
  return (
    `<div class="sv-row"><label class="sv-num">From <select data-f="lo">` +
    [0, 1]
      .map((v) => `<option value="${v}"${v === lo ? ' selected' : ''}>${v}</option>`)
      .join('') +
    `</select></label><label class="sv-num">to <select data-f="hi">` +
    Array.from({ length: 9 }, (_, x) => x + 2)
      .map((v) => `<option value="${v}"${v === hi ? ' selected' : ''}>${v}</option>`)
      .join('') +
    `</select></label></div>` +
    `<div class="sv-row two">` +
    `<label class="sv-num full">Lowest means <input type="text" data-f="lmin" data-k="a:${eid}" ` +
    `value="${esc(rec.lmin || '')}" placeholder="for example: Strongly disagree" maxlength="60">` +
    `</label>` +
    `<label class="sv-num full">Highest means <input type="text" data-f="lmax" data-k="b:${eid}" ` +
    `value="${esc(rec.lmax || '')}" placeholder="for example: Strongly agree" maxlength="60">` +
    `</label></div>`
  );
}
function svNumberSettings(rec) {
  const eid = esc(rec.id);
  return (
    `<div class="sv-row">` +
    `<label class="sv-num">Smallest <input type="number" step="any" data-f="nmin" ` +
    `data-k="n:${eid}" value="${rec.nmin != null ? esc(rec.nmin) : ''}" placeholder="no limit">` +
    `</label>` +
    `<label class="sv-num">Largest <input type="number" step="any" data-f="nmax" ` +
    `data-k="x:${eid}" value="${rec.nmax != null ? esc(rec.nmax) : ''}" placeholder="no limit">` +
    `</label><label class="sv-sw"><input type="checkbox" data-f="int"` +
    `${rec.int ? ' checked' : ''}> Whole numbers only</label></div>`
  );
}
// the bottom of an open question: required, its name in the report, move, copy and delete
function svQuestionFoot(rec, i, total, keys) {
  const t = rec.type,
    eid = esc(rec.id),
    eff = keys.get(rec.id) || '';
  return (
    `<div class="sv-qf">` +
    (t !== 'section'
      ? `<label class="sv-sw"><input type="checkbox" data-f="req"` +
        `${rec.req ? ' checked' : ''}> Required</label>` +
        `<label class="sv-key" ` +
        `title="The name you use for this question in your Typst report">Name ` +
        `in report <input type="text" data-f="key" data-k="kk:${eid}" ` +
        `value="${esc(rec.key || '')}" ` +
        `placeholder="${esc(eff)}" maxlength="40" spellcheck="false" autocomplete="off">` +
        `</label>`
      : '') +
    `<span class="sp"></span>` +
    `<button type="button" class="wsbtn gh sq" data-a="qup" title="Move up" aria-label="Move up"` +
    `${i === 0 ? ' disabled' : ''}>${wsIc('up', 16)}</button>` +
    `<button type="button" class="wsbtn gh sq" data-a="qdown" title="Move down" ` +
    `aria-label="Move down"` +
    `${i === total - 1 ? ' disabled' : ''}>${wsIc('chev', 16)}</button>` +
    `<button type="button" class="wsbtn gh sq" data-a="qdup" title="Duplicate question" ` +
    `aria-label="Duplicate question">${wsIc('copy', 16)}</button>` +
    `<button type="button" class="wsbtn gh sq dg" data-a="qdel" title="Delete question" ` +
    `aria-label="Delete question">` +
    `${wsIc('trash', 16)}</button></div>`
  );
}
// The card of question `i` of `total`: open for editing, or as people see it. `rec`: as stored,
// `q`: tidied up, `num`: its number, `keys`: the names of the questions in the report.
function svQuestionCard(rec, q, { i, total, num, keys, open }) {
  if (!open) return svClosedCard(q, num);
  const t = q.type,
    eid = esc(rec.id);
  let settings = '';
  if (SV_PICK.has(t)) settings = svPickSettings(rec);
  else if (t === 'scale') settings = svScaleSettings(rec);
  else if (t === 'number') settings = svNumberSettings(rec);
  return (
    `<div class="sv-q on${t === 'section' ? ' sec' : ''}" data-qid="${eid}">` +
    `<div class="sv-qh">${svGrip()}` +
    `<input type="text" class="sv-qt" data-f="title" data-k="t:${eid}" ` +
    `value="${esc(rec.title || '')}" ` +
    `placeholder="${t === 'section' ? 'Heading' : 'Question'}" maxlength="${SVL.LIM.title}" ` +
    `aria-label="${t === 'section' ? 'Heading' : 'Question'}">` +
    `<button type="button" class="wsbtn sv-ty" data-a="qtype">` +
    `${wsIc(SV_ICONS[t], 15)}<span>${esc(SVL.TYPE_NAMES[t])}</span>${wsIc('chev', 14)}</button>` +
    `</div>` +
    `<input type="text" class="sv-qd" data-f="desc" data-k="d:${eid}" ` +
    `value="${esc(rec.desc || '')}" placeholder="` +
    (t === 'section' ? 'Text under the heading (optional)' : 'Help text (optional)') +
    `" maxlength="${SVL.LIM.desc}" aria-label="Help text">${settings}` +
    `${svQuestionFoot(rec, i, total, keys)}</div>`
  );
}
// All questions of a survey, with the one called `openId` open.
function svQuestionsHtml(sid, openId) {
  const sv = WSD.sv(sid),
    recs = WSD.svQs(sid),
    keys = SVL.assignKeys(SVL.questionsOf(sid, recs));
  let n = 0;
  const cards = recs
    .map((rec, i) => {
      const q = SVL.cleanQ(rec) || { type: 'short', title: '', opts: [] };
      if (q.type !== 'section') n++;
      return svQuestionCard(rec, q, { i, total: recs.length, num: n, keys, open: rec.id === openId });
    })
    .join('');
  const quick = ['choice', 'multi', 'short', 'long', 'scale'];
  return (
    `<div class="sv-card sv-top">` +
    `<input type="text" class="sv-big" data-sf="title" data-k="sv:title" ` +
    `value="${esc(sv.title || '')}" placeholder="Survey title" maxlength="${SVL.LIM.svTitle}" ` +
    `aria-label="Survey title">` +
    `<textarea class="sv-intro" data-sf="desc" data-k="sv:desc" rows="2" ` +
    `placeholder="Say who is asking and why. This text is shown above the questions." ` +
    `maxlength="${SVL.LIM.svDesc}" aria-label="Description">` +
    `${esc(sv.desc || '')}</textarea></div>` +
    `<div class="sv-qs" data-qs>` +
    (cards || '<p class="sv-none">No questions yet. Add the first one below.</p>') +
    `</div>` +
    `<div class="sv-add"><span>Add a question</span>` +
    quick
      .map(
        (t) =>
          `<button type="button" class="wsbtn" data-a="addq" data-t="${t}">` +
          `${wsIc(SV_ICONS[t], 15)}${esc(SVL.TYPE_NAMES[t])}</button>`,
      )
      .join('') +
    `<button type="button" class="wsbtn gh" data-a="addmore">More` +
    `${wsIc('chev', 14)}</button></div>` +
    `<p class="sv-hint">Everything saves as you type, and your team sees changes ` +
    `live. Click a question to edit it. Press <kbd>N</kbd> to add one, or <kbd>` +
    `${wsKbd('Ctrl')}</kbd>+<kbd>Z</kbd> to undo.</p>`
  );
}
