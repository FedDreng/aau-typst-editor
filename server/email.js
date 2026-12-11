/*
 * Email: reads the SMTP (or Resend) settings and sends the codes for
 * signing up and resetting a password.
 */

const fs = require('fs');
const path = require('path');

const { APP_DIR, DATA_DIR } = require('./config.js');
const { escHtml } = require('./util.js');

// ---- email verification for new accounts
let MAILCFG = null,
  MAILNOTE = '';
(function () {
  const HC = path.join(require('os').homedir(), '.aau-typst-editor');
  let cfg = null;
  if (process.env.RESEND_API_KEY && process.env.REQUIRE_VERIFY !== '0') {
    const from = process.env.MAIL_FROM || '';
    if (!/<?[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>?$/.test(from)) {
      MAILNOTE =
        'Email verification is OFF: RESEND_API_KEY is set, but MAIL_FROM is missing. ' +
        'Set MAIL_FROM to an address on a domain you verified in Resend, for example ' +
        'MAIL_FROM=AAU Typst Editor <noreply@typstaau.online>';
      return;
    }
    MAILCFG = {
      resend: {
        key: process.env.RESEND_API_KEY.trim(),
        tpl: process.env.RESEND_TEMPLATE || 'verificatin-code',
        v: (process.env.RESEND_CODE_VAR || 'VERIFICATION_CODE').trim(),
      },
      from,
    };
    MAILNOTE = 'Email verification is ON (codes are sent with Resend).';
    return;
  }
  if (process.env.SMTP_URL) cfg = { url: process.env.SMTP_URL, from: process.env.MAIL_FROM };
  else if (process.env.SMTP_HOST)
    cfg = {
      host: process.env.SMTP_HOST,
      port: +process.env.SMTP_PORT || 587,
      secure: process.env.SMTP_SECURE === '1' || +process.env.SMTP_PORT === 465,
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.MAIL_FROM,
    };
  else
    for (const f of [
      path.join(DATA_DIR, 'smtp.json'),
      path.join(APP_DIR, 'smtp.json'),
      path.join(HC, 'smtp.json'),
      path.join(DATA_DIR, 'smtp.json.txt'),
      path.join(APP_DIR, 'smtp.json.txt'),
    ]) {
      try {
        let t = fs
          .readFileSync(f, 'utf8')
          .replace(/^\uFEFF/, '')
          .replace(/[\u201c\u201d]/g, '"');
        cfg = JSON.parse(t);
        break;
      } catch {}
    }
  if (!cfg) {
    MAILNOTE =
      'Email verification is OFF (no SMTP settings found). New accounts are created ' +
      'without a confirmation code. See DEPLOY.md, "4. Email".';
    return;
  }
  if (process.env.REQUIRE_VERIFY === '0') {
    MAILNOTE = 'Email verification is switched off (REQUIRE_VERIFY=0).';
    return;
  }
  try {
    const nm = require('../vendor/libs.js').nodemailer;
    const TO = { connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 };
    const t =
      cfg.url === 'json:'
        ? nm.createTransport({ jsonTransport: true })
        : cfg.url
          ? nm.createTransport(cfg.url, TO)
          : nm.createTransport({
              host: cfg.host,
              port: cfg.port || 587,
              secure: !!cfg.secure,
              auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
              ...TO,
            });
    MAILCFG = {
      t,
      from: cfg.from || cfg.user || 'AAU Typst Editor <no-reply@localhost>',
      json: cfg.url === 'json:',
    };
    MAILNOTE = 'Email verification is ON (codes are sent by email).';
  } catch (e) {
    MAILNOTE = 'Email settings found but could not be used: ' + e.message;
  }
})();
async function resendSend(to, subject, c, name) {
  // same call as resend.emails.send() in the official Node SDK, made directly so no extra package
  // is needed
  const R = MAILCFG.resend;
  const r = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: 'Bearer ' + R.key,
      'Content-Type': 'application/json',
      'User-Agent': 'aau-typst-editor',
    },
    body: JSON.stringify(
      /^(none|off)$/i.test(R.tpl)
        ? // RESEND_TEMPLATE=none: send the plain built-in message instead of a published template
          {
            from: MAILCFG.from,
            to: [to],
            subject,
            text:
              `Hi ${name},\n\nYour confirmation code is ${c}\n\n` +
              `It works for 10 minutes. If you did not try to create an account, you can ` +
              `ignore this email.\n`,
            html:
              `<p>Hi ${escHtml(name)},</p><p>Your confirmation code is</p>` +
              `<p style="font-size:28px;letter-spacing:6px;font-weight:700">${c}</p>` +
              `<p>It works for 10 minutes. If you did not try to create an account, you ` +
              `can ignore this email.</p>`,
          }
        : {
            from: MAILCFG.from,
            to: [to],
            subject,
            template: { id: R.tpl, variables: { [R.v]: c } },
          },
    ),
  });
  let j = null;
  try {
    j = await r.json();
  } catch {}
  if (!r.ok) throw new Error('Resend: ' + ((j && (j.message || j.error)) || 'HTTP ' + r.status));
  return j;
}
const sendCode = async (email, name, c) => {
  if (MAILCFG.resend) return resendSend(email, 'Your AAU Typst Editor code: ' + c, c, name);
  const info = await MAILCFG.t.sendMail({
    from: MAILCFG.from,
    to: email,
    subject: 'Your AAU Typst Editor code: ' + c,
    text:
      `Hi ${name},\n\nYour confirmation code is ${c}\n\n` +
      `It works for 10 minutes. If you did not try to create an account, you can ` +
      `ignore this email.\n`,
    html:
      `<p>Hi ${escHtml(name)},</p><p>Your confirmation code is</p>` +
      `<p style="font-size:28px;letter-spacing:6px;font-weight:700">${c}</p>` +
      `<p>It works for 10 minutes. If you did not try to create an account, you ` +
      `can ignore this email.</p>`,
  });
  if (MAILCFG.json) console.log('[mail json] to', email, 'code', c);
  return info;
};

module.exports = { MAILCFG, MAILNOTE, sendCode };
