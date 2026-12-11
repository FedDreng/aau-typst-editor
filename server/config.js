/*
 * Settings: everything that can be changed with environment variables
 * (PORT, DATA_DIR, ALLOWED_DOMAIN, ...), the folders data is kept in, and the
 * GitHub App settings (github-app.json). See DEPLOY.md for what each one does.
 */

const fs = require('fs');
const path = require('path');

// ---- the web server
const PORT = process.env.PORT || 8001;
const HOST = process.env.HOST || process.env.BIND || '0.0.0.0';
const PROD = process.env.NODE_ENV === 'production';
// only trust X-Forwarded-For when the connection comes from a reverse proxy on this machine/network
const TRUST_PROXY = process.env.TRUST_PROXY;

// ---- who may sign up, and who is an administrator
// sign-up is open to addresses at this domain ('' means any domain)
const ALLOWED_DOMAIN = (
  process.env.ALLOWED_DOMAIN === undefined ? 'student.aau.dk' : process.env.ALLOWED_DOMAIN
).toLowerCase();
// and to these extra addresses
const ALLOWED_EMAILS = new Set(
  String(process.env.ALLOWED_EMAILS || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter(Boolean),
);
const ADMINS = (process.env.ADMIN_EMAILS || '')
  .toLowerCase()
  .split(/[\s,;]+/)
  .filter(Boolean);

// ---- folders
// the folder the editor is installed in (server.js, the page, fonts, templates)
const APP_DIR = path.join(__dirname, '..');
// everything people make is kept in DATA_DIR (by default the install folder itself); DEPLOY.md
// lists what is in it
const DATA_DIR = process.env.DATA_DIR || APP_DIR;
const DATA_FILE = path.join(DATA_DIR, 'data.json'); // accounts, teams, the project list, comments, chat
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads'); // files uploaded to projects
const THUMBS_DIR = path.join(DATA_DIR, 'thumbs'); // project thumbnails for the dashboard
const AVATARS_DIR = path.join(DATA_DIR, 'avatars'); // profile and team pictures
const DOCS_DIR = path.join(DATA_DIR, 'docs'); // the live text of each project (one .ystate file each)
const BACKUPS_DIR = path.join(DATA_DIR, 'backups'); // the daily copies of data.json and docs/
const SURVEYS_DIR = path.join(DATA_DIR, 'surveys'); // survey answers, one file per survey
for (const x of [UPLOADS_DIR, THUMBS_DIR, AVATARS_DIR, DOCS_DIR, BACKUPS_DIR, SURVEYS_DIR])
  fs.mkdirSync(x, { recursive: true, mode: 0o700 });

// ---- the time zone in which the daily typing statistics (Wrapped, the team heatmap) are cut
const STATS_TZ = process.env.STATS_TZ || 'Europe/Copenhagen';

// ---- the GitHub App (for pushing to and pulling from GitHub): read from github-app.json, or from
// environment variables
let appJson = {},
  GITHUB_APP_NOTE = '';
{
  const tried = [];
  const HOMECFG = path.join(require('os').homedir(), '.aau-typst-editor');
  for (const f of [
    path.join(DATA_DIR, 'github-app.json'),
    path.join(APP_DIR, 'github-app.json'),
    path.join(HOMECFG, 'github-app.json'),
    path.join(DATA_DIR, 'github-app.json.txt'),
    path.join(APP_DIR, 'github-app.json.txt'),
  ]) {
    tried.push(f);
    let t;
    try {
      t = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    try {
      appJson = JSON.parse(t.replace(/^\uFEFF/, '').replace(/[\u201C\u201D]/g, '"'));
      GITHUB_APP_NOTE = 'Read ' + f;
      break;
    } catch (e) {
      GITHUB_APP_NOTE =
        'Found ' +
        f +
        ' but it is not valid JSON (' +
        e.message +
        '). Check the quotes, commas and braces.';
      break;
    }
  }
  if (!GITHUB_APP_NOTE) {
    let near = [];
    try {
      near = fs
        .readdirSync(APP_DIR)
        .filter((n) => /git|app|secret/i.test(n) && !/^server|^collab|^typst|\.html$/.test(n));
    } catch {}
    GITHUB_APP_NOTE =
      'No github-app.json found. Looked in: ' +
      [...new Set(tried.filter((x) => !x.endsWith('.txt')))].join(', ') +
      '.' +
      (near.length
        ? ' Files in the server folder with similar names: ' +
          near.map((n) => '"' + n + '"').join(', ') +
          '.'
        : ' The server folder has no file with a similar name, so the file is probably ' +
          'in a different folder (for example from an older download). The server folder ' +
          'is ' +
          APP_DIR +
          '.');
  }
}
const GITHUB = {
  slug: process.env.GITHUB_APP_SLUG || appJson.slug || '',
  clientId: process.env.GITHUB_CLIENT_ID || appJson.clientId || '',
  clientSecret: process.env.GITHUB_CLIENT_SECRET || appJson.clientSecret || '',
  publicUrl: String(
    process.env.PUBLIC_URL || appJson.publicUrl || 'http://localhost:' + PORT,
  ).replace(/\/+$/, ''),
  web: String(process.env.GITHUB_WEB_URL || 'https://github.com').replace(/\/+$/, ''),
  api: String(process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, ''),
};
// people sometimes paste the whole address (https://github.com/apps/aau-typst) instead of just the
// name: keep only the name
{
  const raw = String(GITHUB.slug || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .split(/[?#]/)[0],
    m = /\/apps\/([^\/]+)/.exec(raw);
  GITHUB.slug = m ? m[1] : raw.split('/').filter(Boolean).pop() || '';
}
GITHUB.clientId = String(GITHUB.clientId || '').trim();
GITHUB.clientSecret = String(GITHUB.clientSecret || '').trim();
GITHUB.configured = !!(GITHUB.slug && GITHUB.clientId && GITHUB.clientSecret);
const missing = [
  ['slug', GITHUB.slug],
  ['clientId', GITHUB.clientId],
  ['clientSecret', GITHUB.clientSecret],
]
  .filter((x) => !x[1])
  .map((x) => x[0]);
if (
  !GITHUB.configured &&
  missing.length < 3 &&
  !/not valid JSON|No github-app/.test(GITHUB_APP_NOTE)
)
  GITHUB_APP_NOTE += '. Missing values: ' + missing.join(', ');

module.exports = {
  ADMINS,
  ALLOWED_DOMAIN,
  ALLOWED_EMAILS,
  APP_DIR,
  AVATARS_DIR,
  BACKUPS_DIR,
  DATA_DIR,
  DATA_FILE,
  DOCS_DIR,
  GITHUB,
  GITHUB_APP_NOTE,
  HOST,
  PORT,
  PROD,
  STATS_TZ,
  SURVEYS_DIR,
  THUMBS_DIR,
  TRUST_PROXY,
  UPLOADS_DIR,
};
