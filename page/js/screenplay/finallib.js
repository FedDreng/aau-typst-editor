/*
 * Screenplays: a .final file opens in a writing view, and Typst makes the pages
 * (screenplay.typ). FL reads and writes the .final format, converts to and from
 * Fountain and counts things in a script. The code is in src/finallib.js; the
 * include line puts it here.
 */

const FL = (function () {
  const module = { exports: {} };
  // include ../../../src/finallib.js
  return module.exports;
})();
