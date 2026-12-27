/*
 * The trash: the deleted projects of a team, or your own, which can be put
 * back for 30 days. The button with the bin above the projects opens it.
 */

const trashBtnHtml = () =>
  dd.trash
    ? `<button class="trashb" data-d="trash" title="Trash" aria-label="Trash (${dd.trash})">` +
      `${wsIc('trash', 17)}${dd.trash}</button>`
    : '';

const daysText = (n) => n + (n === 1 ? ' day' : ' days') + ' left';

async function openTrash() {
  const q = scope ? '?team=' + scope : '',
    list = await api('GET', 'trash' + q);
  await modal((c, done) => {
    c.classList.add('trash');
    const paint = () => {
      c.innerHTML =
        '<b>Trash</b><p class="mm">Deleted projects stay here for 30 days. ' +
        'A restored project keeps its links.</p><div class="trl">' +
        (list
          .map(
            (d) =>
              `<div class="inb" data-id="${d.id}"><div class="who"><b>${esc(d.title)}</b><small>` +
              `Deleted ${d.by ? 'by ' + esc(d.by) + ' ' : ''}` +
              `${new Date(d.at).toLocaleDateString()} · ${daysText(d.days)}</small></div>` +
              `<button data-r="back">Restore</button>` +
              `<button data-r="rm">Delete for good</button></div>`,
          )
          .join('') || '<p class="mm">The trash is empty.</p>') +
        '</div><div class="row">' +
        (list.length > 1 ? '<button class="danger" data-r="all">Delete all…</button>' : '') +
        '<span style="flex:1"></span><button data-r="x">Close</button></div>';
    };
    const deleteAll = async (b) => {
      const sure = await askConfirm(
        `Delete all ${list.length} projects for good?`,
        'Their files, history and survey answers are deleted for everyone' +
          `${scope ? ' in the team' : ''}. This cannot be undone.`,
        { ok: 'Delete all', danger: true },
      );
      if (!sure) return;
      b.disabled = true;
      try {
        await api('DELETE', 'trash', { ids: list.map((d) => d.id) });
        done(null);
        toast('The trash is empty');
        loadDash(true);
      } catch (x) {
        b.disabled = false;
        toast(x.message);
      }
    };
    paint();
    c.querySelector('[data-r=x]').focus();
    c.onclick = async (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === 'x') return done(null);
      if (b.dataset.r === 'all') return deleteAll(b);
      const id = b.closest('[data-id]').dataset.id,
        d = list.find((x) => x.id === id),
        back = b.dataset.r === 'back';
      if (
        !back &&
        !(await askConfirm(
          'Delete "' + d.title + '" for good?',
          'Its files, history and survey answers are deleted for everyone. This cannot be undone.',
          { ok: 'Delete for good', danger: true },
        ))
      )
        return;
      b.disabled = true;
      try {
        await api(back ? 'POST' : 'DELETE', 'trash/' + id + (back ? '/restore' : ''), {});
        list.splice(list.indexOf(d), 1);
        paint();
        c.querySelector('[data-r=x]').focus();
        if (back) toast('"' + d.title + '" is back');
        loadDash(true);
      } catch (x) {
        b.disabled = false;
        toast(x.message);
      }
    };
  });
}

// somebody deleted the project that is open here
function projectGone() {
  // (a moment later: this comes from the connection that showDash closes)
  setTimeout(() => {
    showDash();
    toast('This project was deleted. It can be restored from the trash for 30 days.');
  });
}
