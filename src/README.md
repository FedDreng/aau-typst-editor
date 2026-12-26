# src/

Readable source for the parts of the page that are bundled or shared. Nothing in this folder is sent to the browser as it is.

| File | Ends up in | What it does |
| --- | --- | --- |
| [`collab-entry.js`](collab-entry.js) | `../collab.js` | The code editor (CodeMirror 6) wired to live editing (Yjs): `window.Collab.makeEditor(...)` and the other functions the page calls (comment marks, compiler errors, bookmarks, Vim keys). |
| [`typst-complete.js`](typst-complete.js) | `../collab.js` | Autocomplete for Typst: functions, keywords, parameters and their values, file names, labels, citations. |
| [`autocorrect.js`](autocorrect.js) | `../collab.js` | Fixes common typos as you type (`teh` → `the`), only in prose, never in code. |
| [`spellcheck.js`](spellcheck.js) | `../collab.js` | Wavy lines under misspelt words, and the menu with suggestions. The checking itself runs in the spell worker. |
| [`spell-worker.js`](spell-worker.js) | `../spell-worker.js` | The spell checker (nspell) in a Web Worker, so typing never waits for a dictionary. |
| [`build.js`](build.js), `package.json`, `package-lock.json` | | Build the two bundles above (see below). |
| [`wslib.js`](wslib.js) | the page, and the server | Dates, repeating events and the `.ics` calendar feed. |
| [`svlib.js`](svlib.js) | the page, and the server | Survey questions: checking answers, summaries, CSV and the Typst data file. |
| [`biblib.js`](biblib.js) | the page, and the server | BibTeX: reading and writing it, knowing the same source again, and adding sources to a `.bib` file. |
| [`finallib.js`](finallib.js) | the page | The `.final` screenplay format: reading, writing, Fountain conversion and script statistics. Plain JavaScript, so it also runs in Node.js. |

The last four are plain scripts with no build step: the page includes them with an include line (see [`../page/README.md`](../page/README.md)), and the server loads `wslib.js`, `svlib.js` and `biblib.js` with `require`. Change them and reload.

## The two bundles

`collab.js` and `spell-worker.js` (in the top folder) are built from these files together with the libraries they `import`. The server sends them to the browser as they are, so **a change in `src/` only reaches the browser after a rebuild.** The libraries inside and their licences are listed in [`../THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md).

They are not minified, so you can read them: real names, one statement per line, and each part starts with a comment naming the file it came from (`// node_modules/yjs/dist/yjs.mjs`, `// typst-complete.js`). Our own code comes last. The build leaves comments out, so read our files here, where they are explained. Browsers get the compressed `.br` copies: 270 KB for `collab.js` (176 KB if it were minified), downloaded once per release and then cached.

### Rebuilding

You need Node.js and npm (only for this; the server itself never needs `npm install`). In this folder:

```bash
npm install
```

```bash
npm run build
```

- `npm install` puts esbuild and the libraries in `src/node_modules/` (about 40 MB, never committed). Their exact versions are pinned in `package.json` and `package-lock.json`, so building files you have not changed gives exactly the `collab.js` and `spell-worker.js` that are in the repository.
- `npm run build` runs [`build.js`](build.js). It writes both bundles to the top folder, puts a comment at the top of each (what it is, that it is generated, which libraries are inside), and makes their `.br` copies again.

Then start the server and try what you changed, and the things that are easy to break: typing, live editing in two windows, autocomplete, spell checking, Vim keys, bookmarks and comments. The page loads `collab.js?v=<fingerprint>`, so browsers pick up a new build at once.

### Updating a library

1. `npm install <name>@<version>` in this folder, then `npm run build`, and test as above.
2. Keep Yjs compatible with the one the server uses (see [`../vendor/README.md`](../vendor/README.md)).
3. If you add a library, add it to the comment in `build.js` and to `../THIRD-PARTY-NOTICES.md`.

## Formatting

[Prettier](https://prettier.io), with the settings in [`../.prettierrc.json`](../.prettierrc.json): run `npx prettier --write .` in the top folder.
