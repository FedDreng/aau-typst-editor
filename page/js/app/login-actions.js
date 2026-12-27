/*
 * What the login buttons do (log in, sign up, send a new code, forgot password),
 * the notice that this is an unofficial student project, and logging out.
 */

let discOpen = false;
function discNotice() {
  return new Promise((res) => {
    if (discOpen) return res();
    discOpen = true;
    const o = document.createElement('div');
    o.className = 'modal disc';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    const c = document.createElement('div');
    c.className = 'card';
    o.appendChild(c);
    c.innerHTML =
      '<b>Before you continue</b>' +
      '<p class="mm">This is an unofficial student project. It is <b>not affiliated ' +
      'with, endorsed by or run by Aalborg University (AAU)</b>. It is also <b>not ' +
      'affiliated with Typst (the Typst company)</b> or its official web app. Typst ' +
      'is the open-source typesetting system this editor is built around. Please ' +
      'do not use a password you use anywhere else, and keep a copy of your important ' +
      'work.</p><label><input type="checkbox" id="discck">' +
      '<span>I have read this and understand that this project is not affiliated ' +
      'with AAU or with Typst.</span></label><div class="row">' +
      '<button class="primary" id="discok" disabled>Continue</button></div>';
    document.body.appendChild(o);
    const ck = c.querySelector('#discck'),
      ok = c.querySelector('#discok');
    ck.addEventListener('change', () => {
      ok.disabled = !ck.checked;
    });
    const kd = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
      } else if (e.key === 'Tab') {
        const f = [ck, ok].filter((x) => !x.disabled);
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    };
    document.addEventListener('keydown', kd, true);
    ok.onclick = () => {
      if (!ck.checked) return;
      document.removeEventListener('keydown', kd, true);
      o.remove();
      discOpen = false;
      res();
    };
    ck.focus();
  });
}
$('aswitch').onclick = () => {
  if (forgot) forgot = 0;
  else if (awaitCode) awaitCode = false;
  else reg = !reg;
  authUi();
};
$('aforgot').onclick = () => {
  forgot = 1;
  authUi();
};
$('aresend').onclick = async () => {
  try {
    if (forgot) await api('POST', 'reset', { email: $('aemail').value });
    else
      await api('POST', 'register', {
        email: $('aemail').value,
        password: $('apw').value,
        name: $('aname').value,
      });
    $('aerr').textContent = 'A new code is on its way.';
  } catch (e) {
    $('aerr').textContent = e.message;
  }
};
$('ago').onclick = async () => {
  try {
    let r;
    if (forgot === 1) {
      await api('POST', 'reset', { email: $('aemail').value });
      forgot = 2;
      authUi();
      $('apw').value = '';
      $('acode').value = '';
      $('acode').focus();
      return;
    }
    if (forgot === 2)
      r = await api('POST', 'reset/confirm', {
        email: $('aemail').value,
        code: $('acode').value,
        password: $('apw').value,
      });
    else if (awaitCode)
      r = await api('POST', 'verify', { email: $('aemail').value, code: $('acode').value });
    else {
      r = await api('POST', reg ? 'register' : 'login', {
        email: $('aemail').value,
        password: $('apw').value,
        name: $('aname').value,
      });
      if (r.verify) {
        awaitCode = true;
        authUi();
        $('acode').value = '';
        $('acode').focus();
        return;
      }
    }
    awaitCode = false;
    forgot = 0;
    reg = false;
    authUi();
    token = r.token;
    store.set('aau:token', token);
    // (the answer to logging in is only a part of what /api/me tells)
    start(await api('GET', 'me').catch(() => r));
  } catch (e) {
    $('aerr').textContent = e.message;
  }
};
$('acode').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('ago').click();
});
$('apw').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('ago').click();
});
function logout() {
  const t0 = token;
  if (t0)
    fetch('/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t0 } }).catch(
      () => {},
    );
  token = null;
  store.set('aau:token', '');
  teardown();
  paReset();
  pvcClear(); // the previews and pictures kept in this browser
  forgetPlace();
  homeOn = false;
  homeData = null;
  homePick = homeMonth = '';
  homeUpdOpen = false;
  me = null;
  $('acct').style.display = 'none';
  $('acctmenu').hidden = true;
  $('auth').style.display = 'flex';
  discNotice();
}
