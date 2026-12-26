<div align="center">

<a href="https://typstaau.online"><img src=".github/readme/banner.png" alt="AAU Typst Editor: write Typst reports together, live, in the browser" width="100%"></a>

<br>

<a href="https://typstaau.online"><img src=".github/readme/globe.svg" width="16" height="16" alt=""> <b>Open the editor</b></a>
&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="https://typstaau.online/docs"><img src=".github/readme/docs.svg" width="16" height="16" alt=""> <b>Documentation</b></a>
&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="DEPLOY.md"><img src=".github/readme/code.svg" width="16" height="16" alt=""> <b>Host your own</b></a>

<br>

<sub><b>Nothing to install</b> &nbsp;·&nbsp; <b>Compiles in your browser</b> &nbsp;·&nbsp; <b>Free for AAU students</b> &nbsp;·&nbsp; <b>Run your own in minutes</b></sub>

<br><br>

<img src=".github/readme/hero.gif" alt="A 40-second tour: writing Typst with a live preview, then the canvas, calendar, surveys and screenplays" width="100%">

</div>

> [!IMPORTANT]
> **This is an unofficial student project.** It is not made, run, endorsed or supported by Aalborg University (AAU), and it is not affiliated with Typst or Typst GmbH. "AAU" and "Typst" are only used to say what it is for.
>
> **It is 100% vibe coded with [Claude](https://claude.ai).** Every line was written by an AI, with a human steering.

## What it does

<table>
<tr>
<td width="50%" valign="top">
<img src=".github/readme/write.svg" width="22" height="22" alt=""><br>
<b>Live Typst preview</b><br>
Errors underlined in place, autocomplete, spell check, citations from your <code>.bib</code>, and double-click the preview to jump to the source.
</td>
<td width="50%" valign="top">
<img src=".github/readme/together.svg" width="22" height="22" alt=""><br>
<b>Write together</b><br>
Everyone types at once and sees each other. Teams, invitations, edit, view and supervisor links, comments and chat.
</td>
</tr>
<tr>
<td valign="top">
<img src=".github/readme/history.svg" width="22" height="22" alt=""><br>
<b>History and GitHub</b><br>
Every project keeps its own git history, and can push to and pull from a GitHub repository.
</td>
<td valign="top">
<img src=".github/readme/plan.svg" width="22" height="22" alt=""><br>
<b>Plan the project</b><br>
A shared canvas, a Kanban board, a Gantt timeline and a calendar you can subscribe to, all on the same data.
</td>
</tr>
<tr>
<td valign="top">
<img src=".github/readme/surveys.svg" width="22" height="22" alt=""><br>
<b>Surveys</b><br>
Build a questionnaire, share a link, and put the answers straight into your report.
</td>
<td valign="top">
<img src=".github/readme/screenplay.svg" width="22" height="22" alt=""><br>
<b>Screenplays</b><br>
A proper script view, with Typst doing the layout.
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<img src=".github/readme/screenshots/timeline.png" alt="Timeline: a Gantt chart of the team's tasks with dependencies and a milestone"><br>
<b>Timeline:</b> tasks with dates as a Gantt chart, with dependencies and milestones.
</td>
<td width="50%" valign="top">
<img src=".github/readme/screenshots/calendar.png" alt="Calendar: a month view with tasks, meetings and the hand-in"><br>
<b>Calendar:</b> lectures, meetings and deadlines, also as a feed for your own calendar app.
</td>
</tr>
<tr>
<td valign="top">
<img src=".github/readme/screenshots/screenplay.png" alt="Screenplay: the script view next to the pages Typst makes"><br>
<b>Screenplays:</b> write in a script view, and Typst makes the pages.
</td>
<td valign="top">
<img src=".github/readme/screenshots/canvas.png" alt="Canvas: notes, a task and a milestone on a shared board"><br>
<b>Canvas:</b> notes, links, pictures and live task cards on one shared board.
</td>
</tr>
</table>

Everything is listed on [Features and shortcuts](FEATURES.md).

## Use it

Go to **https://typstaau.online**, sign up with your `@student.aau.dk` address, and start writing. There is nothing to install.

## Run your own copy

One Node.js program, no database, no `npm install`. You need [Node.js 20+](https://nodejs.org) and [git](https://git-scm.com).

```bash
git clone https://github.com/FedDreng/aau-typst-editor.git
cd aau-typst-editor
node server.js
```

Open http://localhost:8001 and create an account. (On Windows you can also double-click `start.bat`, on Mac or Linux run `./start.sh`.) Data is kept in the folder, or wherever `DATA_DIR` points. Update with `git pull` and start it again.

**Putting it online for your group?** The [hosting guide](DEPLOY.md) takes a fresh Ubuntu 24.04 server to https, a firewall, email codes, automatic updates and nightly backups, step by step.

## Under the hood

```mermaid
flowchart LR
  subgraph B["Your browser"]
    E["Editor<br/>CodeMirror 6"] --> C["Typst compiler<br/>WebAssembly"]
    C --> P["Live preview"]
  end
  E <-->|"live edits (Yjs)<br/>over a WebSocket"| S["Node.js server"]
  S --> D[("Data folder<br/>projects, files,<br/>git history")]
  S <-->|"push and pull"| G["GitHub"]
  S -->|"packages, once"| T["packages.typst.org"]
```

The server's own code is in [`server/`](server/README.md), one short file per topic. The web page is in [`page/`](page/README.md): its HTML, styles and script, again one file per topic. **Want to change it?** [Changing the code](DEVELOPING.md) shows where everything is and how it fits together.

Typst runs **in each student's browser**, so the server only syncs keystrokes and stores files: one small virtual machine is enough for a whole class. Everything the page needs (compiler, fonts, packages) comes from your own server, never from a third party.

## Documentation

- **[Features and shortcuts](FEATURES.md):** everything it can do, and every keyboard shortcut.
- **[Using the editor](GUIDE.md):** the full guide for students.
- **[Hosting your own](DEPLOY.md):** server setup, every setting, admin tools and how it is secured. Also how to [keep it alive](DEPLOY.md#keeping-it-alive), move it and hand it over.
- **[Changing the code](DEVELOPING.md):** for programmers: what is where, how it works, and how to make it your own.

The same pages are on the website at [typstaau.online/docs](https://typstaau.online/docs).

## Credits and licence

**No rights reserved.** The editor's own code is released into the public domain with [the Unlicense](LICENSE): use it, copy it, change it, host it, no permission or credit needed.

It stands on other people's work, which keeps its own licence and credit:

- **[AAU-Typst-Template](https://github.com/Naitsabot/AAU-Typst-Template)** by Sebastian H. Lorenzen ([@Naitsabot](https://github.com/Naitsabot)) is the built-in AAU Quick Report template, bundled unchanged (MIT, `templates/aau-quick-report/LICENSE`). If you like it, give that repo a star.
- **[Typst](https://typst.app)** and **[typst.ts](https://github.com/Myriad-Dreamin/typst.ts)** compile your documents in the browser (Apache-2.0).
- **[CodeMirror 6](https://codemirror.net)**, **[Yjs](https://yjs.dev)**, **[ws](https://github.com/websockets/ws)**, **[isomorphic-git](https://isomorphic-git.org)**, **[nspell](https://github.com/wooorm/nspell)**, **[Nodemailer](https://nodemailer.com)** and a few smaller libraries (MIT, BSD, ISC, Apache-2.0).
- **Fonts** (SIL Open Font License): Barlow, Source Sans Pro, Atkinson Hyperlegible Mono, Courier Prime, OpenDyslexic and the Typst default fonts.
- **Spell-check dictionaries** for English, Danish, German, Norwegian, French and Spanish, each under its own licence in `dict/`.

Every licence text and copyright notice is in **[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)** or next to the files it covers. The AAU logos in the template, and the names "AAU" and "Typst", belong to their owners and are not covered by any licence here.

<br>

<div align="center">
<img src="icons/icon-64.png" width="32" height="32" alt=""><br>
<sub>Made by students in Aalborg, with <a href="https://claude.ai">Claude</a>. Not an official AAU or Typst product.</sub>
</div>
