/*
 * Puts the editor page together from the files in page/ (see page/README.md).
 *
 * page/index.html holds the page's HTML. Inside its <script> are lines such as
 *   // include js/app/start.js
 * (and inside its <style> the same as a CSS comment), and each of those lines
 * is replaced by the file it names, so the browser still gets one page with
 * one stylesheet and one script. A file can include other files the same way;
 * the path is relative to the file the line is in.
 */

const fs = require('fs');
const path = require('path');

// a line that is only `// include <path>` or `/* include <path> */`
const INCLUDE = /^[ \t]*(?:\/\/ include (\S+)|\/\* include (\S+) \*\/)[ \t]*$/gm;

// Returns the whole page as text, and the list of files it was made from (to notice changes).
// Included files must be .css or .js files inside `root`.
function buildPage(indexFile, root) {
  const files = [];
  const read = (file, depth) => {
    files.push(file);
    const text = fs.readFileSync(file, 'utf8');
    return text.replace(new RegExp(INCLUDE.source, 'gm'), (line, a, b) => {
      const target = path.resolve(path.dirname(file), a || b);
      const rel = path.relative(root, target);
      if (depth > 3) throw new Error('includes nested too deeply at ' + line.trim());
      if (!/\.(css|js)$/.test(target) || rel.startsWith('..') || path.isAbsolute(rel))
        throw new Error('cannot include ' + (a || b) + ' (from ' + path.relative(root, file) + ')');
      let inner = read(target, depth + 1);
      // the page's script is not in strict mode, so a shared file's 'use strict' is left out
      if (target.endsWith('.js')) inner = inner.replace(/^'use strict';/, '');
      return inner.replace(/\n$/, '');
    });
  };
  const html = read(indexFile, 0);
  return { html, files };
}

module.exports = { buildPage };
