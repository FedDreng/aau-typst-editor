/*
 * New codes for a project (Project settings), so that links shared before stop working, and what
 * happens in the other pages that have the project open.
 */

async function newCodes() {
  const code = proj && proj.code;
  const v = await askChoice(
    'Make new codes?',
    'The old links stop working at once for everyone outside ' +
      (proj.team ? 'the team' : 'your account') +
      ', also if they have the project open now. ' +
      (proj.team ? 'Your team notices nothing.' : 'You notice nothing.'),
    [
      {
        v: 'edit',
        t: 'New edit code',
        d: 'Nobody can edit with the old one. Supervisor and view-only links keep working.',
        primary: true,
      },
      {
        v: 'all',
        t: 'All new codes',
        d: 'Shuts everyone outside out completely. Send your supervisor the new link after.',
      },
    ],
  );
  if (!v || !proj || proj.code !== code) return;
  try {
    codesPut(await api('POST', 'doc/' + code + '/codes', { all: v === 'all' }));
    toast(
      v === 'all'
        ? 'All links have new codes. The old ones no longer work.'
        : 'The project has a new edit code. The old one no longer works.',
    );
  } catch (x) {
    toast(x.message);
  }
}

// Takes over the new codes (`m`: the project from the server) without opening the project again.
function codesPut(m) {
  if (!proj || proj.id !== m.id) return;
  const was = proj.code;
  Object.assign(proj, { code: m.code, supCode: m.supCode, viewCode: m.viewCode, old: m.old });
  if (was !== m.code) {
    // the preview shown is still this project's (it is remembered by code and file)
    const now = (k) => (k.startsWith(was + '/') ? m.code + k.slice(was.length) : k);
    pvShown = now(pvShown || '');
    pvIncr.pk = now(pvIncr.pk);
    history.replaceState(history.state, '', '#' + m.code);
    store.set('aau:last', m.code);
    wsRecentAdd();
  }
  render(true);
}

// someone else in the project made new codes
async function codesRefresh() {
  if (!proj || proj.ws) return;
  try {
    codesPut(await api('GET', 'doc/' + proj.code));
  } catch {}
}

// the link this page was opened with no longer works, or you are no longer in the team
function codesLost() {
  // (a moment later: this comes from the connection that showDash closes)
  setTimeout(() => {
    showDash();
    toast('You can no longer open this with your link. Ask the people in it for a new one.');
  });
}
