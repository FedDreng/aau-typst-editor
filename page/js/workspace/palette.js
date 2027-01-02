/*
 * The command palette (Ctrl/Cmd+K): jump to any project, file, task or view.
 * Also the cheat sheet of keyboard shortcuts.
 */

/* Everything here is a list of { t: name, sub: what it is, ic: icon, run() }, and maybe `k` (its
   keys) and `w` (the words to search in, when that is more than the name). */
function palCommands() {
  const c = WS_VIEWS.filter((v) => WS.visible().includes(v[0])).map(([id, t]) => ({
    t: 'Go to ' + t,
    sub: 'View',
    ic: id,
    k: wsKbd('Ctrl') + '+' + (WS_VIEWS.findIndex((x) => x[0] === id) + 1),
    run: () => WS.show(id),
  }));
  if (WS.canEdit())
    c.push(
      { t: 'New task', sub: 'Create', ic: 'task', run: () => wsNew('task') },
      { t: 'New note on the canvas', sub: 'Create', ic: 'note', run: () => wsNew('note') },
      { t: 'New event', sub: 'Create', ic: 'event', run: () => wsNew('ev') },
      { t: 'New milestone', sub: 'Create', ic: 'ms', run: () => wsNew('ms') },
      {
        t: 'New project',
        sub: 'Create',
        ic: 'docs',
        run: () => dact.newproj().catch((e) => toast(e.message)),
      },
    );
  c.push(
    {
      t: 'Start the stand-up',
      sub: 'Command',
      ic: 'play',
      run: () => WSU.open(),
      w: 'start the stand-up standup meeting daily slideshow today present',
    },
    {
      t: 'Calendar feed (subscribe in Google Calendar)',
      sub: 'Command',
      ic: 'rss',
      run: () => wsFeedDialog(),
    },
    { t: 'Keyboard shortcuts', sub: 'Command', ic: 'kbd', k: '?', run: () => wsKeys() },
    { t: 'Dashboard', sub: 'Command', ic: 'grid', run: () => homeLogo() },
    { t: 'All projects', sub: 'Command', ic: 'grid', run: () => showDash() },
    {
      t: 'Documentation',
      sub: 'Help',
      ic: 'docs',
      run: () => window.open('/docs', '_blank', 'noopener'),
    },
  );
  return c;
}

const palItems = () =>
  WSD.items().map((it) => {
    const col = it.k === 'task' && WSD.colOf(it),
      day = it.due || it.start;
    return {
      t: it.title || '(untitled)',
      sub: wsKindName(it.k) + (col ? ' · ' + col.n : '') + (day ? ' · ' + wsRel(day) : ''),
      ic: { task: 'task', ms: 'ms' }[it.k] || 'event',
      run: () => WS.openItem(it.id),
      w: `${it.title || ''} ${it.desc || ''} ${WSMT.words(it)}`,
    };
  });

// notes and to-do lists on the canvas, found by any of their text
function palCards() {
  const textOf = (c) => {
    if (c.type === 'text') return String(c.text || '');
    if (c.type !== 'todo') return '';
    const rows = WTD.rows(c).map((r) => r.t);
    return [c.label, ...rows].filter(Boolean).join('\n');
  };
  return WSD.cards()
    .map((c) => ({ c, text: textOf(c) }))
    .filter((x) => x.text)
    .map(({ c, text }) => ({
      t: text.split('\n')[0].slice(0, 80),
      sub: c.type === 'todo' ? 'To-do list on the canvas' : 'Note on the canvas',
      ic: c.type === 'todo' ? 'todo' : 'note',
      run: () => {
        WS.show('canvas');
        setTimeout(() => WCV.focusCard(c.id), 60);
      },
      w: text,
    }));
}

const palProjects = () =>
  (wsProjects() || []).map((r) => ({
    t: r.title || 'Untitled',
    sub: 'Project',
    ic: 'grid',
    run: () => openProject(r.code).catch((x) => toast(x.message)),
  }));

// What to show for `q`: everything with all its words in it, the names that start with it first.
function palSearch(q) {
  const cmds = palCommands(),
    items = palItems(),
    projs = palProjects();
  if (!q) return [...cmds.slice(0, 5), ...items.slice(0, 6), ...projs.slice(0, 4)];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean),
    all = [...cmds, ...items, ...palCards(), ...projs];
  const rank = (r) => {
    const name = r.t.toLowerCase();
    return name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2;
  };
  return all
    .filter((r) => {
      const text = ((r.w || r.t) + ' ' + r.sub).toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 40);
}

function wsPalette() {
  if (!WS.on || document.querySelector('.ws-pal')) return;
  const prev = document.activeElement;
  const o = document.createElement('div');
  o.className = 'ws-pal';
  o.innerHTML =
    '<div class="ws-palc" role="dialog" aria-modal="true" aria-label="Command palette">' +
    '<div class="ws-palin">' +
    wsIc('search', 18) +
    '<input type="text" placeholder="Search tasks, events, projects… or type a command" ' +
    'aria-label="Search" autocomplete="off" spellcheck="false"></div>' +
    '<div class="ws-pall" role="listbox"></div><div class="ws-palf"><span>' +
    '<kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span>' +
    '<span><kbd>Esc</kbd> close</span></div></div>';
  document.body.appendChild(o);
  const inp = o.querySelector('input'),
    list = o.querySelector('.ws-pall');
  let res = [],
    idx = 0;
  const draw = () => {
    list.innerHTML = res.length
      ? res
          .map(
            (r, i) =>
              `<button type="button" role="option" class="ws-pi${i === idx ? ' hl' : ''}" ` +
              `data-i="${i}">` +
              `${wsIc(r.ic, 17)}<span class="ws-pt">${esc(r.t)}</span><small>` +
              `${esc(r.sub)}</small>${r.k ? `<kbd>${esc(r.k)}</kbd>` : ''}</button>`,
          )
          .join('')
      : '<div class="ws-none" style="padding:18px">Nothing matches. Try another word.</div>';
    const h = list.querySelector('.hl');
    if (h) h.scrollIntoView({ block: 'nearest' });
  };
  const upd = () => {
    res = palSearch(inp.value.trim());
    idx = 0;
    draw();
  };
  const close = () => {
    document.removeEventListener('keydown', kd, true);
    o.remove();
    try {
      if (prev && prev.isConnected && prev.focus) prev.focus();
    } catch {}
  };
  const go = (r) => {
    close();
    if (r) setTimeout(() => r.run(), 0);
  };
  const kd = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      idx = Math.min(res.length - 1, idx + 1);
      draw();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      idx = Math.max(0, idx - 1);
      draw();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(res[idx]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', kd, true);
  inp.addEventListener('input', upd);
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (b) go(res[+b.dataset.i]);
  });
  list.addEventListener('pointermove', (e) => {
    const b = e.target.closest('[data-i]');
    if (b && +b.dataset.i !== idx) {
      idx = +b.dataset.i;
      list.querySelectorAll('.hl').forEach((x) => x.classList.remove('hl'));
      b.classList.add('hl');
    }
  });
  o.addEventListener('mousedown', (e) => {
    if (e.target === o) close();
  });
  upd();
  inp.focus();
}

/* ---------- cheat sheet ---------- */
function wsKeys() {
  const M = wsKbd,
    row = (k, t) =>
      `<div class="ws-kr"><span>${t}</span><span>` +
      k.map((x) => `<kbd>${esc(x)}</kbd>`).join('<i>or</i>') +
      `</span></div>`;
  wsDlg((c, done) => {
    c.innerHTML =
      `<b>Keyboard shortcuts</b><div class="ws-kg"><h5>Switch view</h5>` +
      WS_VIEWS.map(([id, t], i) =>
        row([M('Ctrl') + '+' + (i + 1), M('Alt') + '+' + (i + 1), String(i + 1)], t),
      ).join('') +
      row([M('Ctrl') + '+Tab', M('Ctrl') + '+Shift+Tab'], 'Next / previous view') +
      row(['Tab'], 'Next view, Projects included (when nothing is selected)') +
      row([M('Ctrl') + '+K'], 'Search and commands') +
      `<h5>Anywhere in the workspace</h5>` +
      `${row(['N'], 'New task, note, event or source')}` +
      row([M('Ctrl') + '+Z', M('Ctrl') + '+Shift+Z'], 'Undo / redo') +
      `${row(['?'], 'This list')}<h5>Canvas</h5>` +
      `${row(['V', 'H'], 'Select / hand tool')}` +
      row(['Space + drag', 'Scroll'], 'Move around') +
      row([M('Ctrl') + '+scroll', 'Pinch', '+ / -'], 'Zoom') +
      row(['F'], 'Zoom to fit (the selection, or everything)') +
      row(['N', 'T', 'L', 'G'], 'New note / text / link / group') +
      `${row(['B', 'C'], 'New board / column')}` +
      row(['I', 'D', 'K'], 'Add a picture / document / task') +
      row(['Double-click'], 'New note, or edit a card') +
      row(['Enter'], 'Edit or open the selected card') +
      row(
        [M('Ctrl') + '+C', M('Ctrl') + '+X', M('Ctrl') + '+V'],
        'Copy / cut / paste (also pictures, links, text)',
      ) +
      row([M('Ctrl') + '+D', M('Ctrl') + '+G'], 'Duplicate / group') +
      row(['Arrow keys'], 'Nudge (Shift: further)') +
      `${row(['Delete'], 'Delete the selection')}` +
      `${row(['Esc'], 'Clear the selection')}<h5>Calendar and Timeline</h5>` +
      `${row(['T'], 'Jump to today')}${row(['←', '→'], 'Previous / next')}` +
      `</div><p class="mm">Your browser keeps ${M('Ctrl')}+1–9 and ${M('Ctrl')}` +
      `+Tab for its own tabs, so a page often can’t see them (installed web apps ` +
      `usually can). ${M('Alt')}+number, the plain number keys and ${M('Ctrl')}` +
      `+K always work here.</p><div class="row">` +
      `<button class="primary" data-r="x">Close</button></div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
    c.querySelector('[data-r=x]').focus();
  }, 'ws-keysdlg');
}
