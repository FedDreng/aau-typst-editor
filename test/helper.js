// For the tests: starts the real server on a free port with an empty data folder of its own, so
// nothing here can touch real projects. `stop()` ends it and removes the folder.

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const libs = require('../vendor/libs.js');

const freePort = () =>
  new Promise((res) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });

const PASSWORD = 'just a test password'; // of everybody here

// `settings`: more environment variables for the server, as in DEPLOY.md
async function startServer(settings = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aau-typst-test-')),
    port = await freePort(),
    base = `http://127.0.0.1:${port}`;
  let p, ended, log;
  async function start() {
    log = '';
    p = spawn(process.execPath, ['--max-old-space-size=250', 'server.js'], {
      cwd: path.join(__dirname, '..'),
      // only these settings: never the ones of a server that runs on this computer (HOME, because
      // email settings can be there: the tests must never send a real email)
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        HOST: '127.0.0.1',
        PORT: port,
        DATA_DIR: dir,
        ALLOWED_DOMAIN: '',
        REQUIRE_VERIFY: '0',
        ...settings,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b));
    ended = new Promise((res) => p.on('exit', res));
    for (let i = 0; ; i++) {
      const ok = await fetch(base + '/healthz').catch(() => null);
      if (ok) break;
      if (i > 100 || p.exitCode != null) throw new Error('The server did not start:\n' + log);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  async function end(signal) {
    p.kill(signal);
    await ended;
  }
  await start();
  // one request: { status, ...the answer }, or { status, list } when the answer is a list
  async function api(token, method, url, body) {
    const r = await fetch(`${base}/api/${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body && JSON.stringify(body),
    });
    const j = await r.json();
    return Array.isArray(j) ? { status: r.status, list: j } : { status: r.status, ...j };
  }
  // the requests of whoever has this token
  const as = (token) => Object.assign((...a) => api(token, ...a), { token });
  return {
    as,
    base,
    dir,
    port,
    log: () => log,
    // a new person, as a function that sends their requests
    async person(name) {
      const { token } = await api('', 'POST', 'register', {
        email: name.toLowerCase() + '@example.com',
        name,
        password: PASSWORD,
      });
      return as(token);
    },
    async login(name) {
      const email = name.toLowerCase() + '@example.com';
      return as((await api('', 'POST', 'login', { email, password: PASSWORD })).token);
    },
    // somebody who is not signed in
    nobody: (...a) => api('', ...a),
    // stops and starts it with the same data. `crash`: without letting it finish anything;
    // `between`: done while it is off
    async restart({ crash, between } = {}) {
      await end(crash ? 'SIGKILL' : 'SIGTERM');
      if (between) await between();
      await start();
    },
    async stop() {
      await end();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Opens a project for live editing, as the browser does (y-websocket's messages): { doc, close,
// closed, reading }. `closed` becomes the reason (a number) when the connection ends. `reading()`
// says "I am reading this". `doc`: go on with this one, as a browser that was offline does.
async function openProject(srv, code, token, doc = new libs.yjs.Doc()) {
  const enc = libs.lib0Encoding,
    dec = libs.lib0Decoding,
    sync = libs.yProtocolsSync,
    ws = new libs.ws(`ws://127.0.0.1:${srv.port}/ws/${code}`, ['aau.v1', token]),
    send = (f) => {
      const e = enc.createEncoder();
      enc.writeVarUint(e, 0);
      f(e);
      ws.send(enc.toUint8Array(e));
    };
  let gotAll;
  const synced = new Promise((res) => (gotAll = res)),
    closed = new Promise((res) => ws.on('close', res));
  ws.on('message', (b) => {
    const r = dec.createDecoder(new Uint8Array(b));
    if (dec.readVarUint(r) !== 0) return;
    const e = enc.createEncoder();
    enc.writeVarUint(e, 0);
    if (sync.readSyncMessage(r, e, doc, 'server') === sync.messageYjsSyncStep2) gotAll();
    if (enc.length(e) > 1) ws.send(enc.toUint8Array(e));
  });
  await new Promise((res, rej) => ws.on('open', res).on('error', rej));
  send((e) => sync.writeSyncStep1(e, doc));
  doc.on('update', (u, from) => from !== 'server' && send((e) => sync.writeUpdate(e, u)));
  await synced;
  return { doc, closed, close: () => ws.close(), reading: () => ws.send(new Uint8Array([7])) };
}

// Waits until `ok()` is true (at most `ms`), and says whether it became true.
async function until(ok, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (await ok()) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}

module.exports = { openProject, startServer, until };
