/*
 * The editor font for Typst markup, including one made for dyslexia.
 */

const EFONTS = [
  ['default', 'Default'],
  ['atkinson', 'Atkinson'],
  ['dyslexic', 'Dyslexic'],
];
function applyEFont() {
  const k = store.get('aau:efont') || 'default';
  document.body.dataset.efont = k;
  const fam = { atkinson: '"Atkinson Hyperlegible Mono"', dyslexic: 'OpenDyslexic' }[k];
  const re = () => {
    try {
      if (view) view.requestMeasure();
    } catch {}
  };
  if (fam && document.fonts && document.fonts.load) document.fonts.load('14px ' + fam).then(re, re);
  else re();
}
