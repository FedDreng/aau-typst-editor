// The page's JavaScript as a whole. All files in page/js share one set of names, so two functions
// with the same name in two files do not give an error: the last one silently replaces the first.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');

const { buildPage } = require('../server/page-build.js');

const root = path.join(__dirname, '..');
const { html } = buildPage(path.join(root, 'page/index.html'), root);
const scripts = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map(
  (m) => m[1],
);

test('the JavaScript of the page can be read', () => {
  assert.ok(scripts.length);
  for (const code of scripts) new vm.Script(code);
});

test('no two functions of the page have the same name', () => {
  const seen = new Set(),
    twice = [];
  for (const code of scripts)
    // functions that start at the beginning of a line are not inside another one
    for (const [, name] of code.matchAll(/^(?:async )?function\*? ?([\w$]+)/gm)) {
      if (seen.has(name)) twice.push(name);
      seen.add(name);
    }
  assert.ok(seen.size > 500);
  assert.deepEqual(twice, []);
});
