/*
 * The trash: the deleted projects of a team, or your own, which can be put
 * back for 30 days. A small button under the projects opens it.
 */

const trashBtnHtml = () =>
  dd.trash ? `<button class="link trashb" data-d="trash">Trash (${dd.trash})</button>` : '';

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
        '</div><div class="row"><button data-r="x">Close</button></div>';
    };
    paint();
    c.querySelector('[data-r=x]').focus();
    c.onclick = async (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === 'x') return done(null);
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
