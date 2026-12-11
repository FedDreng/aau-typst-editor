/*
 * Poking someone, the team's contributions heatmap, and Wrapped: your half year
 * in numbers, offered at the end of each semester.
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
async function doPoke(email, name) {
  try {
    await api('POST', 'poke', { to: email });
    toast(`Poked ${name || email}!`);
  } catch (x) {
    toast(x.message);
  }
}
function heatCells(days, since, today, max, size) {
  // columns are weeks (Monday on top), like GitHub
  const start = new Date(since + 'T12:00:00Z'),
    dow = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - dow);
  const end = new Date(today + 'T12:00:00Z');
  let out = '',
    months = '',
    lastM = -1,
    col = 0;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 7)) {
    let cells = '';
    for (let k = 0; k < 7; k++) {
      const x = new Date(d);
      x.setUTCDate(x.getUTCDate() + k);
      const key = x.toISOString().slice(0, 10);
      if (key < since || key > today) {
        cells += '<i class="off"></i>';
        continue;
      }
      const v = days[key] || [0, 0],
        c = v[0],
        l = !c ? 0 : Math.min(4, 1 + Math.floor(3.999 * Math.sqrt(c / Math.max(1, max))));
      cells +=
        `<i data-l="${l}"${key === today ? ' class="now"' : ''} title="${key}: ${fmtN(c)} characters, ${fmtDur(v[1])}">` +
        `</i>`;
    }
    const mo = new Date(d);
    mo.setUTCDate(mo.getUTCDate() + 6);
    const mm = mo.getUTCMonth();
    months +=
      `<span style="grid-column:${col + 1}">` +
      (mm !== lastM && col < 51
        ? mo.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })
        : '') +
      `</span>`;
    lastM = mm;
    col++;
    out += `<div class="hw">${cells}</div>`;
  }
  return (
    `<div class="hm" style="--cs:${size}px">` +
    `<div class="hmm" style="grid-template-columns:repeat(${col},var(--cs))">` +
    `${size >= 11 ? months : ''}</div><div class="hws">${out}</div></div>`
  );
}
async function teamActivity(code, name) {
  let r;
  try {
    r = await api('GET', 'team/' + encodeURIComponent(code) + '/activity?days=182');
  } catch (x) {
    toast(x.message);
    return;
  }
  const all = {};
  let total = [0, 0];
  for (const m of r.members)
    for (const [k, v] of Object.entries(m.days)) {
      const a = all[k] || (all[k] = [0, 0]);
      a[0] += v[0];
      a[1] += v[1];
      total[0] += v[0];
      total[1] += v[1];
    }
  const maxAll = Math.max(1, ...Object.values(all).map((v) => v[0])),
    ms = [...r.members].sort((a, b) => b.chars - a.chars || a.name.localeCompare(b.name));
  const maxEach = Math.max(1, ...r.members.flatMap((m) => Object.values(m.days).map((v) => v[0])));
  const best = ms[0] && ms[0].chars ? ms[0] : null;
  return modal((c, done) => {
    c.classList.add('wide');
    c.innerHTML =
      `<b>Contributions · ${esc(name)}</b>` +
      `<p class="mm">The last 26 weeks of writing in this team's projects. Every ` +
      `dot is a day; the brighter it is, the more was typed. The ringed dot is ` +
      `today.</p>` +
      `<div class="hmtop"><div class="hmstat"><b>${fmtN(total[0])}</b>` +
      `<small>characters typed</small></div><div class="hmstat"><b>` +
      `${fmtDur(total[1])}</b><small>of typing</small></div>` +
      `<div class="hmstat"><b>${Object.keys(all).length}</b>` +
      `<small>active days</small></div></div>` +
      heatCells(all, r.since, r.today, maxAll, 14) +
      `<div class="hmleg">Less <i data-l="0"></i><i data-l="1"></i>` +
      `<i data-l="2"></i><i data-l="3"></i><i data-l="4"></i> More</div>` +
      `<div class="sec">Members</div><div class="hmem">` +
      ms
        .map((m) => {
          const pct = total[0] ? Math.round((100 * m.chars) / total[0]) : 0;
          return (
            `<div class="hmr"><div class="hmh">${avatarHtml(m, 28)}<div class="who">` +
            `<span>${esc(m.name)}${m.me ? ' (you)' : ''}</span><small>` +
            `${fmtN(m.chars)} characters · ${fmtDur(m.minutes)} · ${pct}` +
            `% of the team</small></div>` +
            (m.me
              ? ''
              : `<button data-poke="${esc(m.email)}" data-name="${esc(m.name)}" title="Send a poke">Poke</button>`) +
            `</div><div class="hbar"><span style="width:${pct}%"></span></div>` +
            heatCells(m.days, r.since, r.today, maxEach, 8) +
            `</div>`
          );
        })
        .join('') +
      `</div>` +
      `<p class="mm">Only characters typed in this team's projects count. Deleted ` +
      `text is not subtracted, and pasted text counts too.` +
      (best && ms.length > 1 ? ` Most typed so far: ${esc(best.name)}.` : '') +
      `</p><div class="row"><button class="primary" data-r="x">Close</button>` +
      `</div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    fillAvatars(c);
    c.querySelectorAll('.hm').forEach((h) => {
      h.scrollLeft = h.scrollWidth;
    });
    c.querySelectorAll('[data-poke]').forEach(
      (b) => (b.onclick = () => doPoke(b.dataset.poke, b.dataset.name)),
    );
  });
}
async function openWrapped(half) {
  let w;
  try {
    w = await api('GET', 'wrapped' + (half ? '/' + encodeURIComponent(half) : ''));
  } catch (x) {
    toast(x.message);
    return;
  }
  const prevFocus = document.activeElement,
    o = document.createElement('div');
  o.id = 'wrap';
  o.setAttribute('role', 'dialog');
  o.setAttribute('aria-modal', 'true');
  o.setAttribute('aria-label', 'Your Wrapped');
  const langName = (l) => {
    try {
      return new Intl.DisplayNames(undefined, { type: 'language' }).of(l) || l;
    } catch {
      return l;
    }
  };
  const day = (d) =>
    new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
  const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const t = w.total,
    S = [];
  const chips = w.halves
    .map(
      (h) =>
        `<button class="wchip${h === w.half ? ' on' : ''}" data-half="${h}">` +
        `${h.slice(0, 4)} ${h.endsWith('1') ? 'Jan-Jun' : 'Jul-Dec'}</button>`,
    )
    .join('');
  S.push(
    `<div class="ws w0"><small>${esc(w.label)}</small><h2>Your Wrapped</h2>` +
      `<p>` +
      (t.chars
        ? `Here is how your semester went${w.final ? '' : ', so far'}.`
        : `Nothing to show yet.`) +
      `</p>` +
      (w.halves.length > 1 ? `<div class="wchips">${chips}</div>` : '') +
      `</div>`,
  );
  if (!t.chars) {
    S.push(
      `<div class="ws w1"><h2>Start typing</h2>` +
        `<p>Wrapped is built from what you write in your projects. It starts counting ` +
        `when you type, so come back after you have worked on a project.</p>` +
        `</div>`,
    );
  } else {
    S.push(
      `<div class="ws w1"><small>Time</small><p>You spent</p><div class="big">` +
        `${fmtDur(t.minutes)}</div><p>typing in your projects, on ${fmtN(t.days)}` +
        ` different day${t.days === 1 ? '' : 's'}.</p>` +
        (w.percentile != null
          ? `<p class="wsub">That is more than ${w.percentile}` +
            `% of the people on this site.</p>`
          : '') +
        `</div>`,
    );
    S.push(
      `<div class="ws w2"><small>Words</small><p>You typed</p><div class="big">` +
        `${fmtN(t.chars)}</div><p>characters. About ${fmtN(t.words)} words, or ` +
        fmtN(Math.max(1, Math.round(t.words / 300))) +
        ` page` +
        (Math.round(t.words / 300) <= 1 ? '' : 's') +
        ` of text.</p></div>`,
    );
    if (w.projects.length) {
      const mx = Math.max(1, w.projects[0].minutes);
      S.push(
        `<div class="ws w3"><small>Projects</small>` +
          `<p>Where you spent your time</p><ol class="wlist">` +
          w.projects
            .map(
              (p, i) =>
                `<li><span class="wn">${i + 1}</span><div><b>${esc(p.title)}</b>` +
                `<div class="wbar"><span style="width:` +
                Math.max(6, Math.round((100 * p.minutes) / mx)) +
                `%"></span></div><small>${fmtDur(p.minutes)} · ${fmtN(p.chars)}` +
                ` characters</small></div></li>`,
            )
            .join('') +
          `</ol></div>`,
      );
    }
    if (w.languages.length) {
      const L = w.languages[0];
      S.push(
        `<div class="ws w4"><small>Language</small><p>You wrote most in</p>` +
          `<div class="big sm">${esc(langName(L.lang))}</div><p>${L.pct}` +
          `% of what you wrote.</p>` +
          (w.languages.length > 1
            ? `<ul class="wmini">` +
              w.languages
                .slice(1)
                .map((x) => `<li>${esc(langName(x.lang))} <b>${x.pct}%</b></li>`)
                .join('') +
              `</ul>`
            : '') +
          `</div>`,
      );
    }
    if (w.packages.length) {
      const P = w.packages[0];
      S.push(
        `<div class="ws w5"><small>Packages</small><p>You are the</p>` +
          `<div class="big">#${P.rank}</div><p>biggest fan of <b>${esc(P.name)}` +
          `</b> this semester` +
          (P.of > 1 ? `, out of ${P.of} people who used it` : '') +
          `.</p>` +
          (w.packages.length > 1
            ? `<ul class="wmini">` +
              w.packages
                .slice(1)
                .map((x) => `<li>${esc(x.name)} <b>#${x.rank} of ${x.of}</b></li>`)
                .join('') +
              `</ul>`
            : '') +
          `</div>`,
      );
    }
    const fav = w.weekday.indexOf(Math.max(...w.weekday));
    S.push(
      `<div class="ws w6"><small>Rhythm</small>` +
        `<p>Your favourite day to write is</p><div class="big sm">${wd[fav]}` +
        `</div>` +
        (w.busiest
          ? `<p>Your busiest day was ${esc(day(w.busiest.day))}, with ` +
            `${fmtN(w.busiest.chars)} characters.</p>`
          : '') +
        `<p class="wsub">Longest streak: ${w.streak} day` +
        `${w.streak === 1 ? '' : 's'} in a row.</p></div>`,
    );
    S.push(
      `<div class="ws w7"><small>${esc(w.label)}</small><h2>That is a wrap</h2>` +
        `<div class="wsum"><div><b>${fmtDur(t.minutes)}</b><small>typing</small>` +
        `</div><div><b>${fmtN(t.words)}</b><small>words</small></div><div><b>` +
        (w.projects.length ? esc(w.projects[0].title) : '-') +
        `</b><small>top project</small></div>` +
        (w.packages.length
          ? `<div><b>#${w.packages[0].rank} ${esc(w.packages[0].name)}</b>` +
            `<small>top package</small></div>`
          : '') +
        `</div><p>` +
        (w.final
          ? 'See you next semester!'
          : 'This is still counting. Come back at the end of the semester.') +
        `</p></div>`,
    );
  }
  let i = 0;
  const paint = () => {
    o.innerHTML =
      `<div class="wbars">` +
      S.map((_, k) => `<span class="${k < i ? 'd' : k === i ? 'c' : ''}"></span>`).join('') +
      `</div><button class="wx" aria-label="Close">${IC.x}</button>${S[i]}` +
      `<button class="wprev" aria-label="Previous"${i ? '' : ' hidden'}` +
      `>&#8249;</button><button class="wnext" aria-label="${i < S.length - 1 ? 'Next' : 'Close'}">` +
      `${i < S.length - 1 ? '&#8250;' : 'Done'}</button>`;
    o.dataset.s = i % 8;
    o.querySelector('.wx').onclick = close;
    o.querySelector('.wprev').onclick = () => {
      if (i > 0) {
        i--;
        paint();
      }
    };
    o.querySelector('.wnext').onclick = () => {
      if (i < S.length - 1) {
        i++;
        paint();
      } else close();
    };
    o.querySelectorAll('[data-half]').forEach(
      (b) =>
        (b.onclick = () => {
          close();
          openWrapped(b.dataset.half);
        }),
    );
    o.querySelector('.wnext').focus({ preventScroll: true });
  };
  const kd = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      if (i < S.length - 1) {
        i++;
        paint();
      } else close();
    } else if (e.key === 'ArrowLeft') {
      if (i > 0) {
        i--;
        paint();
      }
    }
  };
  function close() {
    document.removeEventListener('keydown', kd, true);
    o.remove();
    try {
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    } catch {}
  }
  o.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const r = o.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) {
      if (i > 0) {
        i--;
        paint();
      }
    } else if (i < S.length - 1) {
      i++;
      paint();
    }
  });
  document.addEventListener('keydown', kd, true);
  document.body.appendChild(o);
  paint();
}
