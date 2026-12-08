# vendor/

`libs.js` holds the third-party libraries the server uses, bundled into one file so the server runs with plain `node server.js`, without `npm install`. It is generated (esbuild output), so don't edit it or read it to understand the editor. The editor's own server code is in [`../server/`](../server/README.md).

## What is inside

| Used as | Library | For |
| --- | --- | --- |
| `.ws` | [ws](https://github.com/websockets/ws) | WebSocket connections (live editing) |
| `.yjs` | [Yjs](https://github.com/yjs/yjs) | The shared documents behind live editing |
| `.yProtocolsSync`, `.yProtocolsAwareness` | [y-protocols](https://github.com/yjs/y-protocols) | The Yjs sync and cursor messages |
| `.lib0Encoding`, `.lib0Decoding` | [lib0](https://github.com/dmonad/lib0) | Reading and writing those messages |
| `.isomorphicGit`, `.isomorphicGitHttp` | [isomorphic-git](https://isomorphic-git.org) | Version history and GitHub push / pull (with pako, crc-32, diff3, async-lock, ignore, clean-git-ref, simple-get and their small helpers) |
| `.nodemailer` | [Nodemailer](https://nodemailer.com) | Sending email codes over SMTP |

Server files use them like this:

```js
const Y = require('../vendor/libs.js').yjs;
```

Each one is loaded the first time it is asked for. Licences and copyright notices are in [`../THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md) (section "On the server"), and the licence comments the libraries carry are at the end of `libs.js`.

## Updating a library

The Yjs version has to stay compatible with the one in the editor bundle (`collab.js`), so update both together.

1. In a scratch folder, `npm install` the versions you want.
2. Write an entry file that `require`s the packages above and exports them under the same names as the end of `libs.js`.
3. Bundle it with `npx esbuild entry.js --bundle --platform=node --format=cjs --outfile=libs.js`, and keep the header comment.
4. Start the server and try live editing, version history and email before you deploy.
