/*
 * A team's contributions: who wrote how much, as a heatmap with a dot per day.
 * And poking somebody in your team.
 */

async function doPoke(email, name) {
  try {
    await api('POST', 'poke', { to: email });
    toast(`Poked ${name || email}!`);
  } catch (x) {
    toast(x.message);
  }
}
// The dots of one person or the whole team: `days` is { day: [characters, minutes] }, `max` the
// most characters on a day (that is the brightest dot), `size` a dot in pixels. The columns are
// weeks (Monday on top), like on GitHub.
function heatCells(days, since, today, max, size) {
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
        `<i data-l="${l}"${key === today ? ' class="now"' : ''} ` +
        `title="${key}: ${fmtN(c)} characters, ${fmtDur(v[1])}"></i>`;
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
  // the whole team together, per day
  const all = {};
  let chars = 0,
    minutes = 0;
  for (const m of r.members)
    for (const [day, v] of Object.entries(m.days)) {
      const a = all[day] || (all[day] = [0, 0]);
      a[0] += v[0];
      a[1] += v[1];
      chars += v[0];
      minutes += v[1];
    }
  const most = (list) => Math.max(1, ...list.map((v) => v[0])),
    mostAll = most(Object.values(all)),
    mostEach = most(r.members.flatMap((m) => Object.values(m.days))),
    members = [...r.members].sort((a, b) => b.chars - a.chars || a.name.localeCompare(b.name)),
    best = members.length > 1 && members[0].chars ? members[0] : null;
  const stat = (n, what) => `<div class="hmstat"><b>${n}</b><small>${what}</small></div>`;
  const row = (m) => {
    const pct = chars ? Math.round((100 * m.chars) / chars) : 0;
    return (
      `<div class="hmr"><div class="hmh">${avatarHtml(m, 28)}<div class="who">` +
      `<span>${esc(m.name)}${m.me ? ' (you)' : ''}</span><small>${fmtN(m.chars)} characters · ` +
      `${fmtDur(m.minutes)} · ${pct}% of the team</small></div>` +
      (m.me
        ? ''
        : `<button data-poke="${esc(m.email)}" data-name="${esc(m.name)}" ` +
          `title="Send a poke">Poke</button>`) +
      `</div><div class="hbar"><span style="width:${pct}%"></span></div>` +
      `${heatCells(m.days, r.since, r.today, mostEach, 8)}</div>`
    );
  };
  return modal((c, done) => {
    c.classList.add('wide');
    c.innerHTML =
      `<b>Contributions · ${esc(name)}</b>` +
      `<p class="mm">The last 26 weeks of writing in this team's projects. Every ` +
      `dot is a day; the brighter it is, the more was typed. The ringed dot is ` +
      `today.</p>` +
      `<div class="hmtop">${stat(fmtN(chars), 'characters typed')}` +
      `${stat(fmtDur(minutes), 'of typing')}` +
      `${stat(Object.keys(all).length, 'active days')}</div>` +
      heatCells(all, r.since, r.today, mostAll, 14) +
      `<div class="hmleg">Less <i data-l="0"></i><i data-l="1"></i>` +
      `<i data-l="2"></i><i data-l="3"></i><i data-l="4"></i> More</div>` +
      `<div class="sec">Members</div><div class="hmem">${members.map(row).join('')}</div>` +
      `<p class="mm">Only characters typed in this team's projects count. Deleted ` +
      `text is not subtracted, and pasted text counts too.` +
      (best ? ` Most typed so far: ${esc(best.name)}.` : '') +
      `</p><div class="row"><button class="primary" data-r="x">Close</button></div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    fillAvatars(c);
    c.querySelectorAll('.hm').forEach((h) => (h.scrollLeft = h.scrollWidth)); // the newest weeks
    c.querySelectorAll('[data-poke]').forEach(
      (b) => (b.onclick = () => doPoke(b.dataset.poke, b.dataset.name)),
    );
  });
}
