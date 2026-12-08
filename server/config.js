/*
 * Settings: everything that can be changed with environment variables
 * (PORT, DATA_DIR, ALLOWED_DOMAIN, ...), the folders data is kept in, and the
 * GitHub App settings (github-app.json). See DEPLOY.md for what each one does.
 */

const path = require('path');

// the folder the editor is installed in (server.js, the page, fonts, templates)
const APP_DIR = path.join(__dirname, '..');
const fs = require('fs');

// AAU Typst Editor server. Accounts, teams, projects (Yjs real-time sync), assets.
const PORT = process.env.PORT || 8001;
const HOST = process.env.HOST || process.env.BIND || '0.0.0.0';
const PROD = process.env.NODE_ENV === 'production';
const ALLOWED_ENV = new Set(
  String(process.env.ALLOWED_EMAILS || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter(Boolean),
);
const DOMAIN = (
  process.env.ALLOWED_DOMAIN === undefined ? 'student.aau.dk' : process.env.ALLOWED_DOMAIN
).toLowerCase();
const DIR = process.env.DATA_DIR || APP_DIR,
  DB = path.join(DIR, 'data.json'),
  UP = path.join(DIR, 'uploads');
const TH = path.join(DIR, 'thumbs'),
  AV = path.join(DIR, 'avatars');
const DOCS = path.join(DIR, 'docs'),
  BK = path.join(DIR, 'backups'),
  SV = path.join(DIR, 'surveys');
for (const x of [UP, TH, AV, DOCS, BK, SV]) fs.mkdirSync(x, { recursive: true, mode: 0o700 });
// ---- activity (for Wrapped and the team heatmap): per person, per project, per day: [characters typed, minutes with typing]
const STATS_TZ = process.env.STATS_TZ || 'Europe/Copenhagen';

// ---- who is calling (only trust X-Forwarded-For when the connection comes from a reverse proxy on this machine/network)
const TRUST_PROXY = process.env.TRUST_PROXY;
const ADMINS = (process.env.ADMIN_EMAILS || '')
  .toLowerCase()
  .split(/[\s,;]+/)
  .filter(Boolean);
/* ---- GitHub App (user-to-server authorization) ---- */
let GHF = {},
  GHNOTE = '';
{
  const tried = [];
  const HOMECFG = path.join(require('os').homedir(), '.aau-typst-editor');
  for (const f of [
    path.join(DIR, 'github-app.json'),
    path.join(APP_DIR, 'github-app.json'),
    path.join(HOMECFG, 'github-app.json'),
    path.join(DIR, 'github-app.json.txt'),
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
      GHF = JSON.parse(t.replace(/^\uFEFF/, '').replace(/[\u201C\u201D]/g, '"'));
      GHNOTE = 'Read ' + f;
      break;
    } catch (e) {
      GHNOTE =
        'Found ' +
        f +
        ' but it is not valid JSON (' +
        e.message +
        '). Check the quotes, commas and braces.';
      break;
    }
  }
  if (!GHNOTE) {
    let near = [];
    try {
      near = fs
        .readdirSync(APP_DIR)
        .filter((n) => /git|app|secret/i.test(n) && !/^server|^collab|^typst|\.html$/.test(n));
    } catch {}
    GHNOTE =
      'No github-app.json found. Looked in: ' +
      [...new Set(tried.filter((x) => !x.endsWith('.txt')))].join(', ') +
      '.' +
      (near.length
        ? ' Files in the server folder with similar names: ' +
          near.map((n) => '"' + n + '"').join(', ') +
          '.'
        : ' The server folder has no file with a similar name, so the file is probably in a different folder (for example from an older download). The server folder is ' +
          APP_DIR +
          '.');
  }
}
const GH = {
  slug: process.env.GITHUB_APP_SLUG || GHF.slug || '',
  clientId: process.env.GITHUB_CLIENT_ID || GHF.clientId || '',
  clientSecret: process.env.GITHUB_CLIENT_SECRET || GHF.clientSecret || '',
  publicUrl: String(process.env.PUBLIC_URL || GHF.publicUrl || 'http://localhost:' + PORT).replace(
    /\/+$/,
    '',
  ),
  web: String(process.env.GITHUB_WEB_URL || 'https://github.com').replace(/\/+$/, ''),
  api: String(process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, ''),
};
// people sometimes paste the whole address (https://github.com/apps/aau-typst) instead of just the name: keep only the name
{
  const raw = String(GH.slug || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .split(/[?#]/)[0],
    m = /\/apps\/([^\/]+)/.exec(raw);
  GH.slug = m ? m[1] : raw.split('/').filter(Boolean).pop() || '';
}
GH.clientId = String(GH.clientId || '').trim();
GH.clientSecret = String(GH.clientSecret || '').trim();
GH.configured = !!(GH.slug && GH.clientId && GH.clientSecret);
const GHMISSING = [
  ['slug', GH.slug],
  ['clientId', GH.clientId],
  ['clientSecret', GH.clientSecret],
]
  .filter((x) => !x[1])
  .map((x) => x[0]);
if (!GH.configured && GHMISSING.length < 3 && !/not valid JSON|No github-app/.test(GHNOTE))
  GHNOTE += '. Missing values: ' + GHMISSING.join(', ');

module.exports = {
  ADMINS,
  ALLOWED_ENV,
  APP_DIR,
  AV,
  BK,
  DB,
  DIR,
  DOCS,
  DOMAIN,
  GH,
  GHNOTE,
  HOST,
  PORT,
  PROD,
  STATS_TZ,
  SV,
  TH,
  TRUST_PROXY,
  UP,
};
