/*
 * Wrapped: your half year in numbers, as slides, offered at the end of each
 * semester. The numbers come from the server (server/api/wrapped.js).
 */

// Wrapped is only offered at the end of a semester: 21 Dec - end of Feb (autumn) and 22 May - end
// of Aug (spring)
function wrappedSeason(now) {
  const t = now || new Date(),
    y = t.getFullYear(),
    m = t.getMonth() + 1,
    d = t.getDate();
  return m === 12 && d >= 21
    ? y + 'H2'
    : m <= 2
      ? y - 1 + 'H2'
      : (m === 5 && d >= 22) || (m >= 6 && m <= 8)
        ? y + 'H1'
        : null;
}
const fmtN = (n) => Number(n || 0).toLocaleString();
const fmtDur = (m) => {
  m = Math.round(m || 0);
  const h = Math.floor(m / 60),
    r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
};
/* ---------- the slides ---------- */

const wrapDay = (d) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
const wrapLang = (l) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(l) || l;
  } catch {
    return l;
  }
};
// a small list under the big number: [name, number] each
const wrapMore = (list) =>
  list.length
    ? `<ul class="wmini">${list.map(([t, n]) => `<li>${esc(t)} <b>${n}</b></li>`).join('')}</ul>`
    : '';

// The slides (HTML) for `w`, the server's answer. The class w0 to w7 gives each its colours.
function wrappedSlides(w) {
  const t = w.total,
    out = [];
  const slide = (n, kicker, html) =>
    out.push(`<div class="ws w${n}">${kicker ? `<small>${kicker}</small>` : ''}${html}</div>`);

  const half = (h) =>
    `<button class="wchip${h === w.half ? ' on' : ''}" data-half="${h}">` +
    `${h.slice(0, 4)} ${h.endsWith('1') ? 'Jan-Jun' : 'Jul-Dec'}</button>`;
  slide(
    0,
    esc(w.label),
    `<h2>Your Wrapped</h2><p>` +
      (t.minutes
        ? `Here is how your semester went${w.final ? '' : ', so far'}.`
        : `Nothing to show yet.`) +
      `</p>` +
      (w.halves.length > 1 ? `<div class="wchips">${w.halves.map(half).join('')}</div>` : ''),
  );
  if (!t.minutes) {
    slide(
      1,
      '',
      `<h2>Start writing</h2><p>Wrapped is built from what you write and read in your projects, ` +
        `so come back after you have worked on a project.</p>`,
    );
    return out;
  }

  // Reading was not counted before the end of December 2026
  const readingNote =
    w.half <= '2026H2'
      ? `<p class="wsub">Time spent reading only counts since the end of December 2026.</p>`
      : '';
  slide(
    1,
    'Time',
    `<p>You spent</p><div class="big">${fmtDur(t.minutes)}</div>` +
      `<p>${t.reading ? 'working' : 'typing'} in your projects, on ${fmtN(t.days)} different ` +
      `day${t.days === 1 ? '' : 's'}.</p>` +
      (t.reading
        ? wrapMore([
            ['Writing', fmtDur(t.minutes - t.reading)],
            ['Reading and reviewing', fmtDur(t.reading)],
          ])
        : '') +
      (w.percentile != null
        ? `<p class="wsub">That is more than ${w.percentile}% of the people on this site.</p>`
        : '') +
      readingNote,
  );

  const pages = Math.max(1, Math.round(t.words / 300));
  if (t.chars)
    slide(
      2,
      'Words',
      `<p>You typed</p><div class="big">${fmtN(t.chars)}</div>` +
        `<p>characters. About ${fmtN(t.words)} words, or ${fmtN(pages)} ` +
        `page${pages === 1 ? '' : 's'} of text.</p>`,
    );

  const project = (p, i) => {
    const most = Math.max(1, w.projects[0].minutes),
      width = Math.max(6, Math.round((100 * p.minutes) / most));
    return (
      `<li><span class="wn">${i + 1}</span><div><b>${esc(p.title)}</b>` +
      `<div class="wbar"><span style="width:${width}%"></span></div>` +
      `<small>${fmtDur(p.minutes)} · ${fmtN(p.chars)} characters</small></div></li>`
    );
  };
  if (w.projects.length)
    slide(
      3,
      'Projects',
      `<p>Where you spent your time</p>` +
        `<ol class="wlist">${w.projects.map(project).join('')}</ol>`,
    );

  const [lang, ...langs] = w.languages;
  if (lang)
    slide(
      4,
      'Language',
      `<p>You wrote most in</p><div class="big sm">${esc(wrapLang(lang.lang))}</div>` +
        `<p>${lang.pct}% of what you wrote.</p>` +
        wrapMore(langs.map((x) => [wrapLang(x.lang), x.pct + '%'])),
    );

  const [pack, ...packs] = w.packages;
  if (pack)
    slide(
      5,
      'Packages',
      `<p>You are the</p><div class="big">#${pack.rank}</div>` +
        `<p>biggest fan of <b>${esc(pack.name)}</b> this semester` +
        `${pack.of > 1 ? `, out of ${pack.of} people who used it` : ''}.</p>` +
        wrapMore(packs.map((x) => [x.name, `#${x.rank} of ${x.of}`])),
    );

  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    favourite = names[w.weekday.indexOf(Math.max(...w.weekday))];
  slide(
    6,
    'Rhythm',
    `<p>Your favourite day to work is</p><div class="big sm">${favourite}</div>` +
      (w.busiest
        ? `<p>Your busiest day was ${esc(wrapDay(w.busiest.day))}, with ` +
          `${fmtN(w.busiest.chars)} characters.</p>`
        : '') +
      `<p class="wsub">Longest streak: ${w.streak} day${w.streak === 1 ? '' : 's'} in a row.</p>`,
  );

  const sum = (n, what) => `<div><b>${n}</b><small>${what}</small></div>`;
  slide(
    7,
    esc(w.label),
    `<h2>That is a wrap</h2><div class="wsum">` +
      sum(fmtDur(t.minutes), t.reading ? 'writing and reading' : 'typing') +
      sum(fmtN(t.words), 'words') +
      sum(w.projects.length ? esc(w.projects[0].title) : '-', 'top project') +
      (pack ? sum(`#${pack.rank} ${esc(pack.name)}`, 'top package') : '') +
      `</div><p>` +
      (w.final
        ? 'See you next semester!'
        : 'This is still counting. Come back at the end of the semester.') +
      `</p>`,
  );
  return out;
}

/* ---------- showing them ---------- */

// `half`: which half year ('2026H1'); without it, this one
async function openWrapped(half) {
  let w;
  try {
    w = await api('GET', 'wrapped' + (half ? '/' + encodeURIComponent(half) : ''));
  } catch (x) {
    toast(x.message);
    return;
  }
  const prevFocus = document.activeElement,
    slides = wrappedSlides(w),
    last = slides.length - 1,
    o = document.createElement('div');
  o.id = 'wrap';
  o.setAttribute('role', 'dialog');
  o.setAttribute('aria-modal', 'true');
  o.setAttribute('aria-label', 'Your Wrapped');
  let i = 0;
  const back = () => {
    if (i === 0) return;
    i--;
    paint();
  };
  const next = () => {
    if (i === last) return;
    i++;
    paint();
  };
  const nextOrClose = () => (i < last ? next() : close());
  function paint() {
    o.innerHTML =
      `<div class="wbars">` +
      slides.map((_, k) => `<span class="${k < i ? 'd' : k === i ? 'c' : ''}"></span>`).join('') +
      `</div><button class="wx" aria-label="Close">${IC.x}</button>${slides[i]}` +
      `<button class="wprev" aria-label="Previous"${i ? '' : ' hidden'}>&#8249;</button>` +
      `<button class="wnext" aria-label="${i < last ? 'Next' : 'Close'}">` +
      `${i < last ? '&#8250;' : 'Done'}</button>`;
    o.dataset.s = i % 8;
    o.querySelector('.wx').onclick = close;
    o.querySelector('.wprev').onclick = back;
    o.querySelector('.wnext').onclick = nextOrClose;
    o.querySelectorAll('[data-half]').forEach((b) => {
      b.onclick = () => {
        close();
        openWrapped(b.dataset.half);
      };
    });
    o.querySelector('.wnext').focus({ preventScroll: true });
  }
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      nextOrClose();
    } else if (e.key === 'ArrowLeft') back();
  };
  function close() {
    document.removeEventListener('keydown', onKey, true);
    o.remove();
    try {
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    } catch {}
  }
  // a click on the left side goes back, anywhere else on
  o.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const r = o.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) back();
    else next();
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(o);
  paint();
}
