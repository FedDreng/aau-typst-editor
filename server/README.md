# The server

`node server.js` starts it. `server.js` loads the files in this folder, starts the web server, and saves everything before it stops.

The server is one Node.js program with no database and no `npm install`. The libraries it uses are bundled in [`../vendor/libs.js`](../vendor/README.md). You never need to open that file.

## Where to look

**Start here**

| File | What it does |
| --- | --- |
| [`router.js`](router.js) | Every request starts here. It serves files and sends `/api/...` requests on to a handler. `route()` lists the whole API, one line per request type. |
| [`config.js`](config.js) | Settings from environment variables (`PORT`, `DATA_DIR`, `ALLOWED_DOMAIN`, …), the data folders, and the GitHub App settings. |
| [`store.js`](store.js) | `db`, the data from `data.json`, which is kept in memory. Call `save()` after changing it and it is written to disk shortly after. Open projects (`rooms`) are saved here too. |
| [`util.js`](util.js) | Small helpers used everywhere: `send()` (answer with JSON), `httpErr()`, cleaning text, the caller's IP address, rate limits. |

**The API: one file per area**

Each request type starts in one function, whose name ends in `Route`. Where it can do many things (comments, teams), that function only checks who is asking and then calls a small function for each.

| File | Requests |
| --- | --- |
| [`api/account.js`](api/account.js) | Signing up, logging in, password reset, changing your password, your profile, the words you added to the spell checker, quick notes, invitations and updates |
| [`api/projects.js`](api/projects.js) | Dashboard, folders, search, favourites, bookmarks, import, creating, changing, moving and deleting projects |
| [`api/versions.js`](api/versions.js) | The automatic versions of a project: the list, what is in one, putting one back |
| [`api/trash.js`](api/trash.js) | Deleted projects: the list, putting one back, deleting one for good |
| [`api/files.js`](api/files.js) | Uploading, downloading, moving and deleting the uploaded files of a project (pictures, data files) |
| [`api/teams.js`](api/teams.js) | Teams: creating them, inviting, members, settings |
| [`api/comments.js`](api/comments.js) | Comments and suggested edits, and the chat |
| [`api/poke.js`](api/poke.js) | Poking somebody in your team |
| [`api/wrapped.js`](api/wrapped.js) | Wrapped: your half year in numbers |
| [`api/sources.js`](api/sources.js) | The Sources tab: which sources each project has and how often it cites them, and adding sources to a project's `.bib` file |
| [`api/meetings.js`](api/meetings.js) | The meeting log: puts the notes of a workspace's meetings into a project, as `meeting-log.typ` |
| [`api/home.js`](api/home.js) | The Dashboard: the projects and teams you used last, what is planned in all your teams, and a few numbers |
| [`api/stats.js`](api/stats.js) | The Stats tab: how long each project is, its figures, sources, comments and versions, and who typed how much per day |
| [`api/tools.js`](api/tools.js) | The package list, finding a source by title, DOI or ISBN, calendar feed settings |
| [`api/admin.js`](api/admin.js) | Admin tools (only for `ADMIN_EMAILS`) |

**Features**

| File | What it does |
| --- | --- |
| [`rooms.js`](rooms.js) | Live editing. Every open project is a room with its Yjs document, and edits and cursors pass through it. |
| [`sockets.js`](sockets.js) | The WebSocket connections behind live editing: who may connect, and the limits. |
| [`projects.js`](projects.js) | Finding a project by its code, safe file names, templates, new projects. |
| [`accounts.js`](accounts.js) | Passwords, sessions, who may sign up, administrators. |
| [`email.js`](email.js) | Sending sign-up and password-reset codes (SMTP or Resend). |
| [`updates.js`](updates.js) | "While you were away" updates, notifications, who is in a project right now. |
| [`mentions.js`](mentions.js) | @names in comments and chat: who can be named, and who a text names. |
| [`suggestions.js`](suggestions.js) | Suggested edits: comments that say what the text should become. Accepting one changes the text here, once. |
| [`activity.js`](activity.js) | Typing and reading statistics for Wrapped and the team heatmap. |
| [`git.js`](git.js) | Version history: a real git repository per project. |
| [`versions.js`](versions.js) | Automatic versions: a copy every ten minutes while somebody writes, thinned out as they get older. Apart from the git history. |
| [`trash.js`](trash.js) | The trash: deleted projects leave `db.docs` for `db.trash`, and are deleted for good after 30 days. |
| [`github.js`](github.js) | The GitHub App, and pushing to or pulling from GitHub. |
| [`surveys.js`](surveys.js) | Surveys: storing answers, and the public survey page. |
| [`survey-data.js`](survey-data.js) | Putting survey answers into a project as a data file. |
| [`calendar.js`](calendar.js) | The calendar feed (`.ics`) for Google, Apple and Outlook calendars. |
| [`meeting-log.js`](meeting-log.js) | Makes that file: which meetings have notes, and the notes' Markdown as Typst. |
| [`lookup.js`](lookup.js) | Finding a book or article by its title, DOI or ISBN, at Crossref, Open Library and LIBRIS. |
| [`packages.js`](packages.js) | Downloading Typst packages that are not bundled. |
| [`zip-import.js`](zip-import.js) | Importing a project from a `.zip` (for example from typst.app). |
| [`backup.js`](backup.js) | The daily backup, and the full backup admins can download. |
| [`static.js`](static.js) | Sending files: headers, caching, compressed copies, pictures. |
| [`page.js`](page.js) | The editor page with its Content-Security-Policy, and the `/docs` page. |
| [`page-build.js`](page-build.js) | Puts the editor page together from the files in [`../page/`](../page/README.md): each include line becomes the file it names, and `/* include-text <path> */ ''` becomes the text of that file as a string. |

`../src/wslib.js` (calendar dates and the `.ics` feed), `../src/svlib.js` (survey questions) and `../src/biblib.js` (BibTeX) are shared with the web page, which includes the same files.

## How the code fits together

- **Imports at the top, exports at the bottom.** Each file starts with the `require` lines for what it uses, and ends with `module.exports = { … }` for what other files use.
- **No file depends on a file that depends back on it.** That keeps the loading order simple: `config` → `util` → `store` → … → `router` → `sockets` → `server.js`.
- **Shared data is `db`** (from `store.js`). Change it, then call `save()`.
- **Errors:** throw `httpErr(status, message)` inside a handler, and the router answers with that status and message.

### Names you will see

- **Settings** from `config.js` are in capitals and named after their environment variable where there is one: `DATA_DIR`, `ALLOWED_DOMAIN`, `GITHUB` (the GitHub App), and one constant per data folder (`UPLOADS_DIR`, `DOCS_DIR`, `BACKUPS_DIR`, ...).
- **Prefixes** say what a name belongs to: `sv…` surveys, `cal…` the calendar feed, `gh…` GitHub, `bk…` backups, `ws…` the workspace (Canvas, Tasks, Timeline, Calendar), `pkg…` Typst packages, `tpl…` templates.
- **Inside a handler:** `me` is the signed-in person (`db.users[email]`), `j` the JSON body, `d` usually a project from `db.docs`, and `res` the answer, sent with `send(res, status, object)`.
- **Small helpers** from `util.js`: `cleanText(value, maxLength)` for short text from a person, `escHtml()` for text that goes into HTML, `code(n)` for a random code, and `limited()` for rate limits.

### Adding an API request

1. Write `async function somethingRoute({ req, res, j, me })` in the right `api/` file and add it to that file's `module.exports`.
   - `j` is the JSON body and `me` is the signed-in person.
   - `parts`, `key` and `m` are the path pieces, the code in the path and the HTTP method.
2. Add one line to `route()` in `router.js`, after the "Not logged in" check if it needs an account:
   ```js
   if (kind === 'something' && m === 'POST') return somethingRoute(ctx);
   ```
3. Call it from the page with `api('POST', 'something', {...})`.

## Formatting

The files are formatted with [Prettier](https://prettier.io), with the settings in [`../.prettierrc.json`](../.prettierrc.json): run `npx prettier --write .` in the top folder.
