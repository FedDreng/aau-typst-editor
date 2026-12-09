/*
 * /api/asset/...: the files inside a project (upload, download, rename,
 * delete).
 */

const fs = require('fs');
const path = require('path');

const { UPLOADS_DIR } = require('../config.js');
const { limited, send } = require('../util.js');
const { writeAtomic } = require('../store.js');
const { streamPlain } = require('../static.js');
const { dirSize, findDoc, PROJECT_QUOTA, safeJoin, safeRel } = require('../projects.js');
const { trackUpload } = require('../accounts.js');

async function assetRoute({ req, res, raw, parts, key, m, me }) {
  const [d, edit] = findDoc(key, req, me);
  if (!d) return send(res, 404, { error: 'Project not found' });
  let name = '';
  try {
    name = decodeURIComponent(parts[4] || '');
  } catch {}
  if (
    parts.length > 5 ||
    !safeRel(name) ||
    !/^[\w\- .]+(\/[\w\- .]+)*\.(png|jpe?g|gif|svg|webp|pdf|csv|json|txt|bib|yml|yaml)$/i.test(
      name,
    ) ||
    name.length > 120
  )
    return send(res, 400, { error: 'Unsupported file name or type' });
  const f = safeJoin(path.join(UPLOADS_DIR, d.id), name);
  if (!f) return send(res, 400, { error: 'Unsupported file name or type' });
  if (m === 'GET') return streamPlain(req, res, f, 'application/octet-stream', 'private, no-cache');
  if (!edit) return send(res, 403, { error: 'View-only code' });
  if (m === 'POST') {
    if (limited('up:' + me.email, 300, 3600e3))
      return send(res, 429, { error: 'Too many uploads. Try again later.' });
    if (!raw || !raw.length) return send(res, 400, { error: 'The file is empty' });
    let used = 0;
    try {
      used = dirSize(path.join(UPLOADS_DIR, d.id));
    } catch {}
    let prev = 0;
    try {
      prev = fs.statSync(f).size;
    } catch {}
    if (used - prev + raw.length > PROJECT_QUOTA)
      return send(res, 413, {
        error:
          'This project is over its storage limit (' +
          PROJECT_QUOTA / 1e6 +
          ' MB). Delete some files first.',
      });
    await fs.promises.mkdir(path.dirname(f), { recursive: true, mode: 0o700 });
    await writeAtomic(f, raw);
    try {
      trackUpload(me, raw.length, key);
    } catch (e) {
      console.error('upload alert', e.message);
    }
    return send(res, 200, { ok: true, size: raw.length });
  }
  if (m === 'DELETE') {
    fs.rm(f, { force: true }, () => send(res, 200, { ok: true }));
    return;
  }

  return send(res, 404, { error: 'Not found' });
}

module.exports = { assetRoute };
