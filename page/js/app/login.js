/*
 * The login screen: which fields it shows while you log in, sign up, type the
 * emailed code or reset a password (authUi), and the "What do we store about
 * you?" note. Also two small helpers: team codes that stay hidden until clicked
 * (tcReveal), and whether Vim keys are on (vimOn). What the login buttons do is
 * in login-actions.js.
 */

let reg = false,
  awaitCode = false,
  forgot = 0; /* forgot: 0 no, 1 asking for email, 2 entering code and new password */
function authUi() {
  const f = forgot;
  $('aname').hidden = !reg || awaitCode || !!f;
  $('aemail').hidden = awaitCode || f === 2;
  $('ahint').hidden = awaitCode || f === 2;
  $('apw').hidden = awaitCode || f === 1;
  $('acode').hidden = !(awaitCode || f === 2);
  $('aresend').hidden = !(awaitCode || f === 2);
  $('apw').placeholder = f === 2 ? 'New password (at least 8 characters)' : 'Password';
  $('aforgot').hidden = reg || awaitCode || !!f;
  $('ago').textContent =
    f === 1
      ? 'Send code'
      : f === 2
        ? 'Set new password'
        : awaitCode
          ? 'Confirm'
          : reg
            ? 'Create account'
            : 'Log in';
  $('atitle').textContent =
    f === 1
      ? 'Enter your school email and we will send a code'
      : f === 2
        ? 'Enter the code we emailed to ' + $('aemail').value.trim() + ' and choose a new password'
        : awaitCode
          ? 'We sent a 6-digit code to ' + $('aemail').value.trim() + '. Enter it to finish.'
          : reg
            ? 'Create an account with your school email'
            : 'Log in with your school email';
  $('aswitch').textContent =
    awaitCode || f ? 'Back' : reg ? 'Have an account? Log in' : 'No account? Create one';
  $('aerr').textContent = '';
}
function tcReveal(code) {
  return (
    '<span class="tcreveal" role="button" tabindex="0" data-code="' +
    esc(code) +
    '" title="Show the team code">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>Show code</span>'
  );
}
function tcShow(el) {
  if (el && el.classList.contains('tcreveal') && !el.classList.contains('on')) {
    el.textContent = el.dataset.code;
    el.classList.add('on');
    el.removeAttribute('title');
    return true;
  }
  return false;
}
document.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest && e.target.closest('.tcreveal');
    if (tcShow(el)) e.stopPropagation();
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    e.target.classList &&
    e.target.classList.contains('tcreveal') &&
    tcShow(e.target)
  )
    e.preventDefault();
});
function vimOn() {
  return store.get('aau:vim') === 'on';
}
$('aprivacy').onclick = () =>
  modal((c, done) => {
    c.innerHTML = `<b>What we store about you</b>
  <p class="mm"><strong>Your account:</strong> your student email address, the name you choose
    (shown to the people you work with), and your password in scrambled form (a salted hash, so
    nobody can read it).</p>
  <p class="mm"><strong>Your work:</strong> your projects, files, comments and chat messages, so you
    and the people you share them with can use them.</p>
  <p class="mm"><strong>If you connect GitHub:</strong> the access that GitHub gives this site, so
    it can push and pull for you. You can disconnect at any time.</p>
  <p class="mm"><strong>Your activity:</strong> how many characters you type, for how many
    minutes, and for how many minutes you read without typing, per project and per day, plus the
    language and packages of those projects. It is used for your own Wrapped and for the
    contribution chart and Stats your teammates can see (characters and minutes of typing per day,
    only in your shared team projects; never your reading time). Pokes show your name to a
    teammate, and you can turn them off in Settings.</p>
  <p class="mm"><strong>Emails:</strong> the 6-digit codes are sent by an email service, so your
    address is passed to it for that purpose only.</p>
  <p class="mm"><strong>What we do not do:</strong> no advertising, no tracking tools, nothing is
    loaded from other websites, and nothing is sold or shared.</p>
  <p class="mm">This is an unofficial student project run by a student, not by Aalborg University.
    The person who runs this site can see the list of accounts and can make backups of all data. To
    have your account and data deleted, ask the person who runs the site.</p>
  <div class="row"><button class="primary" data-r="x">Close</button></div>`;
    c.querySelector('[data-r=x]').onclick = () => done(null);
  });
