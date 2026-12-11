// Builds the two browser bundles in the top folder from the files in this folder:
//   ../collab.js        from collab-entry.js (code editor, live editing, autocomplete, spelling)
//   ../spell-worker.js  from spell-worker.js (the spell checker, run in a Web Worker)
// and their compressed copies (.br), which the server sends to browsers that accept them.
//
// Run it with `npm install` once and then `npm run build`, in this folder (see README.md).

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const top = path.join(__dirname, '..');

// The comment at the top of each bundle says what it is, where its source is and which libraries
// are inside. If you add a library, add it here and to ../THIRD-PARTY-NOTICES.md.
const LICENCES =
  'Licence texts: THIRD-PARTY-NOTICES.md, https://github.com/FedDreng/aau-typst-editor';
const bundles = [
  {
    entry: 'collab-entry.js',
    out: 'collab.js',
    banner: [
      'collab.js: the code editor of AAU Typst Editor (CodeMirror 6) with live editing (Yjs),',
      'autocomplete, auto-correct and spell checking. The page uses it through window.Collab.',
      '',
      'GENERATED FILE, do not edit it here. src/build.js builds it from the files in src/ (see',
      'src/README.md). Each part starts with a comment naming the file it came from, such as',
      '"// node_modules/yjs/dist/yjs.mjs". Our own code is at the end (collab-entry.js,',
      'typst-complete.js, autocorrect.js, spellcheck.js); the build leaves comments out, so read',
      'those files in src/, where they are explained.',
      '',
      'Libraries inside: CodeMirror 6, Lezer, style-mod, w3c-keyname, crelt (MIT, Marijn',
      'Haverbeke and others), Yjs, lib0, y-protocols, y-websocket, y-codemirror.next (MIT, Kevin',
      'Jahns), @replit/codemirror-vim (MIT, Marijn Haverbeke and others) and jsdiff',
      '(BSD-3-Clause, Kevin Decker).',
      LICENCES,
    ],
  },
  {
    entry: 'spell-worker.js',
    out: 'spell-worker.js',
    banner: [
      'spell-worker.js: the spell checker of AAU Typst Editor, run in a Web Worker so typing never',
      'waits for it (see src/spellcheck.js for the part in the editor).',
      '',
      'GENERATED FILE, do not edit it here. src/build.js builds it from src/spell-worker.js (see',
      'src/README.md). Each part starts with a comment naming the file it came from. Our own code',
      'is at the end; the build leaves comments out, so read src/spell-worker.js, where it is',
      'explained.',
      '',
      'Libraries inside: nspell (MIT, Titus Wormer) and is-buffer (MIT, Feross Aboukhadijeh).',
      LICENCES,
    ],
  },
];

for (const b of bundles) {
  const outfile = path.join(top, b.out);
  esbuild.buildSync({
    entryPoints: [path.join(__dirname, b.entry)],
    bundle: true,
    // Not minified, so the bundle stays readable: real names, one statement per line, and a
    // comment at the start of each file in it. Browsers get the compressed copy (.br): 270 KB
    // for collab.js instead of 176 KB minified, downloaded once per release and then cached.
    minify: false,
    format: 'iife', // a plain script that runs on its own, not a module
    banner: { js: '/*!\n' + b.banner.map((l) => (l ? ' * ' + l : ' *')).join('\n') + '\n */' },
    outfile,
  });
  // Make the compressed copy again, so the server never sends an old one
  const br = zlib.brotliCompressSync(fs.readFileSync(outfile), {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  fs.writeFileSync(outfile + '.br', br);
  console.log(`${b.out}: ${fs.statSync(outfile).size} bytes, ${br.length} compressed`);
}
