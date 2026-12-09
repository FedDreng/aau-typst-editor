// Builds the two browser bundles in the top folder from the files in this folder:
//   ../collab.js        from collab-entry.js (the code editor, live editing, autocomplete, spelling)
//   ../spell-worker.js  from spell-worker.js (the spell checker, run in a Web Worker)
// and their compressed copies (.br), which the server sends to browsers that accept them.
//
// Run it with `npm install` once and then `npm run build`, in this folder (see README.md).

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const top = path.join(__dirname, '..');

// The comment at the top of each bundle says which libraries are inside. If you add a library,
// add it here and to ../THIRD-PARTY-NOTICES.md.
const bundles = [
  {
    entry: 'collab-entry.js',
    out: 'collab.js',
    banner:
      '/*! AAU Typst Editor editor bundle. Contains CodeMirror 6, Lezer, style-mod, w3c-keyname, crelt (MIT, Marijn Haverbeke and others), Yjs, lib0, y-protocols, y-websocket, y-codemirror.next (MIT, Kevin Jahns), @replit/codemirror-vim (MIT, Marijn Haverbeke and others) and jsdiff (BSD-3-Clause, Kevin Decker). Built from src/ (see src/README.md). Licence texts: THIRD-PARTY-NOTICES.md, https://github.com/FedDreng/aau-typst-editor */',
  },
  {
    entry: 'spell-worker.js',
    out: 'spell-worker.js',
    banner:
      '/*! AAU Typst Editor spell checker. Contains nspell (MIT, Titus Wormer) and is-buffer (MIT, Feross Aboukhadijeh). Built from src/ (see src/README.md). Licence texts: THIRD-PARTY-NOTICES.md, https://github.com/FedDreng/aau-typst-editor */',
  },
];

for (const b of bundles) {
  const outfile = path.join(top, b.out);
  esbuild.buildSync({
    entryPoints: [path.join(__dirname, b.entry)],
    bundle: true,
    minify: true,
    format: 'iife', // a plain script that runs on its own, not a module
    banner: { js: b.banner },
    outfile,
  });
  // Make the compressed copy again, so the server never sends an old one
  const br = zlib.brotliCompressSync(fs.readFileSync(outfile), {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  fs.writeFileSync(outfile + '.br', br);
  console.log(`${b.out}: ${fs.statSync(outfile).size} bytes, ${br.length} compressed`);
}
