/*
 * What the dialog for a task, milestone or event looks like: the HTML of its
 * parts. item-dialog.js puts them together and listens to the buttons and
 * fields, by their data-a (something to do) and data-f (a field to change).
 *
 * The parts of a task that are empty are left out, and shown as small "+"
 * buttons instead. `ui`, which the dialog passes on, decides that:
 *   has(part, full)       should this part be shown?
 *   plus(a, name, part)   the "+" button for one that is not
 *   adds(list)            a row of those buttons
 */

const wsSwatches = (cur, attr) =>
  `<div class="ws-sw">` +
  WS_HUES.map(
    (h) =>
      `<button type="button" class="ws-swb ws-tone${cur === h ? ' on' : ''}" ` +
      `style="${wsTone(h)}" data-a="${attr}" data-h="${h}" aria-label="Colour ${h}"></button>`,
  ).join('') +
  `</div>`;

/* ---------- the top and the bottom ---------- */

// `editing`: it exists already (and is not being made)
function wsItemHead(it, editing) {
  const done =
    `<button type="button" class="wsbtn${it.done ? ' pri' : ''}" data-a="done">` +
    `${wsIc('check', 15)}${it.done ? 'Completed' : 'Mark complete'}</button>`;
  return (
    `<div class="ws-dh"><span class="ws-kind">` +
    wsIc({ task: 'task', ms: 'ms' }[it.k] || 'event', 16) +
    `${wsKindName(it.k)}${editing ? '' : '<em>New</em>'}</span>` +
    `<span class="sp"></span>${editing && it.k === 'task' ? done : ''}` +
    `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
    `${wsIc('x')}</button></div>`
  );
}
// the buttons at the bottom, for a new item and for one that exists
const wsNewItemFoot = (it) =>
  `<span class="sp"></span>` +
  `<button type="button" class="wsbtn" data-a="close">Cancel</button>` +
  `<button type="button" class="wsbtn pri" data-a="create">` +
  `Create ${esc(wsKindName(it.k).toLowerCase())}</button>`;
function wsItemFoot(it, can) {
  const by = it.by && WSP.get(it.by) ? WSP.get(it.by).name : (it.by || '').split('@')[0],
    placed = WCV.cardsOf('item', it.id).length;
  const change =
    `<button type="button" class="wsbtn dg" data-a="delete">${wsIc('trash', 15)}Delete</button>` +
    `<button type="button" class="wsbtn gh" data-a="dup">${wsIc('copy', 15)}Duplicate</button>`;
  const canvas =
    `<button type="button" class="wsbtn gh" data-a="oncanvas" ` +
    `title="${placed ? 'Show where it is on the canvas' : 'Put it on the canvas'}">` +
    `${wsIc('canvas', 15)}${placed ? 'On canvas' : 'Add to canvas'}</button>`;
  return (
    (can ? change : '') +
    (WS.visible().includes('canvas') && (can || placed) ? canvas : '') +
    `<span class="sp"></span><small class="ws-by">` +
    (by ? 'Created by ' + esc(by) + ' · ' : '') +
    (it.at ? esc(new Date(it.at).toLocaleDateString()) : '') +
    `</small><button type="button" class="wsbtn pri" data-a="close">Done</button>`
  );
}
// a meeting that repeats: the day you see, with buttons to the one before and after it
function wsMeetingDay(it, day) {
  const go = (n, name) =>
    `<button type="button" class="wsbtn gh sq" data-a="mday" data-n="${n}" ` +
    `aria-label="${name}"${WSMT.step(it, day, n) ? '' : ' disabled'}>` +
    `${wsIc(n < 0 ? 'left' : 'right', 16)}</button>`;
  return (
    `<div class="ws-mday">${go(-1, 'The time before')}<b>${esc(WSMT.dayName(day))}</b>` +
    `${go(1, 'The next time')}</div>`
  );
}

/* ---------- the fields on the right ---------- */

function wsTaskFields(it, { has, plus, adds }) {
  const col = WSD.col(it.col) || WSD.cfg().cols[0],
    pri = it.pri | 0,
    tags = WSD.cfg().tags;
  const pris = has('pri', pri),
    tagged = has('tags', (it.tags || []).length),
    starts = has('start', it.start),
    prog = has('prog', it.prog | 0);
  return (
    `<div class="ws-pr"><label>Status</label>` +
    `<button type="button" class="ws-pb ws-tone" style="${wsTone(col.h)}" data-a="col">` +
    `<i class="ws-dot"></i>${esc(col.n)}${wsIc('chev', 14)}</button></div>` +
    `<div class="ws-pr"><label>Assignees</label><div class="ws-pv">` +
    ((it.who || []).length
      ? `<span class="ws-avs">` +
        it.who.map((w) => wsAvatar(w, 22)).join('') +
        `</span><span class="ws-pn">` +
        it.who.map((w) => esc(wsPerson(w).name.split(' ')[0])).join(', ') +
        `</span>`
      : '') +
    `<button type="button" class="wsbtn gh sq" data-a="who" title="Assign people" ` +
    `aria-label="Assign people">` +
    `${wsIc('plus', 15)}</button></div></div>` +
    `<div class="ws-pr"><label>Due</label><div class="ws-pv">` +
    `<input type="date" data-f="due" value="${esc(it.due || '')}">` +
    (it.due
      ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="due" ` +
        `aria-label="Clear due date">` +
        `${wsIc('x', 14)}</button>`
      : '') +
    `</div></div>` +
    (starts
      ? `<div class="ws-pr"><label>Start</label><div class="ws-pv">` +
        `<input type="date" data-f="start" value="${esc(it.start || '')}">` +
        (it.start
          ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="start" ` +
            `aria-label="Clear start date">` +
            `${wsIc('x', 14)}</button>`
          : '') +
        `</div></div>`
      : '') +
    (pris
      ? `<div class="ws-pr"><label>Priority</label>` +
        `<button type="button" class="ws-pb" data-a="pri">${wsIc('flag', 15)}` +
        `${esc(WS_PRI[pri][1])}${wsIc('chev', 14)}</button></div>`
      : '') +
    (tagged
      ? `<div class="ws-pr"><label>Tags</label><div class="ws-pv ws-wrap">` +
        (it.tags || [])
          .map((t) => {
            const x = tags.find((y) => y.id === t);
            return x
              ? `<span class="ws-chip ws-tone" style="${wsTone(x.h)}">${esc(x.n)}</span>`
              : '';
          })
          .join('') +
        `<button type="button" class="wsbtn gh sq" data-a="tags" title="Add tags" ` +
        `aria-label="Add tags">` +
        `${wsIc('plus', 15)}</button></div></div>`
      : '') +
    (prog
      ? `<div class="ws-pr"><label>Progress</label><div class="ws-pv">` +
        `<input type="range" min="0" max="100" step="5" data-f="prog" value="${it.prog | 0}">` +
        `<span class="ws-pn">${it.prog | 0}%</span></div></div>`
      : '') +
    adds([
      !starts && plus('part', 'Start date', 'start'),
      !pris && plus('pri', 'Priority'),
      !tagged && plus('tags', 'Tags'),
      !prog && plus('part', 'Progress', 'prog'),
    ])
  );
}
function wsMilestoneFields(it) {
  return (
    `<div class="ws-pr"><label>Date</label><div class="ws-pv">` +
    `<input type="date" data-f="due" value="${esc(it.due || '')}"></div>` +
    `</div>` +
    `<div class="ws-pr"><label>Status</label><div class="ws-pv">` +
    `<label class="ws-ck2"><input type="checkbox" data-f="msdone" ` +
    `${it.done ? 'checked' : ''}> Reached</label></div></div>` +
    `<div class="ws-pr"><label>Colour</label>${wsSwatches(wsHue(it), 'hue')}</div>`
  );
}
function wsEventFields(it) {
  const st = it.start || '',
    en = it.end || st,
    ad = it.allday || st.length <= 10,
    rr = it.rr || {},
    wd = rr.d && rr.d.length ? rr.d : [WD.dow(WD.day(st) || WD.today())];
  return (
    `<div class="ws-pr"><label>Type</label>` +
    `<button type="button" class="ws-pb ws-tone" style="${wsTone(wsEvHue(it))}" data-a="ek">` +
    `<i class="ws-dot"></i>` +
    esc((WS_EVK.find((x) => x[0] === it.ek) || WS_EVK[3])[1]) +
    `${wsIc('chev', 14)}</button></div>` +
    `<div class="ws-pr"><label>All day</label><div class="ws-pv">` +
    `<label class="ws-ck2"><input type="checkbox" data-f="allday" ` +
    `${ad ? 'checked' : ''}> All-day event</label></div></div>` +
    `<div class="ws-pr"><label>Starts</label><div class="ws-pv">` +
    `<input type="date" data-f="sd" value="${esc(WD.day(st))}">` +
    (ad
      ? ''
      : `<input type="time" step="900" data-f="st" value="${esc(WD.time(st) || '09:00')}">`) +
    `</div></div>` +
    `<div class="ws-pr"><label>Ends</label><div class="ws-pv">` +
    `<input type="date" data-f="ed" value="${esc(WD.day(en))}">` +
    (ad
      ? ''
      : `<input type="time" step="900" data-f="et" value="${esc(WD.time(en) || '10:00')}">`) +
    `</div></div>` +
    `<div class="ws-pr"><label>Repeat</label>` +
    `<button type="button" class="ws-pb" data-a="rep">${wsIc('repeat', 15)}` +
    esc((WS_REP.find((x) => x[0] === (rr.f || '')) || WS_REP[0])[1]) +
    `${wsIc('chev', 14)}</button></div>` +
    (rr.f === 'w' || rr.f === '2w'
      ? `<div class="ws-pr"><label>On</label><div class="ws-wds">` +
        WS_WD.map(
          (l, i) =>
            `<button type="button" class="ws-wd${wd.includes(i) ? ' on' : ''}" data-a="wd" ` +
            `data-i="${i}">${l}</button>`,
        ).join('') +
        `</div></div>`
      : '') +
    (rr.f
      ? `<div class="ws-pr"><label>Until</label><div class="ws-pv">` +
        `<input type="date" data-f="until" value="${esc(rr.u || '')}">` +
        (rr.u
          ? `<button type="button" class="wsbtn gh sq" data-a="clear" data-f="until" ` +
            `aria-label="Repeat forever">` +
            `${wsIc('x', 14)}</button>`
          : '') +
        `</div></div>`
      : '') +
    `<div class="ws-pr"><label>Where</label><div class="ws-pv">` +
    `<input type="text" data-f="loc" value="${esc(it.loc || '')}" placeholder="Room or link">` +
    `</div></div>` +
    `<div class="ws-pr"><label>Colour</label>${wsSwatches(wsEvHue(it), 'hue')}</div>`
  );
}

/* ---------- on the left, under the title ---------- */

function wsChecklistHtml(it) {
  const cl = it.cl || [],
    dn = cl.filter((x) => x.d).length;
  return (
    `<div class="ws-sec2"><label>Checklist` +
    (cl.length ? ` <span class="ws-ct">${dn}/${cl.length}</span>` : '') +
    `</label>` +
    (cl.length
      ? `<div class="ws-bar2"><span style="width:${Math.round((100 * dn) / cl.length)}%">` +
        `</span></div>`
      : '') +
    `<div class="ws-cl">` +
    cl
      .map(
        (x) =>
          `<div class="ws-cli${x.d ? ' d' : ''}" data-cid="${esc(x.id)}">` +
          `<input type="checkbox" data-a="cltoggle" ${x.d ? 'checked' : ''}` +
          ` aria-label="Done">` +
          `<input type="text" class="ws-clt" data-a="cltext" value="${esc(x.t)}" ` +
          `aria-label="Item">` +
          `<button type="button" class="wsbtn gh sq" data-a="cldel" aria-label="Remove item">` +
          `${wsIc('x', 14)}</button></div>`,
      )
      .join('') +
    `</div>` +
    `<input type="text" class="ws-cladd" data-a="cladd" ` +
    `placeholder="Add an item and press Enter" aria-label="Add a checklist item"></div>`
  );
}

const wsAttName = (a) => (a.t === 'proj' || a.t === 'file' ? a.n : a.l || a.u);
// the attached file, or the attached project, is not there any more
const wsAttMissing = (a) =>
  a.t === 'file' && !(files && (files.has(a.n) || (assets && assets.has(a.n))));
function wsAttGone(a) {
  if (a.t !== 'proj') return false;
  const l = wsProjects(); // null while they are loading
  return !!l && !l.some((p) => codeIs(p, a.c));
}
function wsAttachmentsHtml(it) {
  return (
    `<div class="ws-sec2"><label>Attachments</label><div class="ws-atts">` +
    (it.att || [])
      .map(
        (a, i) =>
          `<span class="ws-att${wsAttMissing(a) || wsAttGone(a) ? ' miss' : ''}" title="` +
          esc(
            a.t === 'proj'
              ? wsAttGone(a)
                ? 'This project no longer exists'
                : 'Open the project'
              : a.t === 'file'
                ? wsAttMissing(a)
                  ? 'This file no longer exists'
                  : 'Attached file'
                : a.u,
          ) +
          `"><button type="button" class="ws-atb" data-a="openatt" data-i="${i}">` +
          wsIc(a.t === 'file' || a.t === 'proj' ? 'docs' : 'link', 15) +
          `<span>${esc(wsAttName(a))}</span></button>` +
          `<button type="button" class="ws-atx" data-a="rmatt" data-i="${i}" aria-label="Remove">` +
          `${wsIc('x', 12)}</button></span>`,
      )
      .join('') +
    `<button type="button" class="wsbtn" data-a="att">${wsIc('clip', 15)}` +
    `Attach</button></div></div>`
  );
}

// `deps`: what has to be done first. `blocks`: what waits for this one.
function wsLinksHtml(deps, blocks) {
  return (
    `<div class="ws-sec2"><label>Depends on</label><div class="ws-atts">` +
    deps
      .map(
        (d) =>
          `<span class="ws-att">` +
          `<button type="button" class="ws-atb" data-a="opendep" data-id="${esc(d.id)}">` +
          `${wsIc(d.k === 'ms' ? 'ms' : 'task', 15)}<span>` +
          `${esc(d.title || '(untitled)')}</span></button>` +
          `<button type="button" class="ws-atx" data-a="rmdep" data-id="${esc(d.id)}" ` +
          `aria-label="Remove">${wsIc('x', 12)}</button></span>`,
      )
      .join('') +
    `<button type="button" class="wsbtn" data-a="dep">${wsIc('dep', 15)}` +
    `Add dependency</button></div>` +
    (blocks.length
      ? `<p class="ws-hint">Blocks: ` +
        blocks
          .map(
            (b) =>
              `<button type="button" class="ws-lnk" data-a="opendep" data-id="${esc(b.id)}">` +
              `${esc(b.title || '(untitled)')}</button>`,
          )
          .join(', ') +
        `</p>`
      : '') +
    `</div>`
  );
}
