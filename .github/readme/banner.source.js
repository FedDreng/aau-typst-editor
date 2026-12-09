// Makes .github/readme/banner.png. Run from the repo root after: npm i --no-save @resvg/resvg-js
// node .github/readme/banner.source.js   (fonts come from fonts/, so the banner looks the same everywhere)
const fs = require('fs'),
  { Resvg } = require('@resvg/resvg-js');
const REPO = require('path').join(__dirname, '../..');
const logo =
  'data:image/png;base64,' + fs.readFileSync(REPO + '/icons/icon-192.png').toString('base64');
const W = 1280,
  H = 400;
const chips = ['Live collaboration', 'Git + GitHub', 'Canvas · Tasks · Calendar', 'Surveys'];
let cx = 64,
  chipSvg = '';
for (const c of chips) {
  const w = Math.round(c.length * 6.7 + 34);
  chipSvg += `<g transform="translate(${cx},298)"><rect width="${w}" height="32" rx="16" fill="#ffffff" fill-opacity=".09" stroke="#ffffff" stroke-opacity=".18"/><text x="${w / 2}" y="21" text-anchor="middle" font-family="Barlow" font-weight="600" font-size="15" fill="#e9e7ff">${c}</text></g>`;
  cx += w + 10;
}
const code = [
  [
    ['#c792ff', '#set'],
    ['#e9e7ff', ' page(paper: '],
    ['#7ee0b5', '"a4"'],
    ['#e9e7ff', ')'],
  ],
  [
    ['#c792ff', '#set'],
    ['#e9e7ff', ' text(lang: '],
    ['#7ee0b5', '"da"'],
    ['#e9e7ff', ')'],
  ],
  [],
  [['#8fb4ff', '= Introduction']],
  [['#e9e7ff', 'Dropout is a costly problem']],
  [['#e9e7ff', 'for universities.']],
  [],
  [['#8fb4ff', '= Method']],
  [['#ffd479', '$ P(y=1 | x) $']],
  [
    ['#c792ff', '#table'],
    ['#e9e7ff', '(columns: '],
    ['#ffb37e', '3'],
    ['#e9e7ff', ', ..)'],
  ],
];
let codeSvg = '';
code.forEach((ln, i) => {
  if (!ln.length) return;
  codeSvg +=
    `<text x="0" y="${i * 19}" font-family="Atkinson Hyperlegible Mono ExtraLight" font-weight="500" font-size="13">` +
    ln
      .map(
        ([c, t]) => `<tspan fill="${c}">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</tspan>`,
      )
      .join('') +
    '</text>';
  codeSvg += `<text x="-22" y="${i * 19}" font-family="Atkinson Hyperlegible Mono ExtraLight" font-size="12" fill="#ffffff" fill-opacity=".28" text-anchor="end">${i + 1}</text>`;
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
 <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17124a"/><stop offset=".55" stop-color="#211a5e"/><stop offset="1" stop-color="#123a78"/></linearGradient>
 <radialGradient id="g1" cx=".12" cy=".1" r=".55"><stop offset="0" stop-color="#2ec4a0" stop-opacity=".42"/><stop offset="1" stop-color="#2ec4a0" stop-opacity="0"/></radialGradient>
 <radialGradient id="g2" cx=".82" cy=".95" r=".6"><stop offset="0" stop-color="#6c63ff" stop-opacity=".55"/><stop offset="1" stop-color="#6c63ff" stop-opacity="0"/></radialGradient>
 <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="#fff" fill-opacity=".07"/></pattern>
 <clipPath id="card"><rect width="${W}" height="${H}" rx="28"/></clipPath>
 <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#05031a" flood-opacity=".55"/></filter>
</defs>
<g clip-path="url(#card)">
 <rect width="${W}" height="${H}" fill="url(#bg)"/>
 <rect width="${W}" height="${H}" fill="url(#g1)"/>
 <rect width="${W}" height="${H}" fill="url(#g2)"/>
 <rect width="${W}" height="${H}" fill="url(#dots)"/>
 <g fill="none" stroke="#ffffff" stroke-width="1.4">
  ${[0, 1, 2, 3, 4].map((i) => `<path stroke-opacity="${0.05 + i * 0.012}" d="M${560 + i * 26} ${H + 10} C ${700 + i * 30} ${260 - i * 14}, ${860 + i * 20} ${420 - i * 10}, ${1300} ${120 + i * 34}"/>`).join('')}
 </g>
 <image href="${logo}" x="64" y="60" width="88" height="88"/>
 <text x="62" y="218" font-family="Barlow" font-weight="800" font-size="62" fill="#ffffff" letter-spacing="-.5">AAU Typst Editor</text>
 <text x="66" y="262" font-family="Barlow" font-weight="500" font-size="25" fill="#ffffff" fill-opacity=".8">Write Typst reports together, live, in the browser.</text>
 ${chipSvg}
 <g transform="translate(742,62) rotate(-3)" filter="url(#sh)">
  <rect width="500" height="300" rx="16" fill="#1c1f27"/>
  <rect width="500" height="34" rx="16" fill="#262a35"/><rect y="18" width="500" height="16" fill="#262a35"/>
  <circle cx="20" cy="17" r="5" fill="#ff6b6b"/><circle cx="38" cy="17" r="5" fill="#ffd479"/><circle cx="56" cy="17" r="5" fill="#7ee0b5"/>
  <text x="250" y="22" text-anchor="middle" font-family="Barlow" font-weight="600" font-size="13" fill="#ffffff" fill-opacity=".55">main.typ · Project Group 4</text>
  <g transform="translate(44,64)">${codeSvg}</g>
  <rect x="161" y="106" width="2" height="18" fill="#2ec4a0"/><rect x="161" y="90" width="44" height="16" rx="4" fill="#2ec4a0"/><text x="183" y="102" text-anchor="middle" font-family="Barlow" font-weight="700" font-size="11" fill="#0b2a22">Anna</text>
  <rect x="112" y="182" width="2" height="18" fill="#ff8a65"/><rect x="112" y="166" width="44" height="16" rx="4" fill="#ff8a65"/><text x="134" y="178" text-anchor="middle" font-family="Barlow" font-weight="700" font-size="11" fill="#3a1408">Mads</text>
  <g transform="translate(300,50)">
   <rect width="182" height="234" rx="4" fill="#ffffff"/>
   <rect x="36" y="22" width="110" height="9" rx="2" fill="#1d2330"/>
   <rect x="58" y="38" width="66" height="5" rx="2" fill="#8d95a8"/>
   <rect x="18" y="62" width="70" height="7" rx="2" fill="#1d2330"/>
   ${[78, 88, 98].map((y, i) => `<rect x="18" y="${y}" width="${[146, 140, 96][i]}" height="4" rx="2" fill="#b8bfcc"/>`).join('')}
   <rect x="18" y="116" width="54" height="7" rx="2" fill="#1d2330"/>
   <rect x="52" y="133" width="78" height="6" rx="2" fill="#6b7385"/>
   <g stroke="#1d2330" stroke-width=".9" fill="none"><rect x="40" y="152" width="102" height="42"/><path d="M40 166h102M40 180h102M74 152v42M108 152v42"/></g>
   ${[204, 214].map((y, i) => `<rect x="18" y="${y}" width="${[146, 118][i]}" height="4" rx="2" fill="#b8bfcc"/>`).join('')}
  </g>
 </g>
</g>
</svg>`;
const fonts = [
  'Barlow-ExtraBold',
  'Barlow-SemiBold',
  'Barlow-Medium',
  'Barlow-Bold',
  'AtkinsonMono-Regular',
].map((f) => REPO + '/fonts/' + f + '.ttf');
const png = new Resvg(svg, {
  fitTo: { mode: 'width', value: W * 2 },
  font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Barlow' },
})
  .render()
  .asPng();
fs.writeFileSync(__dirname + '/banner.png', png);
console.log('png', png.length);
