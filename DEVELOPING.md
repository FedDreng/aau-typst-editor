# Changing the code

This page is for programmers who want to change the editor or run their own version of it. Hosting it for other people is in [DEPLOY.md](DEPLOY.md).

The code is plain JavaScript: no framework, no TypeScript, no build step for the server or the web page, and no `npm install` to run it. Every folder with code in it has a README that maps its files.

## Run it while you work

```bash
DATA_DIR=/tmp/aau-dev ALLOWED_DOMAIN= node server.js
```

- `DATA_DIR` keeps your test accounts and projects out of the code folder (by default the data goes next to the code).
- `ALLOWED_DOMAIN=` (empty) lets any email address sign up. Without it only `@student.aau.dk` addresses can.
- With no email settings, sign-up needs no code, so you can make accounts straight away.
- Open http://localhost:8001. **Page files** (`page/`) are picked up when you reload the browser. **Server files** need a restart (Ctrl+C, then start it again).

Every setting is in the table in [DEPLOY.md](DEPLOY.md#settings), and in [`server/config.js`](server/config.js).

## What is where

| Path | What it is | Edit it? |
| --- | --- | --- |
| [`server.js`](server.js) | Starts the server. | Yes |
| [`server/`](server/README.md) | The server: accounts, projects, live editing, the API, git, surveys. One file per topic. | Yes |
| [`page/`](page/README.md) | The web pages: the editor (`index.html`, `css/`, `js/`), the documentation (`docs/`) and the public survey page (`survey/`). | Yes |
| [`src/`](src/README.md) | Source of the two browser bundles, and code shared by the page and the server. | Yes, but read its README first |
| `collab.js`, `spell-worker.js` | Browser bundles built from `src/` (the code editor, live editing, spell checking). | No: change `src/` and run `npm run build` there |
| `typst-all-in-one.js`, `typst/` | The Typst compiler (typst.ts), which runs in the browser. Downloaded, with small changes noted at its top. | No |
| [`vendor/`](vendor/README.md) | The libraries the server uses, bundled into one file. | No, rebuild it |
| `*.br` | Pre-compressed copies of big files, sent to browsers that accept brotli. | Make them again when the file next to them changes (`npm run build` in `src/` does it for the two bundles) |
| `templates/` | The templates offered for a new project. | Yes |
| `pkg/` | Typst packages that come with the editor (`.tar.gz` as on packages.typst.org). | Add or remove packages |
| `fonts/`, `dict/`, `icons/` | Fonts, spell-check dictionaries, the logo and the link-preview picture. | Add or replace |
| [`deploy/`](DEPLOY.md) | The installer, service files, and the update, backup and status scripts for a server. | Yes |
| `FEATURES.md`, `GUIDE.md`, `DEPLOY.md` | The documentation. The site shows them at `/docs`, so editing them updates the website. | Yes |

## How it works

1. **Opening the site.** The browser asks for `/`. [`server/router.js`](server/router.js) hands that to [`server/page.js`](server/page.js), which puts `page/index.html` together with every file it includes ([`server/page-build.js`](server/page-build.js)) and sends it as one page.
2. **Starting up.** The page loads `collab.js` (the code editor and live editing) and the Typst compiler, checks who is signed in with `api('GET', 'me')`, and opens the dashboard or a project.
3. **Typing.** The text of a project is a shared [Yjs](https://yjs.dev) document. Every keystroke goes over a WebSocket to [`server/sockets.js`](server/sockets.js) and [`server/rooms.js`](server/rooms.js), which pass it on to everyone else in the project and save the document to `DATA_DIR/docs/` a few seconds later.
4. **Compiling.** Typst runs in the browser ([`page/js/editor/compile.js`](page/js/editor/compile.js)). The server never compiles anything; it only sends the compiler, the fonts and the packages.
5. **Everything else** (accounts, teams, the project list, comments) is a request to `/api/...`. The router sends each to one function in [`server/api/`](server/README.md), and the data lives in `data.json` (in memory while the server runs; see [`server/store.js`](server/store.js)).

## Common changes

| You want to... | Do this |
| --- | --- |
| Change something on the page | Find the file in the table in [page/README.md](page/README.md). The names that every file uses (`api`, `proj`, `toast`, ...) are explained there too. |
| Add a feature to the page | Write a new file in `page/js/<area>/`, start it with a comment saying what it does, and add its include line to `page/index.html` after the files it uses. Styles go in `page/css/` the same way. |
| Add a request to the API | See "Adding an API request" in [server/README.md](server/README.md). |
| Add a setting | Read it from `process.env` in [`server/config.js`](server/config.js), export it, and add a row to the settings table in DEPLOY.md. |
| Add a template | Make `templates/<id>/template.json` (`{"id", "name", "description"}`) and put the project's files in `templates/<id>/files/`. It shows up in the New project dialog within a minute. |
| Bundle a Typst package | Download `<name>-<version>.tar.gz` from packages.typst.org into `pkg/`. Packages that are not there are fetched from packages.typst.org once and kept in `DATA_DIR/pkgcache/`. |
| Add a spell-check language | Put `<lang>.aff`, `<lang>.dic` and their licence in `dict/`, and add the language to `SPELL_LANGS` in [`page/js/app/dropdown-and-spelling.js`](page/js/app/dropdown-and-spelling.js). |
| Change the code editor (CodeMirror) | Change [`src/collab-entry.js`](src/collab-entry.js) (or autocomplete in [`src/typst-complete.js`](src/typst-complete.js)), then run `npm install` and `npm run build` in `src/`. See [src/README.md](src/README.md). |
| Update the server's libraries | See [vendor/README.md](vendor/README.md). |

## Making it your own

Things that are specific to Aalborg University, in case you run it somewhere else:

- **Who may sign up:** `ALLOWED_DOMAIN` (default `student.aau.dk`) and `ALLOWED_EMAILS`. The rule that student addresses look like `name26@student.aau.dk` is in `okFormat()` in [`server/accounts.js`](server/accounts.js), and only applies to that domain.
- **The name:** "AAU Typst Editor" is in `page/index.html` (title, header and the link-preview tags), the link-preview picture `icons/link-preview.png`, the email subject in [`server/email.js`](server/email.js), the documentation pages ([`page/docs/docs.js`](page/docs/docs.js)) and the start-up message in `server.js`.
- **The unofficial-project notice** is in `page/index.html` (`#unaff`) and [`page/js/app/login-actions.js`](page/js/app/login-actions.js).
- **Survey texts** that mention an AAU account: [`page/survey/survey.js`](page/survey/survey.js), [`page/js/surveys/surveys.js`](page/js/surveys/surveys.js) and [`server/surveys.js`](server/surveys.js).
- **The AAU template** in `templates/aau-quick-report/` (remove the folder to drop it), the logo in `icons/`, and `STATS_TZ` (default `Europe/Copenhagen`).

Running it with another name is fine: the code is public domain (see [LICENSE](LICENSE)). The bundled libraries, fonts and the AAU template keep their own licences ([THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).

## Before you share a change

There are no automated tests, so:

1. **Format** with [Prettier](https://prettier.io): `npx prettier --write .` in the top folder. It uses [`.prettierrc.json`](.prettierrc.json), and [`.prettierignore`](.prettierignore) keeps it away from bundles, downloaded files and the hand-kept `page/index.html`.
2. **Check the syntax** of the server: `for f in server.js server/*.js server/api/*.js; do node --check "$f"; done`
3. **Check the page can be put together** (every include line names a file that exists):
   ```bash
   node -e 'require("./server/page-build.js").buildPage(require("path").resolve("page/index.html"), process.cwd())'
   ```
4. **Try it**: start the server, sign up, open a project in two windows and type in both, compile, and try what you changed. The browser's console should stay free of errors, including Content-Security-Policy errors.

`deploy/update.sh` runs checks 2 and 3 again before it installs a new version on a server.

## How the code is written

- **One file per topic**, starting with a comment that says what it does. The READMEs list every file.
- **The server** uses CommonJS (`require` at the top, `module.exports` at the bottom), and no file requires a file that requires it back.
- **The page** is one script made of many files (see [page/README.md](page/README.md)), so files call each other's functions directly.
- **Short lines.** Prettier wraps code at 100 characters, but it never breaks a string or a comment. Write long HTML as short pieces joined with `+` (about one element per line), and wrap long comments yourself. `collab.js` and `spell-worker.js` in the top folder are generated, not minified; their source is in [`src/`](src/README.md).
- **Security**
  - The server sends a strict Content-Security-Policy. Write code in the script files, never in `onclick="..."` attributes or extra `<script>` tags.
  - Put anything a person typed through `esc()` before it goes into HTML.
  - On the server, never trust what the page sends: check it, and build file paths with `safeJoin()` from [`server/projects.js`](server/projects.js).
- **Saving data:** change `db` and call `save()` ([`server/store.js`](server/store.js)). Files are written to a temporary file first and then renamed (`writeAtomic()`), so a crash never leaves half a file.
