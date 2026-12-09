/*
 * Backups: a copy of the data every day (the newest 14 are kept), and the
 * full backup an admin can download as one .tar.gz.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const { BACKUPS_DIR, DATA_DIR, DOCS_DIR, SURVEYS_DIR } = require('./config.js');
const { logErr } = require('./util.js');
const { bkDirs, bkLegacy, db, flush } = require('./store.js');

async function dailyBackup() {
  try {
    const day = new Date().toISOString().slice(0, 10),
      dir = path.join(BACKUPS_DIR, day);
    if (fs.existsSync(dir)) return;
    await flush();
    const tmp = dir + '.partial';
    await fs.promises.rm(tmp, { recursive: true, force: true });
    await fs.promises.mkdir(path.join(tmp, 'docs'), { recursive: true, mode: 0o700 });
    await fs.promises.writeFile(
      path.join(tmp, 'data.json'),
      JSON.stringify({ ...db, sessions: {} }),
      { mode: 0o600 },
    );
    for (const f of await fs.promises.readdir(DOCS_DIR))
      if (f.endsWith('.ystate'))
        await fs.promises.copyFile(path.join(DOCS_DIR, f), path.join(tmp, 'docs', f));
    try {
      await fs.promises.cp(SURVEYS_DIR, path.join(tmp, 'surveys'), {
        recursive: true,
        filter: (f) => !/\.tmp$/.test(f) && path.basename(f) !== '.key',
      });
    } catch (e) {
      logErr('backing up survey answers', e);
    }
    await fs.promises.rename(tmp, dir);
    const all = bkDirs();
    for (const x of all.slice(0, Math.max(0, all.length - 14)))
      await fs.promises.rm(path.join(BACKUPS_DIR, x), { recursive: true, force: true });
    const old = bkLegacy();
    for (const x of old.slice(0, Math.max(0, old.length - 14)))
      await fs.promises.rm(path.join(BACKUPS_DIR, x), { force: true });
  } catch (e) {
    logErr('daily backup', e);
  }
}
setTimeout(dailyBackup, 5000);
setInterval(dailyBackup, 6 * 36e5).unref();
function tarHeader(name, size, mtime, type) {
  const h = Buffer.alloc(512),
    put = (s, o, l) => {
      h.write(s, o, Math.min(l, Buffer.byteLength(s)), 'utf8');
    },
    oct = (n, l) => n.toString(8).padStart(l - 1, '0') + '\0';
  let nm = name,
    prefix = '';
  if (Buffer.byteLength(nm) > 100) {
    const i = nm.lastIndexOf('/', nm.length - 1);
    prefix = nm.slice(0, i);
    nm = nm.slice(i + 1);
  }
  put(nm, 0, 100);
  put(oct(type === '5' ? 0o755 : 0o644, 8), 100, 8);
  put(oct(0, 8), 108, 8);
  put(oct(0, 8), 116, 8);
  put(oct(size, 12), 124, 12);
  put(oct(Math.floor(mtime / 1000), 12), 136, 12);
  h.fill(0x20, 148, 156);
  h[156] = type.charCodeAt(0);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  put(prefix, 345, 155);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += h[i];
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}
function paxRecord(key, val) {
  const body = ' ' + key + '=' + val + '\n';
  let len = Buffer.byteLength(body) + 1;
  while (String(len).length + Buffer.byteLength(body) !== len)
    len = String(len).length + Buffer.byteLength(body);
  return Buffer.from(len + body);
}
async function* tarEntries(list) {
  const pad = (n) => Buffer.alloc((512 - (n % 512)) % 512);
  for (const e of list) {
    const nameBytes = Buffer.byteLength(e.name);
    let name = e.name;
    if (
      nameBytes > 100 &&
      (nameBytes > 255 ||
        (() => {
          const i = e.name.lastIndexOf('/');
          return (
            i < 0 ||
            Buffer.byteLength(e.name.slice(0, i)) > 155 ||
            Buffer.byteLength(e.name.slice(i + 1)) > 100
          );
        })())
    ) {
      const px = paxRecord('path', e.name);
      yield tarHeader(
        'PaxHeader/' + crypto.createHash('md5').update(e.name).digest('hex').slice(0, 8),
        px.length,
        e.mtime,
        'x',
      );
      yield px;
      yield pad(px.length);
      name = e.name.slice(-90);
    }
    if (e.data) {
      const b = e.data;
      yield tarHeader(name, b.length, e.mtime, '0');
      yield b;
      yield pad(b.length);
      continue;
    }
    let fh;
    try {
      fh = await fs.promises.open(e.file, 'r');
    } catch {
      continue;
    }
    try {
      yield tarHeader(name, e.size, e.mtime, '0');
      let left = e.size;
      const buf = Buffer.alloc(256 * 1024);
      while (left > 0) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, left), null);
        if (!bytesRead) {
          yield Buffer.alloc(left);
          left = 0;
          break;
        }
        yield Buffer.from(buf.subarray(0, bytesRead));
        left -= bytesRead;
      }
      yield pad(e.size);
    } finally {
      await fh.close().catch(() => {});
    }
  }
  yield Buffer.alloc(1024);
}
async function streamBackup(res) {
  const list = [],
    now = Date.now();
  list.push({
    name: 'data.json',
    data: Buffer.from(JSON.stringify({ ...db, sessions: {} })),
    mtime: now,
  });
  const addDir = async (dir, base) => {
    let ents;
    try {
      ents = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const f = path.join(dir, e.name),
        n = base + '/' + e.name;
      if (e.isDirectory()) await addDir(f, n);
      else if (e.isFile() && !/\.(tmp|damaged-\d+|corrupt-\d+)$/.test(e.name)) {
        try {
          const st = await fs.promises.stat(f);
          list.push({ name: n, file: f, size: st.size, mtime: st.mtimeMs });
        } catch {}
      }
    }
  };
  for (const d of ['docs', 'uploads', 'thumbs', 'avatars', 'repos', 'surveys'])
    await addDir(path.join(DATA_DIR, d), d);
  const gz = zlib.createGzip({ level: 6 }),
    { Readable } = require('stream'),
    { pipeline } = require('stream/promises');
  await pipeline(Readable.from(tarEntries(list)), gz, res);
}

module.exports = { streamBackup };
