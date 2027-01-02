# Using the AAU Typst Editor

A browser-based Typst editor for students, with live collaboration, teams, folders, comments, git history and GitHub sync, plus a workspace with a canvas, tasks, a timeline, a calendar and surveys.

**It is already online at https://typstaau.online.** Sign up with your @student.aau.dk email and start writing; there is nothing to install. For a quick overview and every keyboard shortcut, see [Features and shortcuts](FEATURES.md).

> This is an unofficial student project. It is not run by, or affiliated with, Aalborg University (AAU) or Typst.

## Host your own copy

You only need this if you want to run the editor yourself instead of using https://typstaau.online, for example for another group or to try out changes. The code is on GitHub: https://github.com/FedDreng/aau-typst-editor. Everything runs from that one folder: one Node.js program, no database to install, no `npm install`.

**On a server, for your group:** follow the [hosting guide](DEPLOY.md). It is a step-by-step guide for a rented Ubuntu 24.04 server and ends with https, a firewall, automatic updates and nightly backups.

**On your own computer, to try it out:**

1. Install Node.js 20 or newer (https://nodejs.org) and git (https://git-scm.com).
2. Get the code: `git clone https://github.com/FedDreng/aau-typst-editor.git` (or **Code, Download ZIP** on GitHub and unzip it).
3. In that folder, double-click `start.bat` (Windows) or run `./start.sh` (Mac/Linux). Or run `node server.js`.
4. Open http://localhost:8001 and create an account with your @student.aau.dk email.

Your data is then stored in that folder (set `DATA_DIR` to put it somewhere else). Stop the server with Ctrl+C; it saves everything first. To get the newest version later, run `git pull` in the folder and start it again.

## Using the editor

### Dashboard
The site opens here. To come back, click the **logo** in the corner, from anywhere, or **Dashboard** in the side bar. (Reloading keeps you where you are: in a project, on a team's page, in a folder. A new browser tab starts here, and a phone opens on your notes.) On one page, for all your teams together:
- **A line of numbers** at the top: your open tasks (and how many are late), tasks due in the next 7 days, and open comments in your projects (not those of a team whose deadline on its **Stats** page has passed). What is 0 is left out. In a team, tasks are your own and the ones nobody has taken.
- **Invitations** to a team, with Accept and Decline (only when there is one).
- **While you were away:** mentions, pokes and other notes to you, and what others did, since you last pressed "Mark all as read" (only when there is something new). Click it to see the whole list, and click a line to open that project.
- **Your teams:** the four you used last, with how many projects and members they have. Click one to open it; the side bar has them all.
- **Your projects:** the ones you starred, and then the ones you opened or changed last, with their first page and the team they are in. *Back* from a project leads to the team it is in.
- **A small calendar** of everything planned in all your teams and your own workspace, from last month to six months ahead: a green dot is an event, purple a task, red a late task and orange a milestone. Click a day to see what is on it.
- **Coming up:** late tasks, and the tasks, events and milestones of the next two weeks. Click one to open that team's tasks or calendar.

### Handy to know
- The file list has folders, laid out like the Typst editor (folders and files together, alphabetical). To make a folder, use the **New file** button and click **Create folder** (or end the name with `/`), or the **New folder** button next to it. Names can be nested, like `assets/images`. The + and arrow buttons on a folder add files or folders into it, or upload into it, or drop files onto a folder. Use paths in Typst, e.g. `#image("assets/logo.png")`. The AAU template keeps its logos in `assets/AAU/`.
- **Download one file:** hover a file in the file list and click the download arrow (next to rename and delete). Text files (`.typ`, `.bib`, …) are saved as they are in the editor, uploaded files (pictures, PDFs) as they are on the server. Everyone who can open the project can do this, view-only people too. **Download → ZIP** still gives every file at once.
- **Move files and folders** by dragging them in the file list: drop one on a folder to put it in there, or on a file or the empty space below the list to put it next to that file or at the top level. Paths in your `.typ` files (`#include`, `#image`, `#bibliography`, ...) are updated, including the paths inside a `.typ` file you move; comments on a file and your own bookmarks move with it, and a folder you drag a file out of stays, even when it is empty. Renaming (the pencil) works the same way. Dragging needs a mouse or trackpad: it does not work on most phones and tablets.
- **Rename a file:** hover it in the file list and press the pencil. Uploaded files (images, .bib...) can be renamed too, the main document stays the main document, and references such as `#include "old.typ"` or `#image("old.png")` in your .typ files are updated.
- Drag files anywhere onto the editor page to add them to the project. `.typ` files become source files; images, `.bib`, `.csv` and so on become project files (up to 12 MB each).
- Drop an image onto the text editor to get a menu: insert as image, full-width image, or figure with caption.
- **Paste a picture:** Ctrl+V (Cmd+V on a Mac) with a picture on the clipboard, for example a screenshot or an image copied from a web page, asks how to insert it (image, full width or figure) and saves it in the project with a name like `pasted-20261206-030500.png`. If you use Vim mode, press `i` first (in Vim's normal mode Ctrl+V means "visual block"); Cmd+V on a Mac works anywhere. Pasting text works as before.
- **Import a project from a zip:** drag a `.zip` (for example a project you exported from typst.app) onto the home page, a team page or a folder, or press **Import zip** next to New project. You choose the name and it becomes a new project in the place you dropped it (a zip dropped on an open project offers to import it as a new project in the same team). Everything is kept as it was: folders, `.typ` files, images, `.bib`, `.csv` and so on. If the zip has no `main.typ` the editor picks the main document by looking at which file includes the others. Hidden and system files (like `__MACOSX`) are ignored. File names with characters the editor cannot use (æ, ø, å, accents, brackets) are cleaned up, and the references in your documents are updated to match. Files the editor cannot use yet (fonts, `typst.toml`, `.csl` styles) are left out, and you get a list of them. Limits: 60 MB per zip, 150 MB unpacked, 25 MB per file, 3000 files, 30 imports per hour.
- **Importing:** drag a `.typ` file onto the home page to make a project from it, or drag several files or a whole folder (with pictures, `.bib`, fonts and sub-folders). A `.zip` still works. Inside a project, dropping a `.typ` file or a folder into the file list adds it (existing names are kept and the new ones get a number).
- **Carry on where you left off:** a project opens with the file you had open last, your cursor where it was, and the last preview at once, while the new one is made. (That preview is kept in your browser and removed when you sign out.)
- The dashboard shows folders and project thumbnails (the first page of each project, saved automatically while you edit).
- Double-click text in the preview to jump to that spot in the source (it matches the text, so repeated or generated text such as numbering can land in the wrong place). Clickable titles, outline entries and citations in the preview scroll to their target.
- Autocomplete: type `#` for commands, `(` or `,` inside a command for its options, `"` inside `#image("`, `#include "` and similar for your project files, and `@` for labels and reference keys. Ctrl+Space opens suggestions, Tab or Enter accepts one.
- Click the icon that is already selected in the strip at the left of the editor to close the panel, and click any icon to open it again. The strip switches between **Files**, **Search**, **Outline**, **Comments**, **Chat**, **Packages**, **Version control** and **Project settings**.
- Drag the thin line between the sidebar and the editor, or between the editor and the preview, to resize them. Double-click a line to reset it. Sizes are remembered in your browser.
- On narrow screens (phones, tablets) the editor and the preview are shown one at a time with a Preview/Editor button.
- **Notes on your phone:** on a phone the site works like a small app, with a bar at the bottom for **Notes**, **Stats** and **Projects**, and it opens on your notes. Put it on your home screen and it opens without the browser around it: the site asks you (twice at most) and shows how, and it is also under *⋯ → Put on the home screen…* in Notes. On a computer, **Notes on your phone** next to the gear shows how for iPhone and Android. You can switch that button off; the guide is in Settings too.
  - **Write** in the box at the bottom and press the tick. What you are writing is kept on the phone until you save it, also when the phone closes the page.
  - **Tap a note** to read or change it; changes are saved as you type. The first line works as the title. At the top you can put the note on a canvas (your own or a team's) or delete it, with a few seconds to undo that.
  - With six notes or more there is a search. *⋯ → Open on Notes* decides whether the site starts there on this phone.
  - **Stats** shows the time left until the deadline, how long the report is, tasks done, the writing of the last seven days and what is coming up, for a team or just you. *All stats* opens the whole Stats page.
- **Quick notes on a computer:** the same notes are in the **Quick notes** tab of the Projects page (with how many there are), where you can also write one. They are in no project and on no canvas. Click one to change it, and when you know where it belongs, *Put on a canvas…* moves it onto your own canvas or a team's as a sticky note.

### Preview, errors, zoom and theme
- Zoom the preview with the **-** and **+** buttons above it (click the percentage for presets from 50% to 400%; 100% is fit width), or hold Ctrl (Cmd on Mac) and scroll or pinch over it. The zoom level is remembered.
- The preview updates as you type. An error shows once you stop typing for a moment, and the last good preview stays until it is fixed.
- Compile errors do not cover the preview. A small red icon with the error count appears in the preview bar; click it to read the errors, and click elsewhere or press Esc to hide them. Each error is clickable and takes you to its file and the exact spot in the editor.
- Errors are also marked in the editor itself: the offending text gets a wavy red underline, the line gets a red bar, and hovering shows the message (a picture that is not in the project says so, with a hint to upload it). Warnings are orange. The marks disappear as soon as the document compiles.
- Click an image (or PDF) in the file list to preview it in the editor area, with its size and a Download button. Click a text file or **Back to editor** to return.
- **Crop a picture that is already in the project:** click it in the file list and press **Crop** (PNG, JPG and WebP). You can also make it smaller there. Then choose whether the cropped one replaces the picture everywhere it is used, or is saved as a new file.
- The small dot in the preview bar is **green** when the preview is up to date, **yellow** while it is being made and **red** when there are errors.
- The **Outline** icon lists the headings of the open file, updates as you type, and jumps to a heading when clicked.

### Shortcuts
Every keyboard shortcut is listed on [Features and shortcuts](FEATURES.md#keyboard-shortcuts). In the workspace, press <kbd>?</kbd> to see the ones for the view you are in.

### Downloading
The **Download** button offers a PDF, a ZIP with every file of the project (all `.typ` files, the bibliography, images, in their folders), or PNG / SVG with a page range such as `1-3, 5` and a resolution for PNG. PDF/A is available too. (PDF page ranges are not possible with the bundled Typst compiler; PNG and SVG have them.)

### Citations
- Put your sources in a `.bib` file (BibTeX) or a Hayagriva `.yml`, and print the list with `#bibliography("sources.bib")` (the AAU template already does).
- Click **Cite** in the top bar to search your references and insert `@key` at the cursor. Use **+ Add a reference** there to paste a BibTeX entry; it is added to your `.bib` file. Ctrl+Shift+K (Cmd+Shift+K on Mac) opens the same searchable list. It also has everything from your team's [Sources](#sources): picking one adds it to your `.bib` file and cites it, and a search finds your notes too, which are put in with their citation and page.
- Typing `@` suggests your reference keys (with author, year and title) as well as labels. Inside `#cite(<` it suggests keys too.

### Editor extras: counts, tables, references, bookmarks, favorites

- **Word / character / page count** sits in the bar above the editor (words are counted from your `.typ` files, pages from the compiled preview). Click it for details; select text to see the selection count.
- **Table editor** (table icon): a visual grid for new tables. Put the cursor inside an existing `#table(...)` and click the icon to edit it. You can paste cells from Excel / Google Sheets.
- **Chart editor** (bar chart icon): type labels and numbers in a grid (or paste them from Excel / Google Sheets, a first row of headings names the series), pick **Bars** or **Lines**, and up to four series, a unit such as `%` and a caption. A decimal comma (`19,5`) works; leave a cell empty for no value. The first chart adds `charts.typ` to the project (the layout of every chart: change colours or sizes there) and `#import "/charts.typ": chart` at the top of the file. Put the cursor inside a `chart(...)` and click the icon to change its numbers.
- **Add a reference** (book icon): pick the source type (article, book, conference paper, website, report, other), fill in the form and it is appended to your `.bib` file (`refs.bib` is created when none exists, and `#bibliography` is added to `main.typ`). A DOI can be pasted to fill the form automatically; this makes the server contact `api.crossref.org` (outbound HTTPS only, lookups are rate limited; the search in [Sources](#sources) also uses `openlibrary.org` and `libris.kb.se`).
- **Bookmarks** (bookmark icon or Ctrl/Cmd+Alt+B): private to each person, listed in the Bookmarks tab of the left rail, they follow the line when text moves.
- **Favorites**: star a project (up to 5) and it shows in a Favorites tab above My projects.
- **Right-click a project** (also on the Dashboard and in Favorites) to open it, open it in a new tab, star, rename, move or delete it. Folders have such a menu too.

### Settings, editor font and preview following
The gear at the top of the home screen opens Settings.
- **Theme:** Auto (follows your device), Light or Dark.
- **Spell check and auto-correct:** checks normal text (never code or math) with built-in dictionaries for English (US and UK), Danish, German, Norwegian, French and Spanish. Pick the language there, add words to your own dictionary (**View** shows them, and lets you remove one; they are kept on your account, so they work on every computer where you log in), and switch auto-correct on or off.
- **Font of the Typst markup:** the default monospace font, Atkinson Hyperlegible Mono, or OpenDyslexic.
- **Preview follows your cursor** (also the button above the preview): the preview scrolls to the text you are working on. Off by default, and not shown for `.final` scripts.
- **Vim keys** for the text editor.

### Sharing, teams and codes
- Sharing works through teams. Create a team (side bar, **+ Create team** under your teams), then click **Invite people** on the team page, or **Share** inside one of the team's projects, and type a colleague's email.
- The invited person gets the invitation on their **Dashboard** after they sign in or register with that address, and joins the team when they accept. They can also decline. No email is sent, so tell them.
- Everyone in a team can open and edit all of its projects. The team owner can remove members and hand over ownership (whoever is removed is also sent out of the team's pages they still have open, and can only come back when somebody in the team invites them); anyone in the team can cancel a pending invitation. Only the owner (or a team member) can delete a project.
- **Move a project to a team** (or to another team, or back to My projects): hover the project on the home page or team page, click the move button (⇄) and pick the team at the bottom of the list. To be sure, you type the name of the team it goes to (or, when it goes back to My projects, the team it leaves). It lands at the top level, outside any folder, and the team's members get a note on their Dashboard. Anyone who can delete the project can move it, to a team they are in. Its edit, view-only and supervisor links stay the same, so people who have one can still open it.
- **Delete a team** (team owner only): Team settings, **Delete team**, then type the team name to confirm. You choose what happens to the team's projects: they move to the personal projects of the person who created each one, or they are deleted together with the team (each then goes to the trash of the person who created it, for 30 days). The team's canvas, tasks and calendar are deleted for good.
- **Order and folders for your teams:** drag the teams in the left menu to put them in the order you like. Drop a team **on the middle of another team** to make a folder of the two, or on a folder to put it in there. Click a folder to open or close it. **Right-click** a team to put it in a folder or take it out, and right-click a folder to rename or remove it (its teams stay). On a phone: Team settings, *Folder in your side bar*. Folders and order are kept with your account and only you see them: the others in the team have their own.
- Every project also has three codes (Project settings): an **edit** code, a **view-only** code and a **supervisor** code. A supervisor can open the project, read it and leave comments, but cannot change anything. Share a code with "Copy ... link". **Open by code** in the side bar takes any code, or a whole link: a project opens, and with a team's code you can join that team. The owner of a team can make a **new team code** in Team settings, for when the old one reached the wrong people: nobody can join with the old one then, and everyone in the team stays. Codes and team codes are long random strings; whoever has one has that access, so treat them like passwords.
- **New codes:** did a link reach someone who should not have it, or did somebody leave the team? In Project settings, press **New codes…**. **New edit code** stops the old edit code; supervisor and view-only links keep working (and somebody who had the edit code can still read with those). **All new codes** shuts out everyone outside the team, so send your supervisor the new link afterwards. Whoever has the project open with an old link is sent out at once. Team members notice nothing: their links, canvas cards and tasks keep working. Only the owner and team members can do this. What somebody already copied stays with them.
- **Comments:** select text and press the speech-bubble icon (or Ctrl/Cmd+Shift+L). Commented text is highlighted and the highlight follows the text as it is edited. The Comments tab lists the threads, with replies, resolve/reopen and delete, live for everyone in the project. Editors see and moderate all comments; supervisors can resolve and delete their own; view-only links cannot see comments.
- **Suggest a change:** select some text (or put the cursor on a line) and press the pencil icon, or Ctrl/Cmd+Shift+X. Write the text the way it should be, and why if you like. In the editor, the old words are then struck through and the new ones stand after them in green, but the document itself, the preview and the PDF stay as they are until somebody who can edit presses **Accept** in the Comments tab. **Reject** leaves the text alone. Both can be undone under *Resolved*. Supervisors can suggest changes too, but not accept them. If the text was changed in the meantime, the suggestion says so and cannot be accepted.
- **Mention someone with @:** type `@` in a comment, a reply or the chat and pick a name (or write it: the first name is enough when only one person has it). They get a note on their **Dashboard** and a message at once if they have the project open, and their name stands out in the text. You can mention everyone in the team, and people from outside (a supervisor, say) who have written a comment or message in the project. Everyone who can comment, supervisors too, can see these names.
- **See where everybody is:** the pictures at the top are the people in the project. Point at one for their name and the file and line they are on; click it to go to their cursor or to poke them. In the text, a name shows on a cursor while its owner types and then folds away.
- **Chat** is a simple group chat per project for editors and supervisors, with a badge for new messages.
- **While you were away** on the [Dashboard](#dashboard) lists what others did since you last pressed "Mark all as read": who edited a project, and new comments, replies and chat messages in projects you own or share through a team. Projects you have open right now never produce notifications or updates (except when somebody mentions you with @), and opening a project marks its notifications as read.
- **Sort the projects:** the menu next to the search box puts them in order: **Last changed** (the usual one), **Oldest first**, **Name A–Z**, **Name Z–A** and, on a team page, **Made by** (grouped by the person who made them). Folders stay at the top. Your choice is remembered in this browser and changes nothing for the others.
- **Search:** the search box on the home page filters projects by name and also searches inside the text files of every project you own or share through a team. Inside a project, the magnifier (or Ctrl/Cmd+Shift+F) searches every file, with match case, whole word and regular expression options; editors can replace one match or all of them.
- Your picture (or initials) at the top right opens the account menu: profile picture, name, **Change password**, **Documentation** (these pages) and **Sign out**. It dresses up a little at Christmas, New Year, Easter and Halloween; only you see that.
- **Change password** asks for your current password and the new one twice. You stay signed in on the device you change it on and are signed out everywhere else. If you have forgotten your password, sign out and use **Forgot your password?** on the login screen: you get a code by email and choose a new password.
- **Supervisor links can be limited to some pages.** In Project settings, "Pages supervisors can see" can be set to "Only some pages" (for example 3-7). Anyone using the supervisor link then sees only those pages in the preview and can only export those pages as PNG or SVG (no full PDF). The source files stay readable for anyone with the link, so this keeps the view short, it does not hide anything.

### Automatic versions and the trash
- **Automatic versions:** while someone writes, the editor keeps a copy of the project every 10 minutes, and one when everybody has left. Open **Version control**, click a day under **Automatic versions** and pick a time to see what changed since. **Restore this file** or **Restore whole project** puts it back, for everyone.
- What was there before a restore or a GitHub pull is kept as a version first, so you can go back again. Comments are not part of a version.
- All versions are kept for a day, then one per hour for a week, then one per day for 60 days. Pictures you deleted come back too, as long as they are not too old and the project's deleted pictures are not over 200 MB together. Projects with more than 10 MB of text get no automatic versions; use **Commit** there.
- Only people who can edit see them, and they are never sent to GitHub. For a moment you want to find again by name, use **Commit**.
- **Trash:** a deleted project can be restored for 30 days. Click the **bin** above the projects on the home page or the team page (it only shows when something is in it, with how many). It comes back with its files, history, comments, survey answers and the same links. **Delete for good** removes it at once, and **Delete all…** everything that is in the list.

### Git and GitHub
- Every project keeps a local git history (**Commit** in Version control; click a commit to compare or restore).
- To sync with GitHub, open **Version control**, press **Connect GitHub** once (on https://typstaau.online this is already set up; on your own copy, see the [hosting guide](DEPLOY.md#github-optional)), pick a repository from the list, check the branch and press **Link repository**. Access is limited to the repositories the app is installed on. **Change repository or branch** switches later; **Add repositories on GitHub** gives the app more repositories.
- **Push** commits the project and sends it to the repository. **Pull** brings the repository's changes in: it fast-forwards or merges when possible. If both sides changed the same lines nothing is changed and you are told which files; use **Replace with the repository version** to take theirs. Pulling into a project that has no shared history with the repository asks before it replaces the project's files.
- The repository contains your project files as normal files (`main.typ`, `sources.bib`, images, ...), so it works with any git tool. Files the editor does not handle (README without extension, LICENSE, .gitignore) are left alone.
- Only the person who links the project to a repository needs a GitHub account. Everyone else who can edit the project sees a small GitHub box in the top bar with ↑ Push and ↓ Pull; their pushes go through the linker's connection, but each commit is signed with the name of the person who pressed Push. Only the linker can change or unlink the repository. If they disconnect GitHub, pushing and pulling pauses until they reconnect. View-only and supervisor links cannot push or pull.
- **Force push:** if the repository has history that looks too different from your project, Push no longer just stops. You are offered **Force push**, which makes the repository match your project exactly (the repository's other history on that branch is replaced). It asks you to type a word first and uses a safe force (it only overwrites the commit you were shown), so if somebody pushes in the meantime nothing is lost silently.
- Only `github.com` is allowed by default.

### AAU template and packages
**+ New project** offers the AAU Quick Report template, from [AAU-Typst-Template](https://github.com/Naitsabot/AAU-Typst-Template) by Sebastian H. Lorenzen (MIT licence). Templates live in `templates/<name>/` (a `template.json` plus a `files/` folder), so you can add more. The packages the template needs (cetz, codly, hydra, mitex, oxifmt) are in `pkg/` and the Barlow and Source Sans Pro fonts in `fonts/`. The standard Typst fonts are in `fonts/typst/`. **Packages** (box icon) lists the bundled packages and inserts `#import "@preview/..."` at the cursor.

Any other `@preview` package is downloaded **by the server** from packages.typst.org the first time a signed-in user needs it, and kept in `pkgcache/` (so the browser never contacts a third party). Change the source with `PACKAGE_REGISTRY_URL`, or copy the `.tar.gz` of a package into `pkg/` to make it available without internet.

## Workspace: Canvas, Tasks, Timeline, Calendar, Surveys, Stats and Sources

Your home page and every team page have a switcher at the top: **Projects | Canvas | Tasks | Timeline | Calendar | Surveys | Stats | Sources** (the second row on a phone). The Dashboard, Favorites and Quick notes have no switcher (and no shortcuts for it), as they are about all your teams. **Projects** is the page you already know, with your projects and folders. The other seven are a shared workspace that belongs to the home page (only you can see it) or to the team (every member sees and edits it together, live). A project itself is only the editor again: it has no workspace tabs.

The workspace is kept in a hidden project of its own (it is never listed with your projects, and it cannot be opened with a code), so it is saved, backed up and synchronised like everything else. Deleting a team deletes its workspace.

### One set of data, several ways to look at it
Tasks, milestones and events are stored once, in the workspace, and every view reads the same records, so nothing is copied and nothing goes out of step:
- Give a task a due date on the **Tasks** board and it shows on the **Timeline** (a bar) and the **Calendar** (a deadline). Drag its bar in the Timeline and the dates change on the board and in the calendar.
- A **project** can be attached to a task or placed on the **Canvas** as a card that shows its first page, and opened from either.
- A **task card on the Canvas** is a live window onto the task: rename the task and the card follows, tick the card and the task moves to your done column. Deleting a task removes its cards and takes it off the to-do lists on the canvas.
- **Dates and times:** click one to pick it from a small month or a list of times. You can also type a time (`930` is 09:30), and use the arrow keys, Page Up and Page Down in the month.
- Changes appear for everyone who has the project open, immediately, and **Ctrl+Z / Ctrl+Shift+Z** undo and redo across all views (a whole drag is one step).

### Moving between views
- **Ctrl+1 … Ctrl+8** switch to Projects, Canvas, Tasks, Timeline, Calendar, Surveys, Stats and Sources, like tabs in a browser. Browsers keep Ctrl+1–9 and Ctrl+Tab for their own tabs, so a normal browser page often cannot see them (an installed web app can). **Alt+1 … Alt+8** and the plain number keys 1–8 always work, as does **Ctrl+K** (search and commands).
- **Tab** and **Shift+Tab** cycle to the next / previous view when nothing is being typed; Ctrl+Tab and Ctrl+PageDown/Up do the same where the browser allows.
- **?** lists every shortcut for the view you are in.

### The side bar
Every tab has a side bar of its own, with what you need there:
- **Canvas:** your boards (click one to go there), and the projects and tasks you can drag onto the canvas. A click puts one in the middle, or shows you where it is already (a ✓ means it is there).
- **Tasks:** click a person, a priority or a tag to see only those tasks; click it again for all of them. Below: how much of this week is done, and the stand-up.
- **Timeline:** milestones and late tasks (click one to go to it), and tasks without dates: drag one onto the day it starts.
- **Calendar:** a small month to click around in, what is coming up, and the calendar feed.
- **Surveys:** your surveys by whether they are open, with their number of answers.
- **Stats:** the days until the deadline, and links to the parts of the page.
- **Sources:** what you have read, the tags, and which project uses what.

Your **team** is at the top of each: click it to switch to another team (or your own projects) and stay on the same tab. **Drag the edge** to make the side bar wider or narrower; make it very narrow and it hides. The small arrow at the left edge brings it back, and a double-click on the edge gives it its normal size. Your browser remembers it. On a narrow window or a phone, the button next to the logo opens it.

### Canvas
An infinite board for gathering and arranging things (in the spirit of Milanote).
- **Cards:** notes (sticky notes, white cards or plain text, with a little Markdown: `**bold**`, `- lists`, `# heading`; **Aa** above the card has the text sizes, and the largest, *Title*, is bold), links, pictures, documents of the project, tasks / milestones / events, and groups (a labelled frame; moving a group moves what is inside it).
- **Make them:** double-click anywhere for a note, use the toolbar at the bottom, press **N** note, **T** text, **O** to-do list, **L** link, **G** group, **B** board, **C** column, **I** picture or file, **D** document, **K** task. Paste text, a web address or a picture (Ctrl+V), or drop pictures and files from your computer, projects and tasks from the side bar, or a link from another page. **K** starts a task right on the canvas: type it, **Enter** adds it and starts the next one below, **Esc** stops. A pasted list makes a task of each line. The task button in the toolbar also has milestones, events, and tasks that already exist. *Add tasks…* on a column (its menu or the button above it) puts them straight into the column.
- **To-do lists:** press **O** (or use the to-do button) and type: **Enter** adds the item and starts the next one, **Esc** or clicking elsewhere stops. There is no editing mode: click any text to change it, or *Add an item* to go on. **Backspace** at the start of an item joins it to the one above, and a pasted list becomes one item per line (bullets and `[ ]` / `[x]` boxes are understood).
  - **Drag an item** by the dots in front of it, within the list or to another list (or **Alt+↑ / ↓** while typing in it).
  - **Give an item a date or a person** with the buttons that show when the mouse is on it, and it becomes a real task: it shows in Tasks, Timeline and Calendar, and renaming it or ticking it off in one place does so everywhere. Items without a date or a person stay on the canvas only. Take both off again and the item is only text again, unless the task holds more (a description, tags, a checklist, …). *⋯ → Open details* shows the whole task.
  - **Finished items** move out of the way, under *Show 2 done*.
  - **Deleting** an item deletes its task too (**Ctrl+Z** brings both back), unless the task holds more than the list shows: then it stays in Tasks. Deleting a whole list keeps its tasks in Tasks. A copy of a list has the texts, not the tasks.
  - A note becomes a to-do list with *Make it a to-do list* in its menu, one item per line.
- **The bar above a selected card** has its colour (a new note has none), what you do most with that kind of card, and *⋯* with the rest: copy, duplicate, connect, order, *Make it a to-do list* and so on (the same menu as a right-click).
- **Task cards** show the name and only what there is to tell: the column when it is not the first or the done one, the date, priority, checklist, tags and people.
- **Look at a picture:** double-click it to see it in a large window; **Esc** or a click beside it closes the window. The buttons below it let you **Draw** on it and **Crop** it, and next to the cross you can download it (as it is, or as a PNG or JPG). Your change is saved as a new picture on that card only, so **Ctrl+Z** on the canvas brings the old one back.
- **Connect them:** select a card and drag from one of the dots on its edge to another card (or to empty space to start a new note there). Click a line to give it a label, colour or arrow style.
- **Move around:** scroll to pan, **Ctrl+scroll** or pinch to zoom toward the pointer, hold **Space** (or press **H**) to drag the canvas, **F** to fit everything (or the selection), and the overview map in the corner. The view is remembered per project and browser. When you zoom out, the titles of groups and columns grow, so you can still read them.
- **Arrange:** drag (cards snap to an 8-pixel grid; hold Alt to place freely), drag the handles to resize, rectangle-select, **Shift/Ctrl+click** to add to the selection, **Ctrl+A**, arrow keys to nudge, **Ctrl+C / X / V** and **Ctrl+D**, **Ctrl+G** to group, **Delete**. Right-click for a menu.
- **Boards:** a board is a small rounded tile with an icon, like an app on a phone, that opens into its own canvas and can hold anything the Canvas can hold, boards included. Press **B** or use the board button to add one, double-click it (or press Enter) to open it, and use **Esc** or the path at the top to go back up. Click the name under a tile to rename it. Drag cards onto a board tile, or onto a step of the path, to move them there; *Move to the parent board* is in the tile menu. Duplicating, copying or deleting a board includes everything inside it (deleting asks first). The JSON Canvas export writes the board you are in.

- **Columns:** a column is a tall card (press **C** or use the column button) that keeps the cards dropped into it in a neat stack under its title, with a counter. Drop a card on it and it takes the column's width and slots in where you let go; drag it out and the column shrinks again. A board in a column is a row with its name and how many cards it has. Drop a card on the middle of the row to put it inside that board, or near its edge to keep it next to it in the column. Moving a column moves its cards. Columns go inside columns too: drop one on another and it slots into the stack, one step narrower, with its own cards inside it. Groups and columns always stay behind the cards, so they never hide what is in them. A new board, column or group asks for its name first; *Cancel* there makes nothing. *Make it a plain group* in its menu turns it back into a normal group, and any group can be made a column the same way.
- **Together:** you see the pointers of other people on the canvas with their names.
- **JSON Canvas:** *⋯ → Export as JSON Canvas* saves the board as a `.canvas` file (the open format used by Obsidian and others); *Import* reads one back (links are checked, unknown parts are ignored, and the import can be undone in one step).

### Tasks
A Kanban board. Columns can be renamed, recoloured, reordered and marked as "done" columns; cards have a title, description (Markdown), priority, tags, assignees, start and due dates, a checklist, attached documents and links, and dependencies. Drag cards between columns and within them (by mouse or touch). The filter (people, tags, priority, search, hide done) applies to Tasks, Timeline and Calendar.
- **Add tasks:** press **N** or *New task* and type. **Enter** adds the task and starts the next one; click anywhere else, or press **Esc**, to stop.
- **Change a task on its card:** click the name to rename it (**F2** on a selected card), click the date or the people to change them, or use the buttons that show when the mouse is on the card. *⋯* and a right-click have the rest. A click anywhere else on the card opens the whole task. On a phone or tablet a tap always opens the task, and *⋯* is always there.
- **Tick it off:** the card stays where it is for a moment, so you can click again if it was the wrong one, and then moves to the done column. Done columns have the newest on top and show the last five; *Show more* has the rest.
- **Mine** shows only the tasks that are yours (when there are several of you). It is the same filter as your name in *Filter*. What you add while it is on is given to you.
- **The task window** shows what the task has. The rest are small buttons, such as *+ Description*, *+ Checklist* and *+ Priority*.

### Timeline
A Gantt chart of every task with dates, plus milestones. Drag a bar to move it, drag its ends to change the length, drag the dot on a bar to another bar to make a dependency (arrows turn red when a task starts before the one it waits for). With *Auto-shift* on, moving a task moves what depends on it. Zoom between days, weeks and months. Tasks without dates wait in a list at the bottom, and in the side bar: drag one onto the chart to schedule it. Progress is drawn on the bar; drag along the bar (or use the slider in the task) to set it.

### Calendar
Month, week and day views with lectures, exams, meetings and other events (all-day or timed, with a place, colour and repeat rule: daily, weekly, every two weeks, monthly, yearly, optionally on chosen weekdays and until a date), together with task deadlines and milestones. Drag on the grid to make an event, drag events to move or resize them; for a repeating event you choose whether a change applies to only that event or to the whole series. Dates are "wall-clock": a lecture at 10:00 is shown at 10:00 for everybody.

### Meetings and the meeting log
Give an event the type *Meeting* (or press **New meeting** under *Calendar, Meetings*) and its window has two texts: the **Agenda**, for what you want to talk about, and **What was said**. Several people can type in them at the same time.

- **Lists and so on:** `- ` or `1. ` starts a list and Enter makes the next point; `**bold**`, `*italic*`, `# headings` and links work too. You see them drawn when you are not typing. The description of every task and event works the same way.
- **A meeting that repeats**, such as a weekly one with your supervisor, has an agenda and notes for each day; go between the days with the arrows. A day shows the agenda you wrote for all of them until you change it for that day.
- **+ Task** next to a point makes a task of it.
- **Calendar, Meetings** lists all meetings with their agenda and notes: what is coming up, and then the earlier ones, newest first. The search looks in the notes too.
- **All of it in one document:** press *Put it in a project* there. Everything goes into a file `meeting-log.typ`, in a new project "Meeting log" or in one you have, for example your report. Write `#include "meeting-log.typ"` where it should be printed, such as in the appendix. The file is written again a few seconds after somebody changes a meeting, so change the text in the calendar and not in the file. The headings follow the language of your document (English or Danish).
- The notes are not in the calendar feed. The agenda is, as it is the description of the event (for a repeating meeting: the one for all days).

### Calendar feed (Google Calendar, Apple Calendar, Outlook)
**Feed** at the top of the Calendar creates a **private web address** for the project's events (lectures, exams, meetings, task deadlines, milestones). In Google Calendar choose *Other calendars → From URL* and paste it; Apple Calendar and Outlook have the same option ("Subscribe to calendar" / "From internet"). It is one-way (the project is the source) and needs no Google sign-in.
- Whoever has the address can read the feed, so treat it like a password. *Create a new link* makes a new address and stops the old one working. Only people who can edit the project can see or change the link.
- The address contains a random token, not the project code; the feed lists titles, dates, places and descriptions, never the project code or its files.
- Google refreshes subscribed calendars by itself, usually every few hours up to a day, so changes are not instant there.
- The time zone used for the feed is chosen in the feed dialog (your browser's zone by default).

### Stats
**Stats** shows how far the group has come, on one page (for a team, everyone's work together; on your home page, your own):
- **At the top:** the time left until the deadline (and how much of the time since work started is used), how long the report is in **normal pages** (2400 characters with spaces, the way AAU counts them) and words, tasks done of all tasks (with the ones overdue and due this week), and the time spent writing this week compared with last week, with how many days in a row somebody wrote.
- **Deadline and goal…** (everyone in the team sees the same): the deadline is a date or one of your milestones, *work started* is found by itself (the first task or the first writing) unless you set it, *the report* is the longest project unless you pick one, and a *page goal* adds a goal line to the chart and tells you how many pages a day it takes to get there, and when you'll reach it at the pace of the last two weeks. *Count pages as* picks **normal pages** or the AAU template's **main text pages** (the pages numbered 1, 2, 3 …, without the front pages, references and appendix). Main text pages are counted from the preview, so they show once the report has been open and compiled in your browser; the chart over time stays in normal pages.
- **Charts** (hover for the numbers of a day): how long the report is over time (the length is written down each day somebody opens Stats, so the line starts the first time you do), tasks over time (all tasks and done tasks, the gap is what is left), and time spent writing per day for each person.
- **Who did what:** per person, time writing, characters typed, tasks done and tasks still to do (the tasks they are assigned to).
- **Tasks** by column, by priority and by tag; **milestones** with how far away they are; **projects** with normal pages, words, headings, figures, tables, sources (entries in `.bib` files), open comments and versions saved; and which days of the week get written on.

### Sources
**Sources** is one list of the books, articles and websites your team has found, for all your projects (on your home page, a list of your own):
- **Add source:** type a title (the author's last name helps), or paste a DOI, an ISBN or the link of an article, and press *Find*. Choose the right one and its details are filled in. For a book, check that the year and edition are the ones of the copy you have. What cannot be found, such as a normal website, you fill in yourself. The server asks Crossref, Open Library and LIBRIS (the Swedish libraries, which have many Danish books); they see what is searched for, never by whom. **Import** takes a `.bib` file, pasted BibTeX, or the bibliography of one of your projects. What is in the list already is skipped.
- **Click a source** to see it beside the list (on a phone: in place of it): its notes and tags, the projects that have it, and whether you want to read it, are reading it or have read it. Everybody sees who has read what. Give a note its page number and it comes along when you put the note in a report (see [Citations](#citations)). The arrow keys go through the list.
- **Right-click a source**, or press *⋯* beside its title, to edit its details, go to its page, add it to a project, save it as a `.bib` file or delete it (it asks first, and Ctrl+Z brings it back).
- **From Zotero:** right-click a collection, choose *Export Collection* and the format *BibTeX*, and import that file. New sources do not come by themselves: export and import again. Read and highlight the PDFs in Zotero; here you keep a link to a source, not the PDF.
- **Add to project** puts a source in that project's `.bib` file, ready to cite with `@key`, and never twice. Tick several to add them together, save them as a `.bib` file, or delete them.
- **Is it used?** Each source says *not added*, *not cited* or *cited 3×*. *Not cited yet* in the side bar shows what you added to a project but never cite. Beside the list you see it for each project, with the `@key` to cite it by: click the key to copy it.
- **Tags** and the search find things again; the search also looks in the notes. *By tag* in the sort menu puts the list under a heading for each tag, such as the themes of your theory chapter; a source with two tags is under both. <kbd>N</kbd> adds a source, <kbd>/</kbd> goes to the search.
- Deleting a source (Ctrl/Cmd+Z brings it back) does not take it out of the projects that have it.

### Stand-up
**Stand-up** at the top of Tasks (or *Start the stand-up* in <kbd>Ctrl</kbd>+<kbd>K</kbd>) goes through the day as a slideshow, made for a short morning meeting on a shared screen:
- **Overview:** the date, the next milestone, and how many tasks were done since the last workday, are in progress, are due today or are late.
- **Today and this week:** today's events, milestones and deadlines, and the next 7 days.
- **Needs attention:** late tasks, and tasks that wait on a task that is not done yet (only shown when there are any).
- **One slide per person:** what they finished since the last workday (on a Monday: since Friday), what they are working on, and their deadlines this week, with a timer so nobody talks for too long.
- **Nobody has these yet:** tasks that are in progress or due this week but not given to anyone.

Click a task to open it and change it right there; the slides update as you go. Use the arrow keys or <kbd>Space</kbd> to move, <kbd>F</kbd> for full screen and <kbd>Esc</kbd> to close.

### Who sees what
On the home page, only you. On a team page, every team member (and nobody else: not people who merely hold the code of one of the team's projects). There is no view-only mode for the workspace.

## Surveys (like Google Forms, with the results inside your report)

The **Surveys** tab (Ctrl+6) lets you build a questionnaire, share a link, collect answers and show them in your Typst report with a Reload button.

### Make a survey
- Press **New survey** and start from a blank survey or a template (Feedback, Course evaluation, Usability test with the SUS questions, Interview sign-up).
- Question types: short answer, paragraph, multiple choice, checkboxes, dropdown, scale (1 to 5, 0 to 10, with labels), number (min, max, whole numbers), date, text file and heading. Multiple choice can have an "Other" box. Questions can be required, reordered by dragging, duplicated and given a short **report name** (the key you use in Typst).
- **Text file:** people drop in a text file (or pick one), like a game's log or a CSV, up to 2 MB. Under **Answers**, click a file name in **Individual** to download it, or **Download → Sent files (.zip)** to get them all. In the report the question shows the file names.
- The questions are stored in the workspace, so everyone who can use it (you, or the whole team) builds the survey together, live, and Ctrl+Z works.

### Share it
- **Share and settings → Link** switches on a public link (`/s/<random>`). Anybody with the link can answer without an account; the page is plain, works on phones and never shows your project. **Regenerate** gives a new link and stops the old one; **Off** removes it.
- Settings: open/closed, close after a number of answers or on a date, one answer per browser, require an AAU sign-in (the answer is still stored without a name), about how many minutes it takes (shown at the top), a "thank you" text, colour, shuffle options and allowing another answer.
- **Consent form:** under Share and settings, pick one of your projects and the site attaches a PDF of it. People see a link to it at the top of the form and must tick that they agree before they can send. Change the project later? Click **Update or change** to make a new PDF.
- Answers are stored on the server (the `surveys/` folder), not in the workspace, so they are not in git or in exports. They reach a project only when you add the data file to it. Spam is limited by a hidden field and a rate limit.

### Look at the answers
**Answers** shows a summary per question (bars for choices, mean, median and spread for scales, a list for text) or every answer in a table, newest first. Download as CSV (comma or semicolon for Excel) or JSON; delete one answer or all of them.

### Show the answers in your report
- **In your report → Add to a project** writes a file `survey-<name>.typ` into a project of yours (or of your team) with the answers and ready-made Typst helpers. The server writes it, so it appears live for everybody who has the project open. The panel lists every project that uses the survey, with a **Reload data** button for each and **Reload in all projects**. **Remove** takes the survey out of a project again (its data file is deleted there). Inside the project, the survey button above the preview also has **Add to the report…**: pick charts of every question (two side by side, each under its question), the overview, the number of responses, the table of every response, or a chart, table or list of one question, and it goes into the file you have open, below the line with the cursor. The line that loads the data file (`#import "/survey-lunch.typ" as lunch`) is added at the top of that file when it is not there yet, so you never have to go back to the Surveys tab for this. Each data file suggests its own name to load it as (from its file name, so two surveys with similar titles, or the same title, never get the same one), and when the file already loads a survey, the pieces use the name it loads it under. Then use it in any document: `#import "/survey-lunch.typ" as lunch`, `#lunch.overview()`, `#lunch.charts()` (a chart of every question; `columns: 1` for one per row, `text: 0` to leave out written answers), `#lunch.bars("eat")`, `#lunch.table-of("eat")`, `#lunch.stats("satisfied")`, `#lunch.answers("comments")`, `#lunch.data-table()`, `#lunch.sus()` and so on. The panel has snippets to copy (paste them in the project where the results belong).
- **Reload data**, or the survey button above the preview inside the project (it appears when the project contains survey data, with a number for new answers), rewrites that file with the latest answers; the preview then recompiles. The button works for any survey from your home workspace or from the teams you are in. It is manual on purpose, so a report never changes while you are reading it. The file starts with a comment line that says how many answers it has and when it was made. Do not edit it by hand: it is replaced on every reload. Tick **Include every individual answer** to get a table of all answers.

### Safety
Answers are plain data in the Typst file (never code), questions and answers are length-limited, and the public page has a strict content security policy and no scripts from elsewhere.

## Screenplays (.final)

A `.final` file is a screenplay. It opens in a writing view that shows **one sheet of paper per document**, and the real pages (Courier Prime 12 pt, US Letter or A4, the usual margins) are made by Typst and shown in the preview on the right, as one script. "Writing first, formatting second": you pick an element type and write; the layout is done for you.

### The Screenplay panel
When your project contains a `.final` file, an extra icon appears in the left rail under **Outline**. It opens the Screenplay panel, which is the whole control centre for the script:
- **Binder:** the Documents tree (only shown once the script has more than one document), with the scenes listed below it.
- **Title page**, **Characters**, **Locations**, **Notes**, **Outline** and **Export**, as buttons along the top of the panel. **Scenes** shows scene cards with a summary, a status (draft, revise, final...), an optional scene number and arrows to move a scene with everything in it.
- **Characters with pictures, on the canvas:** click a character's round picture (the first letter until you choose one) to give them a picture. The board button next to a character puts them on the canvas of the project's team (or your own canvas): the card there shows the picture along its whole left side, and next to it how much they speak, *Who they are* and the notes, straight from the script. Changes made on either side show on the other: double-click the card on the canvas and write right there (the picture gets buttons to change or remove it; click outside or press **Esc** when you are done). *Open the script*, in the buttons above the card, takes you back.
- **Notes on the canvas:** in **Notes**, *Link to the canvas…* picks a board, a group or a column on the canvas of the project's team (or your own), or makes a new board. From then on the script's notes are the notes there: add, edit or delete them in either place and the other follows, so you can fill a notes board (or a group) on the canvas and see it next to the script. Notes the script already had move there, and a group grows to fit them. *Open on the canvas* takes you there, and *Unlink* leaves the notes on the canvas.
- Everything is a normal menu inside the page. No browser pop-ups are used anywhere in the editor.

### Start one
- **New project, Screenplay** gives a project with a sample script (`script.final`), the layout file `screenplay.typ` and a `main.typ` that puts the pages together. It opens in the script; the preview on the right still builds `main.typ`.
- **Any project:** add a file whose name ends in `.final` (for example `story.final`). The layout file `screenplay.typ` is added automatically the first time, and **Export, Add to main.typ** inserts the two lines that build the pages.
- **Import:** drop a `.final` or a `.fountain` file on the home page (it becomes a Screenplay project), or upload one into a project (a `.fountain` file is converted to a `.final` file).

### Writing
- Element types: scene heading, action, character, parenthetical, dialogue, transition and centred text. The box in the toolbar shows the type of the paragraph you are in and changes it.
- **Enter** moves on to what normally comes next (scene heading, action; action, action; character, dialogue; dialogue, character), **Enter on an empty paragraph** changes its type, **Tab** at the end of a paragraph adds the next type, **Tab** or **Shift+Tab** on an empty paragraph steps through the types. **Shift+Enter** is a line break inside a paragraph.
- **Ctrl/Cmd+Shift+1 to 7** set the type directly, **Ctrl/Cmd+Shift+E** opens a list of the types. Typing `INT.` or `EXT.` at the start of an action makes it a scene heading; typing `(` in an empty dialogue makes a parenthetical.
- Suggestions pop up for character names (and extensions such as (V.O.) and (O.S.)), for INT./EXT., places and times of day in scene headings, and for transitions. Press Tab or Enter to take one, Esc to hide the list.
- Bold, italic and underline work with Ctrl/Cmd+B, I and U. Undo and redo are per person, so you never undo a colleague's writing.
- **Highlighter:** select some text and click the marker in the toolbar to colour it yellow, green, pink or blue, or to take the colour away. **Ctrl/Cmd+Shift+H** uses the last colour you picked, and takes it away again when the text already has it. Highlights show in the preview and the PDF too; untick **Print highlights** under Export to leave them out, for example for a clean copy to hand in.
- Copy, cut and paste work across paragraphs and keep their types. Pasting Fountain text from another program is understood.
- **Co-writing:** everyone in the project can write at the same time; you see where others are (a coloured edge and their name on the paragraph). Two people typing in different paragraphs, or in the same one, merge without losing anything.
- Dual dialogue: put the cursor in a speech and press **Dual**; it is shown next to the speech before it.

### Documents (like Scrivener)
One `.final` can hold many **documents** and **folders**. Each document is its own sheet in the writing view, with its title on top; the Typst preview and the export still make one continuous script.
- **Folders hold no text.** A folder is a heading for the documents inside it: it is shown as a divider, not as a sheet, and you cannot type in it. Click a folder (in the script or in the tree) to fold or unfold what is inside it. If an older file has text under a folder, it is moved into a document called "Text" inside that folder (or removed if it was empty) when the file is opened.
- **Add:** the **+** button of the Documents tree (or right-click a document) gives *New document inside*, *New folder inside* and *Split the document here* (cuts the document at the cursor). The panel's menu has **One document per scene**, which asks first and does not change the script itself.
- **Rename:** double-click a name (in the tree, or the title above a sheet), or use *Rename* in the menu.
- **Reorder:** drag a document onto another (top edge: before it, bottom edge: after it, middle: inside it). Or use the menu (*Move up*, *Move down*, *Move out*, *Move inside the one above*), or **Alt+Up/Down** on the focused row. A document moves with everything nested in it.
- **Remove:** *Remove the divider* joins the text to the document above; *Delete* removes the document and its text (Ctrl/Cmd+Z brings it back).
- **Expand all / Collapse all** folders are in the panel menu. The eye button above the tree switches to editing one document at a time (the one you click in the tree); switch it off and the whole script is shown again, one sheet per document.
- Fountain export writes the documents as `#` sections and Fountain import reads `#` sections as documents. Old `.final` files without documents work as before.

### Production formatting (Export)
Scene numbers in both margins (or your own numbers per scene), bold scene headings, one or two blank lines before a scene heading, page numbers, **(MORE)** and **NAME (CONT'D)** when a speech continues on the next page, **(CONT'D)** when the same character speaks again, a title page (title, credit, author, based on, contact, draft, date, copyright), highlights printed or left out, and US Letter or A4. Pages and breaks are decided by Typst, so the preview is exactly what you export.

### Files and other programs
- **Download .final** is the file itself: plain JSON that Typst reads directly (`#screenplay(json("script.final"))`). It is stored one paragraph per line, which is also why simultaneous writing merges cleanly. Inside the text, formatting is written as in Fountain (`**bold**`, `*italic*`, `_underline_`) and a highlight as `{=y}text{=}` (`y`, `g`, `p` or `b` for the colour).
- **Download Fountain** gives a `.fountain` text file that Final Draft, Highland, Fade In, WriterDuet and others can open or import. `.fountain` files can be imported the other way. Fountain has no highlights, so they are left out.
- **Use it in a report:** two lines of Typst put the script (or a scene, with your own code around it) into any Typst document: the Export panel has a **Copy** button and an **Add to main.typ** button. In a report, `#screenplay(json("/script.final"), heading: [Manuscript])` puts a chapter heading at the top of the script's title page, or, with `title-page: false` (no title page), at the top of the first page of the script (the script's pages are pages of their own, so a heading written above it would be on the page before). The heading is a real one: numbered like the others (an appendix letter in the AAU appendix) and in the table of contents. A report with an older copy of `screenplay.typ` needs the new one for this (copy it again from the screenplay project).
- **Text** (toolbar) shows the raw `.final` file in the normal code editor. If someone breaks the file by hand, the editor explains what is wrong and offers to repair it instead of showing a blank page.
- You may edit `screenplay.typ` to change the look. The editor only replaces it when the editor comes with a newer version of the layout (as it did for highlights); your copy is then kept as `screenplay-old.typ`. The Courier Prime font (SIL Open Font License) is included.

### Not built yet
Corkboard view and snapshots of earlier drafts are not built yet (use the project's automatic versions for older drafts).

### Long documents
Long documents (screenplays, theses, reports of 100 pages) are compiled beside the page, so typing stays smooth meanwhile, and after an edit only what changed is made again and redrawn. Big pictures are made smaller for the preview only: the PDF always gets the originals. A browser tab you are not looking at waits with its preview until you come back to it.

If a project still feels slow, reload the page first: a tab that was open while the editor was updated keeps the old version until then.

## Poke, Wrapped and contributions

- **Poke:** people who share a team can poke each other (a button next to every member in Team settings and in Contributions). The other person sees it on their Dashboard and can poke back. Limits: one poke per person every 10 minutes, 30 per hour. Everybody can switch pokes off in Settings.
- **Wrapped:** the "Wrapped" button (a blue, softly shining button in the left menu) only shows at the end of a semester: from 21 December until the end of February, and from 22 May until the end of August. It tells you about the semester that just ended (January-June or July-December): time spent writing and reading, characters and words, your top projects, the language you wrote most in, and which packages you are the biggest fan of ("#4 biggest fan of diatypst"). The language comes from `#set text(lang: "...")` in the project, or is guessed (Danish or English) from the text. Package rankings count how many of your projects use a package and compare you with the other people on the site; nobody else is named.
- **Contributions:** every team has a Contributions button with a heatmap of the last 26 weeks, for the team and for each member (characters typed per day).
- **What is counted:** the server counts the characters typed into projects and the minutes in which somebody typed, per person, project and day, in `data.json`. It does not store what was typed. Minutes in which you read or review without typing count too: the project has to be on your screen, and you have to have scrolled, clicked, pressed a key or moved the mouse in the last 5 minutes. Only your own Wrapped shows reading time; Contributions and Stats show your teammates typing only. Reading is counted since the end of December 2026, and only in projects you can edit. Days are cut at midnight in the time zone `STATS_TZ` (default `Europe/Copenhagen`). Entries older than 400 days are removed, and deleting an account removes its counts.
