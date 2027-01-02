# The web page

This folder is the editor's web page: `index.html` with its styles in `css/` and its script in `js/`, one file per topic.
The browser still gets one page: when someone opens `/`, the server ([`../server/page-build.js`](../server/page-build.js)) puts the files together.

Two small pages live here too, and are sent to the browser as they are (nothing is put together):

- [`docs/`](docs/): the documentation at `/docs`. `docs.js` fetches `FEATURES.md`, `GUIDE.md` and `DEPLOY.md` and turns them into pages, so editing those files updates the website.
- [`survey/`](survey/): the public page of a survey (`/s/<code>`), the one people fill in without an account.

And one script runs beside the page: [`typst-worker.js`](typst-worker.js), the Typst compiler in a Web Worker of its own, so typing never waits for a compile. The page uses it through `$typst`, a stand-in made in [`js/app/boot.js`](js/app/boot.js). After an edit it sends the preview only what changed (see [`js/editor/preview-diff.js`](js/editor/preview-diff.js)).

## How it fits together

- **`index.html` lists the files.** Inside its `<style>` there is a line `/* include css/base.css */` for every style file, and inside its `<script>` a line `// include js/app/start.js` for every script file. The server replaces each of those lines with the file it names, in that order. A path is relative to the file the line is in. A script can also take in a whole file as text: `/* include-text <path> */ ''` becomes the text of that file, in quotes. That is how `js/screenplay/setup.js` gets the screenplay layout from `templates/screenplay/files/screenplay.typ`, so there is only one copy of it.
- **It is one script.** Every file can call the functions of every other file (no `import` or `export`). Code that runs straight away, outside a function, can only use what the files before it have set up, so **the order of the include lines matters**. The same goes for the styles: a later rule wins over an earlier one.
- **No build step.** Change a file, reload the page: the server notices within two seconds. If an include line names a file that is not there, the server keeps serving the last page that worked and says so in its log, and `deploy/update.sh` refuses to install such a release.
- **Shared code.** `src/wslib.js` (dates and the calendar feed), `src/svlib.js` (survey questions), `src/biblib.js` (BibTeX) and `src/finallib.js` (the screenplay format) also run in Node.js (the server uses the first three), so they live in `src/` and the page includes them from there (see `js/workspace/wslib.js`). A `'use strict';` at the top of an included file is left out, because the page's script does not use strict mode.
- **Formatting** is [Prettier](https://prettier.io) with the settings in [`../.prettierrc.json`](../.prettierrc.json): run `npx prettier --write .` in the top folder. `index.html` itself is left as it is (see [`../.prettierignore`](../.prettierignore)). Prettier never breaks a string, so long HTML is written as short pieces joined with `+`, about one element per line.
- **Security.** The server sends a Content-Security-Policy that lists a fingerprint of each script inside the page, and nothing else may run. So add code to these files, not to `<script>` tags elsewhere or to `onclick="…"` attributes.

**To add a feature**, write a new file in the folder it belongs to, start it with a short comment saying what it does, and add its include line to `index.html` at the place it should run (usually after the files it uses). Add a row for it below.


## Names used across files

Because the files share one script, a name defined in one file is used in many others. Short names follow a few patterns:

| Pattern | Means | Examples |
| --- | --- | --- |
| `ws…`, `WS…`, `W…` | The workspace (Canvas, Tasks, Timeline, Calendar, Surveys). Each view is one object: `WCV` canvas, `WTK` tasks, `WTL` timeline, `WCAL` calendar, `WSV` surveys, `WSU` stand-up. | `WS`, `WSD`, `wsIc`, `wsMenu` |
| `sp…` | The screenplay writing view. | `spDoc`, `spView` |
| `sv…`, `SV…` | Surveys. | `SVLIB`, `SVP` |
| `dd…` | The page's own drop-down lists (`ddHtml`, `ddOpen`). Careful: `dd` on its own is the dashboard's data. | `ddHtml`, `ddOn` |
| `pv…`, `PV…` | The preview (`pvc…`: what is kept of it in the browser; `pvFollow…`: following the cursor; `pvImg…`: its pictures). | `pvBlank`, `pvShown` |
| `typst…` | The Typst compiler and its queue. | `typstQ`, `typstFresh` |

The ones you will meet most often:

| Name | Defined in | What it is |
| --- | --- | --- |
| `$(id)` | `app/start.js` | `document.getElementById(id)` |
| `esc(text)` | `app/start.js` | Makes text safe to put inside HTML. Use it for anything a person typed. |
| `store.get/set` | `app/start.js` | `localStorage` that never throws (private browsing, full storage). |
| `api(method, path, body)` | `app/start.js` | Sends a request to `/api/<path>` with the login token and returns the JSON answer. On an error it throws, with the server's message. |
| `C`, `Y` | `app/start.js` | `window.Collab`, what `collab.js` exports (the editor, Yjs, diffing), and Yjs itself. |
| `me`, `token`, `proj`, `ydoc`, `files`, `assets`, `view`, `active` | `app/start.js` | The state of the page: who is signed in, the open project, its live document and files, the editor and the open file. Each is described where it is declared. |
| `toast(message)` | `dashboard/dashboard.js` | A short message at the bottom of the screen. |
| `modal(build)`, `askText`, `askConfirm`, `askType`, `askChoice`, `askSelect` | `app/dialogs.js` | The page's own dialogs, used instead of the browser's `prompt` and `confirm`. Each returns a promise with the answer. `askType` makes you type a name first. |
| `openProject(code)`, `openFile(name)` | `app/projects.js` | Open a project, and open one of its files in the editor. |
| `mainName()` | `editor/main-document.js` | The file Typst compiles (usually `main.typ`). |
| `schedule()` | `editor/compile.js` | Call it after a change to the project's text: the preview is compiled a moment later. |
| `withTypst(fn)` | `editor/typst-queue.js` | Everything that uses the Typst compiler goes through this, as it can only do one thing at a time. Call `prepare()` first inside `fn`. |
| `dd`, `mode`, `scope`, `folder` | `dashboard/dashboard.js` | The dashboard's data from the server, which screen is showing, the team being looked at (`''` for your own projects) and the open folder. |
| `WS` | `workspace/shell.js` | The workspace shell: which view is open (`WS.tab`), and `WS.show(id)` to switch to another. |
| `WSD` | `workspace/store.js` | The workspace's shared data (tasks, milestones, events, canvas cards). Change it inside `WSD.tx(() => …)` and listen with `WSD.on(fn)`. It lives in the project's Yjs document, so every change reaches everyone. |
| `WD` | `workspace/store.js` | Date helpers from `src/wslib.js` (`WD.today()`, `WD.add(day, n)`, ...). Days are `'YYYY-MM-DD'` strings. |
| `wsIc(name, size)`, `WSI` | `workspace/store.js` | An icon as an `<svg>` string, and the list of icons. |
| `IC` | `editor/sidebar.js` | The icons of the editor's side bar. |
| `FL` | `screenplay/finallib.js` | The `.final` screenplay format from `src/finallib.js`. |

## Where to look

**The app: starting, logging in, projects, dialogs**

| File | Lines | What it does |
| --- | ---: | --- |
| [`app/start.js`](js/app/start.js) | 83 | The first lines of the script. Shortcuts used everywhere: $ finds an element by id, store reads and writes localStorage without ever failing, esc makes text safe to put in HTML. Then the state of the page (who is logged in, the open project, its files, ...) and api(), which sends a request to the server with your login token. |
| [`app/login.js`](js/app/login.js) | 110 | The login screen: which fields it shows while you log in, sign up, type the emailed code or reset a password (authUi), and the "What do we store about you?" note. Also two small helpers: team codes that stay hidden until clicked (tcReveal), and whether Vim keys are on (vimOn). What the login buttons do is in login-actions.js. |
| [`app/wrapped.js`](js/app/wrapped.js) | 259 | Wrapped: your half year in numbers, as slides, offered at the end of each semester. |
| [`app/contributions.js`](js/app/contributions.js) | 127 | Poking someone, and the heatmap of what everybody in the team did. |
| [`app/admin.js`](js/app/admin.js) | 127 | The admin tools: who has an account, who may sign up, new passwords and the backup. |
| [`app/dropdown-and-spelling.js`](js/app/dropdown-and-spelling.js) | 130 | The drop-down lists the page draws itself (ddOpen; ddOn says what each one does when you pick something), and the language of the spell checker. |
| [`app/own-words.js`](js/app/own-words.js) | 149 | The words you added to the spell checker: kept on your account, with a copy in this browser, and the window that shows them. |
| [`app/crop-picture.js`](js/app/crop-picture.js) | 377 | Cropping a picture before it is used: pictures in a project, your profile picture and a team picture. |
| [`app/supervisor-pages.js`](js/app/supervisor-pages.js) | 74 | The range of pages a supervisor's link may see. |
| [`app/new-codes.js`](js/app/new-codes.js) | 72 | New codes for a project, so that links shared before stop working, and what the other open pages of the project do then. |
| [`app/drop-folders.js`](js/app/drop-folders.js) | 347 | .typ files and folders dropped (or chosen) on the dashboard become projects; inside an open project, dropped folders keep their structure. |
| [`app/dropdowns.js`](js/app/dropdowns.js) | 84 | Drop-downs (&lt;select>) open as a menu inside the page, never as the browser's own pop-up. |
| [`app/login-actions.js`](js/app/login-actions.js) | 154 | What the login buttons do (log in, sign up, send a new code, forgot password), the notice that this is an unofficial student project, and logging out. |
| [`app/seasons.js`](js/app/seasons.js) | 63 | The small decoration on your own picture at Christmas, New Year, Easter and Halloween. |
| [`app/accounts.js`](js/app/accounts.js) | 232 | Pictures of people and teams, the account menu (with the Change password dialog), and who you are to the people editing with you. |
| [`app/projects.js`](js/app/projects.js) | 450 | Opening a project (and closing the one before): joining its live document, showing uploaded files (pictures, PDFs), opening a file in the editor, and the people in the header. |
| [`app/dialogs.js`](js/app/dialogs.js) | 262 | Dialogs the page draws instead of the browser's prompt and confirm: asking for text, a choice or a yes (also one you type), a new project from a template, and sharing. |
| [`app/team-settings.js`](js/app/team-settings.js) | 273 | The Team settings window: the name and picture of a team, inviting and removing people, and leaving or deleting it. |
| [`app/theme.js`](js/app/theme.js) | 165 | The theme (automatic, light or dark) and the settings dialog behind the gear button. |
| [`app/boot.js`](js/app/boot.js) | 258 | Starting up: start() runs after the login check and opens the Dashboard, or the project in the address. Also starting the Typst compiler in its worker (`$typst`). |
| [`app/accessibility.js`](js/app/accessibility.js) | 32 | Buttons that only show a symbol are named after their tooltip, so screen readers can say what they do. |

**The Typst editor and its preview**

| File | Lines | What it does |
| --- | ---: | --- |
| [`editor/table-editor.js`](js/editor/table-editor.js) | 618 | Word and character counts for the open file, and the visual table editor: edit a Typst table as a grid and get the markup back. |
| [`editor/chart-editor.js`](js/editor/chart-editor.js) | 368 | The chart editor: labels and numbers in a grid become a bar or line chart (drawn by [`typst/charts.typ`](typst/charts.typ), which is added to the project), and a chart in the code opens again to edit. |
| [`editor/bibtex.js`](js/editor/bibtex.js) | 277 | The BibTeX helper: fill in a form (or look up a DOI) and get an entry for the .bib file. |
| [`editor/bookmarks.js`](js/editor/bookmarks.js) | 228 | Bookmarks: places in a file you want to come back to, private to you and kept on the server. Also favourite projects on the dashboard. |
| [`editor/main-document.js`](js/editor/main-document.js) | 370 | Which file is the main document, previewing another file on its own, the outline from the main document, jumping to where a collaborator is writing, and poke pop-ups. Also the home logo, the main-document button in the editor bar, the menu on a collaborator's picture, the spelling language and auto-correct. |
| [`editor/paste-picture.js`](js/editor/paste-picture.js) | 57 | Ctrl+V / Cmd+V with a picture on the clipboard (a screenshot, or "copy image" in a browser) uploads it and puts it in at the cursor. |
| [`editor/compiler-errors.js`](js/editor/compiler-errors.js) | 168 | Compiler errors shown in the editor itself: a wavy underline, a coloured line, and the message when you hover over it. |
| [`editor/preview-to-source.js`](js/editor/preview-to-source.js) | 347 | Clicking a picture or table in the preview jumps to the matching place in the source. |
| [`editor/preview-images.js`](js/editor/preview-images.js) | 157 | Pictures in the preview: each becomes a blob: link, made once per project (big ones scaled down for the screen), so pages stay small and a picture is decoded once. |
| [`editor/picture-copies.js`](js/editor/picture-copies.js) | 235 | Smaller copies of big PNGs and JPEGs for the preview's compiles, at exactly the same size on the page. The PDF gets the originals. |
| [`editor/long-documents.js`](js/editor/long-documents.js) | 112 | Documents of more than a few pages: the preview is built page by page in small steps, and only the pages that changed are rebuilt. |
| [`editor/preview-diff.js`](js/editor/preview-diff.js) | 178 | The preview after an edit: the compiler sends only what changed (Typst's incremental mode, as typst.app's preview uses it), and it is put into the pages already shown. |
| [`editor/move-files.js`](js/editor/move-files.js) | 283 | Moving and renaming files and folders: dragging them in the file list, and the Rename button. The paths in the .typ files, the main document, comments and bookmarks follow. |
| [`editor/editor-font.js`](js/editor/editor-font.js) | 21 | The editor font for Typst markup, including one made for dyslexia. |
| [`editor/follow-cursor.js`](js/editor/follow-cursor.js) | 134 | The preview follows the cursor: when it moves, and when it stays where it is. |
| [`editor/follow-match.js`](js/editor/follow-match.js) | 389 | Finding the cursor's place in the preview: the words of the source, the words of the preview, and which belong together. |
| [`editor/name-tags.js`](js/editor/name-tags.js) | 53 | The name tags on collaborators' cursors: open while they move or type, then folded into a small flag so they do not cover the text. |
| [`editor/people-bar.js`](js/editor/people-bar.js) | 224 | The people bar at the top: one picture per person; pointing at one shows their name and the file and line they are on. |
| [`editor/reading-time.js`](js/editor/reading-time.js) | 21 | Tells the server while you read or review a project without typing, so that it counts as time in Wrapped. |
| [`editor/sidebar.js`](js/editor/sidebar.js) | 1196 | The editor's side bar: the file tree, version control and GitHub (push, pull, choosing a repository), and the panel behind each button of the rail. |
| [`editor/history.js`](js/editor/history.js) | 165 | History: the automatic versions and the commits of a project, what changed since each, and putting one back. |
| [`editor/preview-cache.js`](js/editor/preview-cache.js) | 159 | Opening a project quickly: the last preview and the uploaded pictures are kept in the browser, so the preview shows at once. |
| [`editor/compile.js`](js/editor/compile.js) | 175 | Compiling the preview: when an edit is compiled (`schedule`), and `compile()` itself, which asks Typst for the preview and shows it, or the errors. |
| [`editor/typst-queue.js`](js/editor/typst-queue.js) | 138 | The one Typst compiler: calls wait their turn (`withTypst`), a crashed compiler is replaced by a fresh one, and the project's files are handed over before each compile (`prepare`). |
| [`editor/error-list.js`](js/editor/error-list.js) | 181 | The status dot by the preview, and the list of errors behind the red count, with hints and a click that goes to the place in the text. |
| [`editor/downloads.js`](js/editor/downloads.js) | 169 | The Download button: PDF, PDF/A, and the project as a .zip. |
| [`editor/uploads.js`](js/editor/uploads.js) | 240 | Uploading files by dragging them in or choosing them, and putting a picture in where it is dropped in the editor. |
| [`editor/preview.js`](js/editor/preview.js) | 93 | Putting a whole preview on the page: separate pages with gaps between them, with scripts and unsafe links taken out. |
| [`editor/mentions.js`](js/editor/mentions.js) | 155 | @names in comments and chat: the list to pick from, names that stand out, and a message when somebody names you. |
| [`editor/comments.js`](js/editor/comments.js) | 265 | Comments on the text: they stay attached to their words when the text around them changes. Writing, replying, resolving and jumping to a comment. |
| [`editor/suggestions.js`](js/editor/suggestions.js) | 164 | Suggested edits: the window to write one, how they look in the text and in the Comments tab, and accepting or rejecting them. |
| [`editor/outline.js`](js/editor/outline.js) | 47 | The outline: the headings of the document in the side bar. |
| [`editor/panes-and-zoom.js`](js/editor/panes-and-zoom.js) | 293 | Dragging the panes to resize them (remembered), and zooming the preview. |
| [`editor/text-to-source.js`](js/editor/text-to-source.js) | 171 | Double-click text in the preview to jump to it in the source, and links in the preview that scroll to their page. |
| [`editor/citations.js`](js/editor/citations.js) | 310 | Citations: putting in @key from the project's .bib file, and adding a new source. |
| [`editor/search-chat-export.js`](js/editor/search-chat-export.js) | 544 | Search and replace across files, the chat, the packages panel, exporting pages as PNG or SVG, turning spell checking on or off, and a few shortcuts. |

**The dashboard (Projects)**

| File | Lines | What it does |
| --- | ---: | --- |
| [`dashboard/zip-import.js`](js/dashboard/zip-import.js) | 323 | Importing a project from a .zip file (for example one exported from typst.app): drop it on the dashboard or press Import zip. |
| [`dashboard/team-order.js`](js/dashboard/team-order.js) | 107 | Dragging your teams and their folders in the side bar: into the order you like, or a team into a folder. |
| [`dashboard/dashboard-view.js`](js/dashboard/dashboard-view.js) | 226 | What the home page looks like: the side bar with your teams, the tiles of folders and projects, and what a search found. |
| [`dashboard/dashboard.js`](js/dashboard/dashboard.js) | 479 | The home page: loading it, what its buttons do, moving projects between folders and teams, sorting, searching, and the Back and Share buttons. |
| [`dashboard/home.js`](js/dashboard/home.js) | 285 | The Dashboard, the first page: your teams and projects, and, small, what others did, a few numbers, the calendar and what is coming up. (The rest of the code says "dashboard" for the Projects page around it.) |
| [`dashboard/tile-menu.js`](js/dashboard/tile-menu.js) | 50 | The menu when you right-click a project or a folder. |
| [`dashboard/team-folders.js`](js/dashboard/team-folders.js) | 207 | Your own folders for the teams in the side bar: showing them, opening and closing, right-click, and keeping them on the server (so they follow you to other devices). |
| [`dashboard/trash.js`](js/dashboard/trash.js) | 98 | The trash: deleted projects, which can be put back for 30 days. |
| [`dashboard/thumbnails.js`](js/dashboard/thumbnails.js) | 102 | Thumbnails for the dashboard and the canvas: a picture of a project's first page, made after it compiles. |

**The workspace: Canvas, Tasks, Timeline, Calendar**

| File | Lines | What it does |
| --- | ---: | --- |
| [`workspace/wslib.js`](js/workspace/wslib.js) | 10 | WSLIB: dates, repeating events and the .ics calendar feed. The code is in src/wslib.js, which the server uses too; the include line puts it here. |
| [`workspace/biblib.js`](js/workspace/biblib.js) | 10 | BIBLIB: reading and writing BibTeX. The code is in src/biblib.js, which the server uses too; the include line puts it here. |
| [`workspace/store.js`](js/workspace/store.js) | 690 | The workspace (Canvas, Tasks, Timeline, Calendar and Surveys around the Typst editor) starts here: its icons and colours, people (names and pictures for assignees), and the shared store. Tasks, milestones, events, canvas cards and connections live inside the project's Yjs document, so everyone sees a change at once. |
| [`workspace/linked.js`](js/workspace/linked.js) | 283 | Live links between a screenplay and the canvas, which are in different projects: a second live connection to the other project, reading and changing a character in a .final file, characters' pictures, and the notes on a board, group or column linked to a script. |
| [`workspace/quick-notes.js`](js/workspace/quick-notes.js) | 288 | Quick notes: notes kept apart from any project or canvas (in your own workspace's document), the window to read and change one, and the Quick notes tab of the Projects page where you put them on a canvas. |
| [`workspace/phone-app.js`](js/workspace/phone-app.js) | 431 | The phone app: the site opens on your notes, with a bar at the bottom for Notes, Stats and Projects. |
| [`workspace/phone-install.js`](js/workspace/phone-install.js) | 135 | Asks people on a phone to put the site on their home screen, where it opens like an app (its name and icon are in [app.webmanifest](app.webmanifest)). |
| [`workspace/ui.js`](js/workspace/ui.js) | 275 | Small parts the workspace views share: floating panels, menus, dialogs, and how dates, times and short Markdown are shown. |
| [`workspace/date-fields.js`](js/workspace/date-fields.js) | 222 | Our own fields for a day and a time, with a small month and a list of times to pick from. Also the month grid that the Calendar's side bar uses. |
| [`workspace/shell.js`](js/workspace/shell.js) | 586 | The workspace shell (WS): the views and the tab bar, keyboard shortcuts (Ctrl/Alt+1..8, Ctrl+Tab, Ctrl+K), and the projects of the home page or team. |
| [`workspace/palette.js`](js/workspace/palette.js) | 258 | The command palette (Ctrl/Cmd+K): jump to any project, file, task or view. Also the cheat sheet of keyboard shortcuts. |
| [`workspace/standup.js`](js/workspace/standup.js) | 562 | The stand-up: a slideshow that goes through the day's tasks, milestones and events, for a team's daily meeting. |
| [`workspace/stats.js`](js/workspace/stats.js) | 855 | Stats (WST): the deadline, the report's length in normal pages and how it grew, tasks, who wrote how much, milestones and projects, with SVG charts and their tooltips. |
| [`workspace/source-info.js`](js/workspace/source-info.js) | 60 | What a source says (SRCI): its title, authors and link as people read them, its tags, notes and readers. |
| [`workspace/source-pane.js`](js/workspace/source-pane.js) | 253 | The source beside the list in Sources (WSSP): who has read it, the projects that have it and the `@key` to cite it by, its tags and notes. |
| [`workspace/source-form.js`](js/workspace/source-form.js) | 245 | The window to add a source or change one (WSSF): the search box for a title, DOI, ISBN or link, the results to choose from, and the form. |
| [`workspace/sources.js`](js/workspace/sources.js) | 606 | Sources (WSSRC): the list of the team's books, articles and websites; importing and deleting them, and adding them to a project. |
| [`workspace/side-bars.js`](js/workspace/side-bars.js) | 655 | The side bars of the workspace (WSB): every tab has its own. Also the button to switch team, and dragging the edge to resize or hide it. |
| [`workspace/rich-text.js`](js/workspace/rich-text.js) | 140 | WSRT: a text with a little Markdown, for descriptions, agendas and meeting notes: drawn, and a text box while you type; several people can type at once. |
| [`workspace/meetings.js`](js/workspace/meetings.js) | 305 | The meeting log (WSMT): agendas and what was said, the list of meetings in the Calendar, and the file in a project that keeps itself up to date. |
| [`workspace/tags.js`](js/workspace/tags.js) | 92 | Tags for tasks: making one, and the window to rename, colour and delete them. |
| [`workspace/item-dialog-view.js`](js/workspace/item-dialog-view.js) | 314 | What that dialog looks like: its top and bottom, the fields of a task, milestone and event, the checklist, attachments and dependencies. |
| [`workspace/item-dialog-menus.js`](js/workspace/item-dialog-menus.js) | 199 | The menus in that dialog: column, priority, kind of event, repeating, people, tags, attachments, and what has to be done first. |
| [`workspace/item-dialog.js`](js/workspace/item-dialog.js) | 595 | The dialog for a task, milestone or event: opening it, and what its fields and buttons do. |
| [`workspace/tasks.js`](js/workspace/tasks.js) | 1017 | Tasks (WTK): a Kanban board. |
| [`workspace/calendar.js`](js/workspace/calendar.js) | 1168 | Calendar (WCAL): month, week and day views of tasks, milestones and events, and the dialog for the calendar feed that other calendar apps can subscribe to. |
| [`workspace/timeline.js`](js/workspace/timeline.js) | 1068 | Timeline (WTL): a Gantt chart of the same tasks and milestones. |
| [`workspace/todo-lists.js`](js/workspace/todo-lists.js) | 736 | To-do lists on the canvas (WTD): what is in a list, items that are tasks, and drawing, typing in and dragging the items on the card. |
| [`workspace/canvas-look.js`](js/workspace/canvas-look.js) | 182 | What kind a card is, its colour, and the buttons that float over a selected card or line. |
| [`workspace/canvas-lines.js`](js/workspace/canvas-lines.js) | 57 | The lines between cards: which sides they use, and their curve. |
| [`workspace/canvas-map.js`](js/workspace/canvas-map.js) | 75 | Drawing the overview map in the corner. |
| [`workspace/canvas-files.js`](js/workspace/canvas-files.js) | 111 | JSON Canvas files: what a card or line becomes in one, and reading them back safely. |
| [`workspace/canvas-draw.js`](js/workspace/canvas-draw.js) | 103 | Drawing on a picture: the sheet over it, and the pens. |
| [`workspace/canvas-picture.js`](js/workspace/canvas-picture.js) | 207 | A picture of the canvas in a large window: draw on it, crop it, download it. |
| [`workspace/canvas-characters.js`](js/workspace/canvas-characters.js) | 188 | The card of a character from a screenplay, and typing in it. |
| [`workspace/canvas-projects.js`](js/workspace/canvas-projects.js) | 44 | The card of a project: its first page and its name. |
| [`workspace/canvas.js`](js/workspace/canvas.js) | 3820 | Canvas (WCV): an infinite board of notes, text, to-do lists, characters from screenplays, pictures, links, documents and tasks, in the spirit of JSON Canvas. Boards inside boards, connections, groups and columns, panning and zooming, the overview map, other people's pointers, copy and paste, and JSON Canvas import and export. Parts that stand on their own are in the eight files above. |
| [`workspace/prefetch.js`](js/workspace/prefetch.js) | 67 | A faster move from Projects to the other tabs: the workspace is looked up and fetched before the click. |

**Surveys**

| File | Lines | What it does |
| --- | ---: | --- |
| [`surveys/svlib.js`](js/surveys/svlib.js) | 11 | SVLIB: survey questions, checking answers, summaries, CSV and the Typst data file. The code is in src/svlib.js, which the server uses too; the include line puts it here. |
| [`surveys/survey-questions.js`](js/surveys/survey-questions.js) | 276 | The question builder: what the questions look like, closed and open for editing. |
| [`surveys/survey-report.js`](js/surveys/survey-report.js) | 151 | The "In your report" tab: the projects that use the data, and the Typst to copy. |
| [`surveys/surveys.js`](js/surveys/surveys.js) | 1958 | Surveys (WSV): build a form, share one link, watch the answers arrive, and drop the numbers into the report. |
| [`surveys/survey-data.js`](js/surveys/survey-data.js) | 418 | Survey data inside a project (SVP): the button above the preview that brings the newest survey answers into the report. |

**Screenplays (.final files)**

| File | Lines | What it does |
| --- | ---: | --- |
| [`screenplay/finallib.js`](js/screenplay/finallib.js) | 12 | Screenplays: a .final file opens in a writing view, and Typst makes the pages (screenplay.typ). FL reads and writes the .final format, converts to and from Fountain and counts things in a script. The code is in src/finallib.js; the include line puts it here. |
| [`screenplay/setup.js`](js/screenplay/setup.js) | 95 | Screenplay starting points: SP_LIB is the text of templates/screenplay/files/screenplay.typ (taken in with include-text when the page is put together), SP_MAIN is the main.typ of a new screenplay, then the screenplay icons and the state of the writing view. |
| [`screenplay/editor.js`](js/screenplay/editor.js) | 1169 | The screenplay editor: the file as lines (every edit touches only the lines it changes, so two people writing at once merge cleanly), blocks to the page and back, the caret, typing, the keyboard, the highlighter, changes from other people and undo, smart type (names, places, times and transitions while you write), and the status line. |
| [`screenplay/writing-view.js`](js/screenplay/writing-view.js) | 530 | The writing view around the screenplay: the toolbar, the element menu, moving scenes, and the binder of documents. |
| [`screenplay/panel.js`](js/screenplay/panel.js) | 631 | The screenplay panel in the side bar: the binder of documents, the scenes and the other views, and which of them you keep open. |
| [`screenplay/views.js`](js/screenplay/views.js) | 1040 | The panel's views: scenes, characters, places, notes, the outline, the title page and exporting, and the details of the scene you are in. |
| [`screenplay/open-close.js`](js/screenplay/open-close.js) | 163 | Opening and closing the writing view when a .final file is chosen, and turning Fountain files into .final files. |

**Styles**

| File | Lines | What it does |
| --- | ---: | --- |
| [`base.css`](css/base.css) | 104 | The basics: colours for the light and dark themes (the --variables every other file uses), the page, the header bar, buttons and text fields. |
| [`editor.css`](css/editor.css) | 1918 | The editor screen: the side bar and its icon rail, the GitHub and Download buttons in the header, the file tree, the panes and their bars, the settings and zoom menus, the outline, comments, the GitHub panel and repository picker, the picture viewer, the editor, the resize grips, the preview and its error list, people's pictures, the account menu, the login card and the history view. |
| [`tools.css`](css/tools.css) | 1241 | The side bar with your teams, and the editor's helpers: bookmarks, word counts, the table editor, the BibTeX helper, favourites, the main-document switch, poke pop-ups, the spelling menu, the page's own drop-downs, and cropping pictures. |
| [`phone.css`](css/phone.css) | 142 | Phone layout: on narrow screens the editor and the preview take turns, and the dashboard's side bar becomes a row at the top. |
| [`phone-app.css`](css/phone-app.css) | 498 | The phone app: Notes, Stats and the bar at the bottom. |
| [`dashboard.css`](css/dashboard.css) | 723 | Importing a .zip, compiler errors inside the editor, dragging teams into order and into folders, the supervisor's page range, and the dashboard: the folder path, folders and the list of projects. |
| [`home.css`](css/home.css) | 286 | The Dashboard behind the logo. |
| [`dialogs.css`](css/dialogs.css) | 269 | Dialogs (the page's own replacements for the browser's pop-ups), the toast message at the bottom, and the drop zone for files. |
| [`preview-and-tiles.css`](css/preview-and-tiles.css) | 287 | The pages of the preview, the project and folder tiles on the dashboard, and other people's cursors in the editor. |
| [`panels-and-wrapped.css`](css/panels-and-wrapped.css) | 881 | The search, chat, notes and packages panels, more of the phone layout, the dashboard search, focus rings, the activity heatmap, Wrapped, and the notes on the login page. |
| [`workspace.css`](css/workspace.css) | 743 | The workspace around the editor (Canvas, Tasks, Timeline, Calendar, Surveys): its colours and sizes, the tab bar in the header, the workspace layer, building blocks shared by the views, floating panels and menus, the command palette and dialogs. |
| [`side-bars.css`](css/side-bars.css) | 388 | The side bars of the workspace: their rows, what each tab has of its own, the edge you drag, and how they slide over the page on a narrow window. |
| [`standup.css`](css/standup.css) | 459 | The stand-up slideshow: the full-screen slides, the progress bar, the number tiles, the columns of tasks and their chips, each person's timer, and the bar of dots and buttons at the bottom. |
| [`tasks.css`](css/tasks.css) | 985 | The dialog for a task, milestone or event, and the Tasks board (Kanban columns and cards). |
| [`calendar.css`](css/calendar.css) | 740 | The calendar: month, week and day views, and the dialog for the calendar feed. |
| [`meetings.css`](css/meetings.css) | 115 | The meeting log, and the notes of a meeting in its window. |
| [`timeline.css`](css/timeline.css) | 579 | The timeline: a Gantt chart of tasks and milestones. |
| [`canvas.css`](css/canvas.css) | 1912 | The canvas: cards (notes, text, to-do lists, pictures, links, documents, tasks), groups, connections, selection handles, other people's pointers, the floating tools, boards and columns. |
| [`surveys.css`](css/surveys.css) | 1770 | Surveys: the first-run screen and the list, the question builder, settings, the answers, and survey data inside a report. |
| [`stats.css`](css/stats.css) | 465 | The Stats tab: tiles, charts (with their colours for the light and dark theme), tables. |
| [`sources.css`](css/sources.css) | 481 | The Sources tab: the list, the source beside it, and the team's sources in the Cite window. |
| [`screenplay.css`](css/screenplay.css) | 1390 | The screenplay writing view for .final files: the sheets of paper, the highlighter's colours, the toolbar, the other views, and the screenplay panel in the side bar (characters, locations, scenes). |
| [`finishing-touches.css`](css/finishing-touches.css) | 351 | Small fixes that come last so they win over the rules before them: icon buttons all the same size, menus that never squash their buttons, the profile button, an empty timeline, the preview bar, and the team-code pill. |

The list of include lines in `index.html` gives the order the files run in, which is not the order of the tables above.
