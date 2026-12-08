# The web page

This folder is the editor's web page: `index.html` with its styles in `css/` and its script in `js/`, one file per topic.
The browser still gets one page: when someone opens `/`, the server ([`../server/page-build.js`](../server/page-build.js)) puts the files together.

## How it fits together

- **`index.html` lists the files.** Inside its `<style>` there is a line `/* include css/base.css */` for every style file, and inside its `<script>` a line `// include js/app/start.js` for every script file. The server replaces each of those lines with the file it names, in that order. A path is relative to the file the line is in.
- **It is one script.** Every file can call the functions of every other file (no `import` or `export`). Code that runs straight away, outside a function, can only use what the files before it have set up, so **the order of the include lines matters**. The same goes for the styles: a later rule wins over an earlier one.
- **No build step.** Change a file, reload the page: the server notices within two seconds. If an include line names a file that is not there, the server keeps serving the last page that worked and says so in its log, and `deploy/update.sh` refuses to install such a release.
- **Shared code.** `src/wslib.js` (dates and the calendar feed), `src/svlib.js` (survey questions) and `src/finallib.js` (the screenplay format) are used by the server or the tests too, so the page includes them from `src/` (see `js/workspace/wslib.js`). A `'use strict';` at the top of an included file is left out, because the page's script does not use strict mode.
- **Formatting** is [Prettier](https://prettier.io) with the settings in [`../.prettierrc.json`](../.prettierrc.json): `npx prettier --write page server`.
- **Security.** The server sends a Content-Security-Policy that lists a fingerprint of each script inside the page, and nothing else may run. So add code to these files, not to `<script>` tags elsewhere or to `onclick="…"` attributes.

**To add a feature**, write a new file in the folder it belongs to, start it with a short comment saying what it does, and add its include line to `index.html` at the place it should run (usually after the files it uses). Add a row for it below.

## Where to look

**The app: starting, logging in, projects, dialogs**

| File | Lines | What it does |
| --- | ---: | --- |
| [`app/start.js`](js/app/start.js) | 74 | The first lines of the script. Shortcuts used everywhere: $ finds an element by id, store reads and writes localStorage without ever failing, esc makes text safe to put in HTML. Then the state of the page (who is logged in, the open project, its files, ...) and api(), which sends a request to the server with your login token. |
| [`app/login.js`](js/app/login.js) | 86 | The login screen: which fields it shows while you log in, sign up, type the emailed code or reset a password (authUi), and the "What do we store about you?" note. Also two small helpers: team codes that stay hidden until clicked (tcReveal), and whether Vim keys are on (vimOn). What the login buttons do is in login-actions.js. |
| [`app/wrapped.js`](js/app/wrapped.js) | 270 | Poking someone, the team's contributions heatmap, and Wrapped: your half year in numbers, offered at the end of each semester. |
| [`app/dropdown-and-spelling.js`](js/app/dropdown-and-spelling.js) | 128 | The drop-down lists the page draws itself (ddOpen; ddOn says what each one does when you pick something), and the glue to the spell checker: languages and your personal dictionary. |
| [`app/crop-picture.js`](js/app/crop-picture.js) | 342 | Cropping a picture before it is used: pictures in a project, your profile picture and a team picture. |
| [`app/supervisor-pages.js`](js/app/supervisor-pages.js) | 84 | A confirmation where you type a word before something is deleted (askType), and the range of pages a supervisor's link may see. |
| [`app/drop-folders.js`](js/app/drop-folders.js) | 356 | .typ files and folders dropped (or chosen) on the dashboard become projects; inside an open project, dropped folders keep their structure. |
| [`app/dropdowns.js`](js/app/dropdowns.js) | 79 | Drop-downs (&lt;select>) open as a menu inside the page, never as the browser's own pop-up. |
| [`app/login-actions.js`](js/app/login-actions.js) | 132 | What the login buttons do (log in, sign up, send a new code, forgot password), the notice that this is an unofficial student project, and logging out. |
| [`app/accounts.js`](js/app/accounts.js) | 176 | Pictures of people and teams, the account menu, and who you are to the people editing with you. |
| [`app/projects.js`](js/app/projects.js) | 318 | Opening a project (and closing the one before): joining its live document, showing uploaded files (pictures, PDFs), opening a file in the editor, and the people in the header. |
| [`app/dialogs.js`](js/app/dialogs.js) | 441 | Dialogs the page draws instead of the browser's prompt and confirm: asking for text, a choice or a yes, a new project from a template, team settings and sharing. |
| [`app/theme.js`](js/app/theme.js) | 105 | The theme (automatic, light or dark) and the settings dialog behind the gear button. |
| [`app/boot.js`](js/app/boot.js) | 125 | Starting up: start() runs after the login check and opens the dashboard, or the project in the address. |
| [`app/accessibility.js`](js/app/accessibility.js) | 21 | Buttons that only show a symbol are named after their tooltip, so screen readers can say what they do. |

**The Typst editor and its preview**

| File | Lines | What it does |
| --- | ---: | --- |
| [`editor/table-editor.js`](js/editor/table-editor.js) | 461 | Word and character counts for the open file, and the visual table editor: edit a Typst table as a grid and get the markup back. |
| [`editor/bibtex.js`](js/editor/bibtex.js) | 277 | The BibTeX helper: fill in a form (or look up a DOI) and get an entry for the .bib file. |
| [`editor/bookmarks.js`](js/editor/bookmarks.js) | 209 | Bookmarks: places in a file you want to come back to, private to you and kept on the server. Also favourite projects on the dashboard. |
| [`editor/main-document.js`](js/editor/main-document.js) | 331 | Which file is the main document, previewing another file on its own, the outline from the main document, jumping to where a collaborator is writing, and poke pop-ups. Also the home logo, the main-document button in the editor bar, the menu on a collaborator's picture, the spelling language and auto-correct. |
| [`editor/paste-picture.js`](js/editor/paste-picture.js) | 50 | Ctrl+V / Cmd+V with a picture on the clipboard (a screenshot, or "copy image" in a browser) uploads it and puts it in at the cursor. |
| [`editor/compiler-errors.js`](js/editor/compiler-errors.js) | 69 | Compiler errors shown in the editor itself: a wavy underline, a coloured line, and the message when you hover over it. |
| [`editor/preview-to-source.js`](js/editor/preview-to-source.js) | 329 | Clicking a picture or table in the preview jumps to the matching place in the source. |
| [`editor/long-documents.js`](js/editor/long-documents.js) | 112 | Long documents: the preview is built page by page in small steps, and only the pages that changed are rebuilt. |
| [`editor/rename-file.js`](js/editor/rename-file.js) | 78 | Renaming a file in a project (text files and uploads), keeping the references in the .typ files up to date. |
| [`editor/font-and-follow.js`](js/editor/font-and-follow.js) | 117 | The editor font for Typst markup (including one made for dyslexia), and a preview that follows the cursor. |
| [`editor/sidebar.js`](js/editor/sidebar.js) | 963 | The editor's side bar: the file tree, version control and GitHub (push, pull, choosing a repository), and the panel behind each button of the rail. |
| [`editor/history.js`](js/editor/history.js) | 84 | History: the saved versions of a project, and what changed in each. |
| [`editor/compile.js`](js/editor/compile.js) | 392 | Compiling: Typst runs in the browser and makes the preview. Errors and hints on how to fix them, and downloads: PDF, PDF/A, and the project as a .zip. |
| [`editor/uploads.js`](js/editor/uploads.js) | 233 | Uploading files by dragging them in or choosing them, and putting a picture in where it is dropped in the editor. |
| [`editor/preview.js`](js/editor/preview.js) | 81 | The preview: separate pages with gaps between them; double-click text to jump to the source. |
| [`editor/comments.js`](js/editor/comments.js) | 227 | Comments on the text: they stay attached to their words when the text around them changes. Writing, replying, resolving and jumping to a comment. |
| [`editor/outline.js`](js/editor/outline.js) | 73 | The outline: the headings of the document in the side bar. |
| [`editor/panes-and-zoom.js`](js/editor/panes-and-zoom.js) | 295 | Dragging the panes to resize them (remembered), and zooming the preview. |
| [`editor/citations.js`](js/editor/citations.js) | 267 | Citations: putting in @key from the project's .bib file, and adding a new source. |
| [`editor/search-chat-export.js`](js/editor/search-chat-export.js) | 615 | Search and replace across files, the chat, the packages panel, exporting pages as PNG or SVG, turning spell checking on or off, a few shortcuts, and the admin tools. |

**The dashboard (Projects)**

| File | Lines | What it does |
| --- | ---: | --- |
| [`dashboard/zip-import.js`](js/dashboard/zip-import.js) | 311 | Importing a project from a .zip file (for example one exported from typst.app): drop it on the dashboard or press Import zip. |
| [`dashboard/team-order.js`](js/dashboard/team-order.js) | 74 | Dragging your teams into the order you like (kept on the server, so it follows you to other devices). |
| [`dashboard/dashboard.js`](js/dashboard/dashboard.js) | 515 | The dashboard: teams in the side bar, folders and projects in the main area, searching, and the Back and Share buttons. |
| [`dashboard/thumbnails.js`](js/dashboard/thumbnails.js) | 83 | Thumbnails for the dashboard: a picture of a project's first page, made after it compiles. |

**The workspace: Canvas, Tasks, Timeline, Calendar**

| File | Lines | What it does |
| --- | ---: | --- |
| [`workspace/wslib.js`](js/workspace/wslib.js) | 5 | WSLIB: dates, repeating events and the .ics calendar feed. The code is in src/wslib.js, which the server uses too; the include line puts it here. |
| [`workspace/store.js`](js/workspace/store.js) | 580 | The workspace (Canvas, Tasks, Timeline, Calendar and Surveys around the Typst editor) starts here: its icons and colours, people (names and pictures for assignees), and the shared store. Tasks, milestones, events, canvas cards and connections live inside the project's Yjs document, so everyone sees a change at once. |
| [`workspace/ui.js`](js/workspace/ui.js) | 255 | Small parts the workspace views share: floating panels, menus, dialogs, and how dates, times and short Markdown are shown. |
| [`workspace/shell.js`](js/workspace/shell.js) | 625 | The workspace shell (WS): the views and the tab bar, keyboard shortcuts (Ctrl/Alt+1..6, Ctrl+Tab, Ctrl+K), recently opened projects, the projects of the home page or team, and the workspace side bar. |
| [`workspace/palette.js`](js/workspace/palette.js) | 178 | The command palette (Ctrl/Cmd+K): jump to any project, file, task or view. Also the cheat sheet of keyboard shortcuts. |
| [`workspace/standup.js`](js/workspace/standup.js) | 514 | The stand-up: a slideshow that goes through the day's tasks, milestones and events, for a team's daily meeting. |
| [`workspace/project-settings.js`](js/workspace/project-settings.js) | 79 | The workspace's project settings (who sees it, exporting it as JSON), and the Documents tab: which tasks and cards point at the file that is open. |
| [`workspace/item-dialog.js`](js/workspace/item-dialog.js) | 760 | The dialog for a task, milestone or event, and the tag manager. |
| [`workspace/tasks.js`](js/workspace/tasks.js) | 666 | Tasks (WTK): a Kanban board. |
| [`workspace/calendar.js`](js/workspace/calendar.js) | 1020 | Calendar (WCAL): month, week and day views of tasks, milestones and events, and the dialog for the calendar feed that other calendar apps can subscribe to. |
| [`workspace/timeline.js`](js/workspace/timeline.js) | 905 | Timeline (WTL): a Gantt chart of the same tasks and milestones. |
| [`workspace/canvas.js`](js/workspace/canvas.js) | 3438 | Canvas (WCV): an infinite board of notes, text, pictures, links, documents and tasks, in the spirit of JSON Canvas. Boards inside boards, connections, groups and columns, panning and zooming, the overview map, other people's pointers, copy and paste, and JSON Canvas import and export. |
| [`workspace/prefetch.js`](js/workspace/prefetch.js) | 62 | A faster move from Projects to the other tabs: the workspace is looked up and fetched before the click. |

**Surveys**

| File | Lines | What it does |
| --- | ---: | --- |
| [`surveys/svlib.js`](js/surveys/svlib.js) | 5 | SVLIB: survey questions, checking answers, summaries, CSV and the Typst data file. The code is in src/svlib.js, which the server uses too; the include line puts it here. |
| [`surveys/surveys.js`](js/surveys/surveys.js) | 1783 | Surveys (WSV): build a form, share one link, watch the answers arrive, and drop the numbers into the report. |
| [`surveys/survey-data.js`](js/surveys/survey-data.js) | 155 | Survey data inside a project (SVP): the button above the preview that brings the newest survey answers into the report. |

**Screenplays (.final files)**

| File | Lines | What it does |
| --- | ---: | --- |
| [`screenplay/finallib.js`](js/screenplay/finallib.js) | 5 | Screenplays: a .final file opens in a writing view, and Typst makes the pages (screenplay.typ). FL reads and writes the .final format, converts to and from Fountain and counts things in a script. The code is in src/finallib.js; the include line puts it here. |
| [`screenplay/setup.js`](js/screenplay/setup.js) | 69 | Screenplay starting points: SP_LIB is screenplay.typ (the same text as templates/screenplay/files/screenplay.typ, so change both together), SP_MAIN is the main.typ of a new screenplay, then the screenplay icons and the state of the writing view. |
| [`screenplay/editor.js`](js/screenplay/editor.js) | 1066 | The screenplay editor: the file as lines (every edit touches only the lines it changes, so two people writing at once merge cleanly), blocks to the page and back, the caret, typing, the keyboard, changes from other people and undo, smart type (names, places, times and transitions while you write), and the status line. |
| [`screenplay/writing-view.js`](js/screenplay/writing-view.js) | 493 | The writing view around the screenplay: the toolbar, the element menu, moving scenes, and the binder of documents. |
| [`screenplay/panel.js`](js/screenplay/panel.js) | 597 | The screenplay panel in the side bar: the binder of documents, the scenes and the other views, and which of them you keep open. |
| [`screenplay/views.js`](js/screenplay/views.js) | 560 | The panel's views: scenes, characters, places, notes, the outline, the title page and exporting, and the details of the scene you are in. |
| [`screenplay/open-close.js`](js/screenplay/open-close.js) | 155 | Opening and closing the writing view when a .final file is chosen, and turning Fountain files into .final files. |

**Styles**

| File | Lines | What it does |
| --- | ---: | --- |
| [`base.css`](css/base.css) | 99 | The basics: colours for the light and dark themes (the --variables every other file uses), the page, the header bar, buttons and text fields. |
| [`editor.css`](css/editor.css) | 1626 | The editor screen: the side bar and its icon rail, the GitHub and Download buttons in the header, the file tree, the panes and their bars, the settings and zoom menus, the outline, comments, the GitHub panel and repository picker, the picture viewer, the editor, the resize grips, the preview and its error list, people's pictures, the account menu, the login card and the history view. |
| [`tools.css`](css/tools.css) | 1161 | The dashboard's side bar, and the editor's helpers: bookmarks, word counts, the table editor, the BibTeX helper, favourites, the main-document switch, poke pop-ups, the spelling menu, the page's own drop-downs, and cropping pictures. |
| [`phone.css`](css/phone.css) | 146 | Phone layout: on narrow screens the editor and the preview take turns, and the dashboard's side bar becomes a row at the top. |
| [`dashboard.css`](css/dashboard.css) | 480 | Importing a .zip, compiler errors inside the editor, dragging teams into order, the supervisor's page range, and the dashboard: the folder path, folders and the list of projects. |
| [`dialogs.css`](css/dialogs.css) | 234 | Dialogs (the page's own replacements for the browser's pop-ups), the toast message at the bottom, and the drop zone for files. |
| [`preview-and-tiles.css`](css/preview-and-tiles.css) | 233 | The pages of the preview, the project and folder tiles on the dashboard, and other people's cursors in the editor. |
| [`panels-and-wrapped.css`](css/panels-and-wrapped.css) | 875 | The search, chat, notes and packages panels, more of the phone layout, the dashboard search, focus rings, the activity heatmap, Wrapped, and the notes on the login page. |
| [`workspace.css`](css/workspace.css) | 957 | The workspace around the editor (Canvas, Tasks, Timeline, Calendar, Surveys): its colours and sizes, the tab bar in the header, the workspace layer and its side bar, building blocks shared by the views, floating panels and menus, the command palette and dialogs. |
| [`standup.css`](css/standup.css) | 489 | The stand-up slideshow: the full-screen slides, the progress bar, the number tiles, the columns of tasks and their chips, each person's timer, and the bar of dots and buttons at the bottom. Also the "Start the stand-up" button near the top of the workspace side bar. |
| [`tasks.css`](css/tasks.css) | 822 | The dialog for a task, milestone or event, and the Tasks board (Kanban columns and cards). |
| [`calendar.css`](css/calendar.css) | 733 | The calendar: month, week and day views, and the dialog for the calendar feed. |
| [`timeline.css`](css/timeline.css) | 575 | The timeline: a Gantt chart of tasks and milestones. |
| [`canvas.css`](css/canvas.css) | 1246 | The canvas: cards (notes, text, pictures, links, documents, tasks), groups, connections, selection handles, other people's pointers, the floating tools, boards and columns. |
| [`surveys.css`](css/surveys.css) | 1389 | Surveys: the first-run screen and the list, the question builder, settings, the answers, and survey data inside a report. |
| [`screenplay.css`](css/screenplay.css) | 1347 | The screenplay writing view for .final files: the sheets of paper, the toolbar, the other views, and the screenplay panel in the side bar (characters, locations, scenes). |
| [`finishing-touches.css`](css/finishing-touches.css) | 276 | Small fixes that come last so they win over the rules before them: icon buttons all the same size, menus that never squash their buttons, the profile button, an empty timeline, the preview bar, and the team-code pill. |

The list of include lines in `index.html` gives the order the files run in, which is not the order of the tables above.
