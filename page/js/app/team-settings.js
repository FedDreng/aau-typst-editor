/*
 * The Team settings window: the name and picture of a team, inviting and
 * removing people, and leaving or deleting it.
 */

// `t`: the team, as the server gives it (`t.owner` is true if it is yours). `note`: what to say
// under the invite box.
function teamSettingsHtml(t, note) {
  const own = t.owner,
    // (your teams are not loaded yet when a link opened a project directly)
    listed = !!dd && dd.teams.some((x) => x.code === t.code),
    folder = listed && teamFolderOf(t.code);
  const member = (m) =>
    `<div class="prs">${avatarHtml(m, 32)}<div class="who"><span>${esc(m.name)}</span>` +
    `<small>${esc(m.email)}</small></div>` +
    (m.email !== (me && me.email)
      ? `<button data-poke="${esc(m.email)}" data-name="${esc(m.name)}" title="Send a poke">` +
        `Poke</button>`
      : '') +
    (m.isOwner ? '<span class="badge">Owner</span>' : '') +
    (own && !m.isOwner
      ? `<button data-own="${esc(m.email)}" ` +
        `title="Make this person the owner">Make owner</button>` +
        `<button data-rm="${esc(m.email)}" title="Remove from team">${IC.x}</button>`
      : '') +
    `</div>`;
  const invited = (email) =>
    `<div class="prs"><div class="who"><span>${esc(email)}</span>` +
    `<small>Invitation sent</small></div>` +
    `<button data-cx="${esc(email)}" title="Cancel invitation">${IC.x}</button></div>`;
  return (
    `<b>Team settings</b>` +
    `<div class="sec">Picture and name</div><div class="tpic">${teamAvatarHtml(t, 72)}` +
    `<div style="flex:1;min-width:0">` +
    (own
      ? `<div class="invite"><input type="text" id="tnm" value="${esc(t.name)}" maxlength="60" ` +
        `autocomplete="off" spellcheck="false">` +
        `<button class="primary" data-r="rn">Save name</button></div>` +
        `<div style="margin-top:8px"><button data-r="pic">Change picture</button>` +
        `${t.av ? '<button data-r="rmpic">Remove picture</button>' : ''}</div>`
      : `<b>${esc(t.name)}</b>` +
        `<p class="mm">Only the team owner can change the name and picture.</p>`) +
    `</div></div>` +
    `<div class="sec">Invite people</div><div class="invite">` +
    `<input type="text" id="iem" placeholder="name@student.aau.dk" autocomplete="off" ` +
    `spellcheck="false"><button class="primary" data-r="inv">Invite</button></div>` +
    `<p class="mm" id="imsg">` +
    esc(
      note ||
        'They get the invitation on their Dashboard and join when they accept it. No ' +
          'email is sent, so let them know.',
    ) +
    `</p>` +
    `<div class="sec">Members (${t.members.length})</div>` +
    `<div class="ppl">${t.members.map(member).join('')}</div>` +
    (t.pending.length
      ? `<div class="sec">Waiting for an answer</div>` +
        `<div class="ppl">${t.pending.map(invited).join('')}</div>`
      : '') +
    (listed
      ? `<div class="sec">Folder in your side bar</div><p class="mm">` +
        `${folder ? `In <b>${esc(folder.name)}</b>` : 'In no folder'} (only you see this) · ` +
        `<button class="link" data-r="folder">Change…</button></p>`
      : '') +
    `<p class="mm">Everyone in the team can open and edit all of the team's projects.</p>` +
    `<p class="mm">Whoever has the team code can join: ${tcReveal(t.join)}` +
    `${own ? ' · <button class="link" data-r="code">New team code…</button>' : ''}</p>` +
    `<div class="row">` +
    (own
      ? '<button class="danger" data-r="del">Delete team</button>'
      : '<button class="danger" data-r="leave">Leave team</button>') +
    `<span style="flex:1"></span>` +
    `<button class="primary" data-r="x">Done</button></div>`
  );
}

// Asks for a picture and makes it the team's. False when no picture was chosen.
async function setTeamPicture(code, file) {
  let b;
  try {
    b = file && (await cropAvatar(file));
  } catch {
    throw new Error('That file could not be read as a picture');
  }
  if (!b) return false;
  await api('POST', 'teamavatar/' + code, await b.arrayBuffer(), 'bin-up');
  return true;
}

// Asks what should happen to the projects, and for the team's name. True if you went through with
// it, and `gone()` runs once it is deleted.
async function deleteTeam(t, gone) {
  let n = 0;
  try {
    n = ((await api('GET', 'dash?team=' + encodeURIComponent(t.code))).docs || []).length;
  } catch {}
  const s = n === 1 ? '' : 's';
  let projects = 'keep';
  if (n)
    projects = await askChoice(
      'Delete "' + t.name + '"?',
      `The team has ${n} project${s}. What should happen to ${n === 1 ? 'it' : 'them'}?`,
      [
        {
          v: 'keep',
          t: 'Delete the team, keep the projects',
          d: 'Each project moves to the personal projects of the person who created it',
          primary: true,
        },
        {
          v: 'delete',
          t: 'Delete the team and ' + (n === 1 ? 'its project' : 'all ' + n + ' projects'),
          d: 'Whoever created a project can restore it from their own trash for 30 days',
        },
      ],
    );
  if (projects === null) return;
  const sure = await askType(
    'Type the team name to delete it',
    (projects === 'delete'
      ? `The team and its ${n} project${s} disappear for every member. `
      : 'The team is removed and its members lose access to it. ') +
      'Its canvas, tasks and calendar are deleted for good.',
    t.name,
    { ok: 'Delete team' },
  );
  if (!sure) return;
  try {
    await api('DELETE', 'team/' + t.code + '?projects=' + projects);
    await gone();
    toast('Team deleted');
  } catch (x) {
    toast(x.message);
  }
}
async function leaveTeam(t, gone) {
  const sure = await askConfirm(
    'Leave "' + t.name + '"?',
    'You can rejoin later with the team code.',
    { ok: 'Leave', danger: true },
  );
  if (!sure) return;
  try {
    await api('POST', 'team/' + t.code + '/leave', {});
    await gone();
  } catch (x) {
    toast(x.message);
  }
}

// `focusInvite`: start in the invite box
async function openTeamSettings(tc, focusInvite) {
  const load = async () => (await api('GET', 'dash?team=' + encodeURIComponent(tc))).team;
  let t = await load();
  return modal((c, done) => {
    c.classList.add('wide');
    let busy = false,
      note = '';
    // Does something and shows the team again, as it is then. One thing at a time.
    const run = (fn) => async (b) => {
      if (busy) return;
      busy = true;
      try {
        await fn(b);
        t = await load();
        paint();
        loadDash(true);
      } catch (x) {
        c.querySelector('#imsg').textContent = x.message;
        toast(x.message);
      }
      busy = false;
    };
    const invite = run(async () => {
      const email = c.querySelector('#iem').value.trim();
      if (!email) return;
      await api('POST', 'team/' + tc + '/invite', { email });
      note = 'Invited ' + email.toLowerCase() + '.';
    });
    const uninvite = run((b) =>
      api('DELETE', 'team/' + tc + '/invite?email=' + encodeURIComponent(b.dataset.cx)),
    );
    const remove = run(async ({ dataset: { rm: email } }) => {
      const sure = await askConfirm(
        'Remove ' + email + '?',
        'They lose access to every project in this team, and can only come back when somebody ' +
          'invites them.',
        { ok: 'Remove', danger: true },
      );
      if (sure) await api('POST', 'team/' + tc + '/remove', { email });
    });
    const makeOwner = run(async ({ dataset: { own: email } }) => {
      const sure = await askConfirm(
        'Make ' + email + ' the owner?',
        'They get the right to rename the team, change its picture and remove members. ' +
          'You stay in the team as a member.',
        { ok: 'Make owner' },
      );
      if (sure) await api('POST', 'team/' + tc + '/owner', { email });
    });
    const newCode = run(async () => {
      const sure = await askConfirm(
        'Make a new team code?',
        'Nobody can join with the old one any more. Everyone who is in the team stays in it.',
        { ok: 'New team code' },
      );
      if (!sure) return;
      await api('POST', 'team/' + tc + '/code', {});
      toast('The team has a new code. The old one no longer works.');
    });
    const rename = run(async () => {
      const name = c.querySelector('#tnm').value.trim();
      if (!name || name === t.name) return;
      await api('PUT', 'team/' + tc, { name });
      note = 'Team renamed.';
    });
    const setFolder = run(() => askTeamFolder(tc));
    const pickPicture = () => {
      const f = document.createElement('input');
      f.type = 'file';
      f.accept = 'image/*';
      f.onchange = run(async () => {
        if (await setTeamPicture(tc, f.files[0])) note = 'Picture updated.';
      });
      f.click();
    };
    const removePicture = run(async () => {
      await api('DELETE', 'teamavatar/' + tc);
      note = 'Picture removed.';
    });
    // the team is gone, or you are out of it: back to your own projects
    const gone = async () => {
      done(true);
      setScope('');
      await loadDash();
    };

    const click = (sel, fn) =>
      c.querySelectorAll(sel).forEach((b) => (b.onclick = () => fn(b)));
    const enter = (sel, fn) =>
      c.querySelectorAll(sel).forEach((input) =>
        input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          fn();
        }),
      );
    function paint() {
      c.innerHTML = teamSettingsHtml(t, note);
      click('[data-r=x]', () => done(true));
      click('[data-r=inv]', invite);
      enter('#iem', invite);
      click('[data-cx]', uninvite);
      click('[data-rm]', remove);
      click('[data-own]', makeOwner);
      click('[data-poke]', (b) => doPoke(b.dataset.poke, b.dataset.name));
      click('[data-r=code]', newCode);
      click('[data-r=folder]', setFolder);
      click('[data-r=rn]', rename);
      enter('#tnm', rename);
      click('[data-r=pic]', pickPicture);
      click('[data-r=rmpic]', removePicture);
      click('[data-r=del]', () => deleteTeam(t, gone));
      click('[data-r=leave]', () => leaveTeam(t, gone));
      fillAvatars(c);
      if (focusInvite) {
        focusInvite = false;
        c.querySelector('#iem').focus();
      }
    }
    paint();
  });
}
