# Features and shortcuts

Everything the AAU Typst Editor can do, on one page, and every keyboard shortcut. Use it at https://typstaau.online. Each feature links to the part of [Using the editor](GUIDE.md#using-the-editor) that explains it in full.

> The AAU Typst Editor is an unofficial student project. It is not run by, or affiliated with, Aalborg University (AAU) or Typst.

On a Mac, use <kbd>Cmd</kbd> wherever this page says <kbd>Ctrl</kbd>, and <kbd>Option</kbd> for <kbd>Alt</kbd>.

## Features

### Writing

- **Live preview** of your Typst document as you type, with zoom, and **double-click in the preview** to jump to that spot in the source. Long reports stay quick: only what you changed is made again. [More](GUIDE.md#preview-errors-zoom-and-theme)
- **Errors in place:** a red count above the preview, and wavy underlines in the text that explain what is wrong. [More](GUIDE.md#preview-errors-zoom-and-theme)
- **Autocomplete** for Typst commands, their options, your project's files, labels and reference keys. [More](GUIDE.md#handy-to-know)
- **Files and folders** like the Typst web app: drag files in, paste screenshots, crop pictures, download one file, drag files and folders into other folders, and rename them, with the references in your text following. [More](GUIDE.md#handy-to-know)
- **Spell check and auto-correct** in normal text (never in code or math), in English, Danish, German, Norwegian, French and Spanish. [More](GUIDE.md#settings-editor-font-and-preview-following)
- **Word, character and page count**, a **table editor** and a **chart editor** that take paste from Excel, and private **bookmarks**. [More](GUIDE.md#editor-extras-counts-tables-references-bookmarks-favorites)
- **AAU template** and the popular Typst packages ready to use. [More](GUIDE.md#aau-template-and-packages)
- **Citations:** search your `.bib` file and insert references, or add a new one from a form or a DOI. [More](GUIDE.md#citations)

### Working together

- **Dashboard:** the first page you see: your teams, your favorite and recent projects, what others did, and a small calendar of everything planned in all your teams. [More](GUIDE.md#dashboard)
- **Write at the same time** as your group, live, and see where everybody is: point at a picture at the top for the file and line they are on.
- **Teams** that share all their projects, with invitations on your Dashboard. Move a project from your own projects to a team, or between teams, and sort the projects by date, name or person. Put your teams in folders of your own. [More](GUIDE.md#sharing-teams-and-codes)
- **Edit, view-only and supervisor links**, where supervisors can read, comment and suggest changes but not change anything, optionally only on some pages. [More](GUIDE.md#sharing-teams-and-codes)
- **Suggested edits:** say how a piece of text should read, and accept or reject what others suggest. Supervisors can suggest too. [More](GUIDE.md#sharing-teams-and-codes)
- **Comments** on selected text, a **chat** per project, **@names** in both, and a list of **what others did while you were away**. [More](GUIDE.md#sharing-teams-and-codes)
- **Automatic versions** every 10 minutes, and a **trash** that keeps deleted projects for 30 days. [More](GUIDE.md#automatic-versions-and-the-trash)
- **Version history** for every project, and **GitHub** push and pull. [More](GUIDE.md#git-and-github)

### Planning: the workspace

Your home page and every team page have a workspace that the whole team edits live. [More](GUIDE.md#workspace-canvas-tasks-timeline-calendar-surveys-stats-and-sources)

- **Canvas:** an endless board for notes, links, pictures, documents, tasks, groups, columns and boards inside boards. [More](GUIDE.md#canvas)
- **Tasks:** a Kanban board with priorities, tags, people, dates, checklists and dependencies. [More](GUIDE.md#tasks)
- **Timeline:** a Gantt chart of every task with dates and milestones. [More](GUIDE.md#timeline)
- **Calendar:** lectures, exams and meetings with deadlines, and a feed you can subscribe to in Google, Apple or Outlook calendar. [More](GUIDE.md#calendar)
- **Meeting log:** an agenda and notes for every meeting, all of them in one list, and in one document that keeps itself up to date (for the appendix, say). A point becomes a task with one click. [More](GUIDE.md#meetings-and-the-meeting-log)
- **Stand-up:** a slideshow for the daily meeting: today's calendar, what is late or stuck, and per person what they finished, are working on and have coming up. [More](GUIDE.md#stand-up)
- **Surveys:** build a questionnaire, share a link, attach a consent form, and put the answers straight into your report, as charts, tables or numbers. [More](GUIDE.md#surveys-like-google-forms-with-the-results-inside-your-report)
- **Stats:** the time left until the deadline, the report's length in normal pages and how it grew, tasks done and to do, who wrote how much and when, milestones and every project's figures, sources, comments and versions, with charts. [More](GUIDE.md#stats)
- **Sources:** one list of the team's books, articles and websites, with notes, tags and who has read what. Find them by title, DOI or ISBN, import from Zotero, and add them to any project's bibliography. [More](GUIDE.md#sources)

### More

- **Screenplays:** write a script in a proper screenplay view, with Typst doing the layout, and mark text with a highlighter. [More](GUIDE.md#screenplays-final)
- **Download** as PDF (also PDF/A), PNG, SVG or a ZIP of the whole project; **import** a project from a zip, a `.typ` file or a folder. [More](GUIDE.md#downloading)
- **Search** inside all your projects from the home page.
- **Settings:** light or dark theme, editor font (including OpenDyslexic), Vim keys, preview that follows your cursor. [More](GUIDE.md#settings-editor-font-and-preview-following)
- **Wrapped** at the end of each semester, team **contributions**, and **pokes**. [More](GUIDE.md#poke-wrapped-and-contributions)

## Keyboard shortcuts

### Text formatting

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> | Bold (`*text*`); press again to remove |
| <kbd>Ctrl</kbd> + <kbd>I</kbd> | Italic (`_text_`); press again to remove |
| <kbd>Ctrl</kbd> + <kbd>U</kbd> | Underline (`#underline[text]`); press again to remove |
| <kbd>Ctrl</kbd> + <kbd>/</kbd> | Comment or uncomment the line |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Indent / outdent |

### Editing

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | Undo |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> or <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Redo |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Move the line up / down |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Copy the line up / down |
| <kbd>Ctrl</kbd> + <kbd>D</kbd> | Select the next match of the selection |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | New line below, wherever the cursor is |
| <kbd>Ctrl</kbd> + <kbd>Space</kbd> | Show suggestions |
| <kbd>Tab</kbd> or <kbd>Enter</kbd> | Accept a suggestion |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> | Paste; with a picture on the clipboard it asks how to insert it |

### Find and search

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | Find in this file |
| <kbd>Ctrl</kbd> + <kbd>H</kbd> | Find and replace |
| <kbd>Ctrl</kbd> + <kbd>G</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> | Next / previous match |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>G</kbd> | Go to a line number |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Search in all files of the project |
| <kbd>Esc</kbd> | Close the find bar |

### References, comments and bookmarks

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>K</kbd> | Cite: search your references and insert one |
| <kbd>@</kbd> | Suggests your labels and reference keys |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>L</kbd> | Comment on the selected text |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>X</kbd> | Suggest a change to the selected text |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>B</kbd> | Bookmark the line (press again to remove) |

### Preview

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + scroll, or pinch | Zoom the preview |
| Double-click text | Jump to that text in the source |
| <kbd>Esc</kbd> | Hide the list of errors |

### Workspace: switching views

These work on the home page and team pages.

| Shortcut | What it does |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Search and commands |
| <kbd>Alt</kbd> + <kbd>1</kbd> … <kbd>8</kbd> | Projects, Canvas, Tasks, Timeline, Calendar, Surveys, Stats, Sources |
| <kbd>1</kbd> … <kbd>7</kbd> | The same, when you are not typing |
| <kbd>Ctrl</kbd> + <kbd>1</kbd> … <kbd>7</kbd> | The same, where the browser allows it (an installed web app) |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Next / previous view (Projects included), when nothing is selected |
| <kbd>Ctrl</kbd> + <kbd>Tab</kbd>, <kbd>Ctrl</kbd> + <kbd>PageDown</kbd> / <kbd>PageUp</kbd> | Next / previous view, where the browser allows it |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> | Undo / redo, across all views |
| <kbd>?</kbd> | Show the shortcuts for the view you are in |

### Canvas

| Shortcut | What it does |
| --- | --- |
| <kbd>N</kbd> | New note (or double-click the board) |
| <kbd>T</kbd> | New text |
| <kbd>L</kbd> | New link |
| <kbd>O</kbd> | New to-do list |
| <kbd>G</kbd> | New group |
| <kbd>C</kbd> | New column |
| <kbd>B</kbd> | New board |
| <kbd>I</kbd> | Add a picture or file |
| <kbd>D</kbd> | Add a document of the project |
| <kbd>K</kbd> | Add a task, milestone or event, or several tasks at once |
| <kbd>V</kbd> / <kbd>H</kbd> | Select tool / hand tool |
| <kbd>Space</kbd> + drag, or scroll | Move around |
| <kbd>Ctrl</kbd> + scroll, pinch, <kbd>+</kbd> / <kbd>-</kbd> | Zoom |
| <kbd>F</kbd> | Zoom to fit everything, or the selection |
| <kbd>Enter</kbd> or <kbd>F2</kbd> | Edit or open the selected card |
| <kbd>Ctrl</kbd> + <kbd>A</kbd> | Select everything |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> | Copy / cut / paste (also pictures, links and text) |
| <kbd>Ctrl</kbd> + <kbd>D</kbd> | Duplicate |
| <kbd>Ctrl</kbd> + <kbd>G</kbd> | Group the selection |
| Arrow keys | Nudge the selection (<kbd>Shift</kbd>: further) |
| <kbd>Alt</kbd> while dragging | Place freely, without the grid |
| <kbd>Delete</kbd> | Delete the selection |
| <kbd>Esc</kbd> | Clear the selection, or go back up out of a board |

### Tasks, Timeline and Calendar

| Shortcut | What it does |
| --- | --- |
| <kbd>N</kbd> | New task (on the Calendar: new event) |
| <kbd>/</kbd> | Jump to the filter box |
| <kbd>T</kbd> | Jump to today (Timeline and Calendar) |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / next (Timeline and Calendar) |
| <kbd>D</kbd> / <kbd>W</kbd> / <kbd>M</kbd> | Day / week / month (Timeline and Calendar) |
| <kbd>L</kbd> | The list of meetings (Calendar) |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | Save and close the task or event you are editing |

### Stand-up

| Shortcut | What it does |
| --- | --- |
| <kbd>→</kbd> / <kbd>Space</kbd> | Next slide |
| <kbd>←</kbd> / <kbd>Shift</kbd> + <kbd>Space</kbd> | Previous slide |
| <kbd>Home</kbd> / <kbd>End</kbd> | First / last slide |
| <kbd>F</kbd> | Full screen |
| <kbd>Esc</kbd> | Close |

### Screenplays

| Shortcut | What it does |
| --- | --- |
| <kbd>Enter</kbd> | Next paragraph, of the type that normally comes next |
| <kbd>Enter</kbd> on an empty paragraph | Change its type |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Add the next type, or step through the types on an empty paragraph |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | Line break inside a paragraph |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>1</kbd> … <kbd>7</kbd> | Scene heading, action, character, parenthetical, dialogue, transition, centred |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>E</kbd> | List of paragraph types |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> / <kbd>I</kbd> / <kbd>U</kbd> | Bold / italic / underline |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>H</kbd> | Highlight the selected text in the last colour picked (the marker in the toolbar has the colours); press again to remove |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> | Undo / redo (only your own writing) |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Move a document in the Documents tree |
| <kbd>Tab</kbd> or <kbd>Enter</kbd> / <kbd>Esc</kbd> | Take a suggestion / hide the suggestions |
