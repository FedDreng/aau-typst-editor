/*
 * A picture of the canvas in a large window over it (double-click the picture):
 * looking at it, drawing on it, cropping it and downloading it. A click beside
 * it, Escape or the cross closes the window.
 */

Object.assign(WSI, {
  pen: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5"/>',
  crop: '<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>',
});
// the kinds of picture a browser can write; the others (svg, gif) become a PNG when they change
const CV_PIC_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
const cvExt = (name) => (name.split('.').pop() || '').toLowerCase();
const cvBase = (name) => name.replace(/\.[^.]+$/, '');

// The picture on the page as a new file of this kind ('png', 'jpg' …), with `lines` drawn on it.
async function cvPictureFile(img, name, ext, lines = []) {
  const cv = document.createElement('canvas'),
    w = (cv.width = img.naturalWidth || 800),
    h = (cv.height = img.naturalHeight || 600),
    ctx = cv.getContext('2d'),
    type = CV_PIC_TYPES[ext];
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#fff'; // a JPG has no see-through parts: they would turn black
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  cvDrawLines(ctx, lines, w, h);
  const blob = await new Promise((res) => cv.toBlob(res, type, 0.92));
  if (!blob) throw new Error('The picture could not be made');
  return new File([blob], cvBase(name) + '.' + ext, { type });
}

const cvPicButton = (a, title, inner, cls = '') =>
  `<button type="button" class="${cls}" data-a="${a}" title="${title}" aria-label="${title}">` +
  `${inner}</button>`;
// above the picture; no download while you draw, as it would not have the drawing in it
const cvPicTop = (name, drawing) =>
  `<b>${esc(name)}</b>` +
  (drawing ? '' : cvPicButton('download', 'Download', wsIc('download', 16) + wsIc('chev', 12))) +
  cvPicButton('x', 'Close', wsIc('x', 18));
// below the picture: these two, or the pens while you draw
const cvPicTools = () =>
  cvPicButton('draw', 'Draw on the picture', wsIc('pen', 16) + 'Draw', 'cv-ptool') +
  cvPicButton('crop', 'Crop the picture', wsIc('crop', 16) + 'Crop', 'cv-ptool');
const cvPenBar = (pen, any) =>
  `<span class="cv-pens" role="group" aria-label="Colour">` +
  CV_PENS.map(
    (c, i) =>
      `<button type="button" class="cv-pen${c === pen.color ? ' on' : ''}" data-pen="${c}" ` +
      `style="--pen:${c}" aria-label="Colour ${i + 1}"></button>`,
  ).join('') +
  `</span><span class="cv-pens" role="group" aria-label="Thickness">` +
  CV_PEN_SIZES.map(
    ([t, n], i) =>
      `<button type="button" class="cv-psize${n === pen.size ? ' on' : ''}" data-size="${n}" ` +
      `title="${t}" aria-label="${t}"><i style="--d:${4 + i * 4}px"></i></button>`,
  ).join('') +
  `</span><button type="button" data-a="undo" title="Undo the last line" ` +
  `aria-label="Undo the last line"${any ? '' : ' disabled'}>${wsIc('undo', 16)}</button>` +
  `<button type="button" data-a="clear"${any ? '' : ' disabled'}>Clear</button>` +
  `<span class="cv-gap"></span><button type="button" data-a="cancel">Cancel</button>` +
  `<button type="button" class="primary" data-a="save"${any ? '' : ' disabled'}>Save</button>`;

// `file`: the picture. `save(file, shape)`: puts a changed picture on the canvas in its place;
// `shape`: height / width when it was cropped. It resolves to the saved file, or null when that did
// not work. Without `save` you can only look at the picture and download it.
function cvPictureWindow(file, save) {
  let url = URL.createObjectURL(file);
  return modal((c, done) => {
    c.classList.add('cv-pic');
    c.innerHTML =
      `<div class="cv-pich"></div><div class="cv-pics"><img alt="${esc(file.name)}" ` +
      `draggable="false"></div><div class="cv-pich cv-picf"></div>`;
    const [top, tools] = c.querySelectorAll('.cv-pich'),
      img = c.querySelector('img'),
      back = c.parentElement; // the dark part around the window
    let sheet = null, // what you draw on, while you draw
      busy = false;
    const paintBars = () => {
      top.innerHTML = cvPicTop(file.name, !!sheet);
      tools.hidden = !save;
      tools.innerHTML = sheet ? cvPenBar(sheet.pen, sheet.lines.length > 0) : cvPicTools();
    };
    // the style sheet makes the picture as large as it should be, from its own size and shape
    img.onload = () => {
      img.style.setProperty('--w', img.naturalWidth || 800);
      img.style.setProperty('--h', img.naturalHeight || 600);
    };
    const show = (f) => {
      URL.revokeObjectURL(url);
      file = f;
      url = img.src = URL.createObjectURL(f);
    };
    const stopDrawing = () => {
      if (sheet) sheet.remove();
      sheet = null;
      paintBars();
    };
    // → true when there was nothing to lose, or you said it may go
    const mayLose = async () =>
      !sheet ||
      !sheet.lines.length ||
      askConfirm('Throw away what you drew?', 'It is not saved yet.', {
        ok: 'Throw away',
        danger: true,
      });
    // the kind a changed picture is saved as
    const ownExt = () => (CV_PIC_TYPES[cvExt(file.name)] ? cvExt(file.name) : 'png');
    const act = {
      async x() {
        if (await mayLose()) done(null);
      },
      draw() {
        sheet = cvDrawSheet(img, paintBars);
        paintBars();
      },
      undo: () => sheet.undo(),
      clear: () => sheet.clear(),
      async cancel() {
        if (await mayLose()) stopDrawing();
      },
      async save() {
        const f = await save(await cvPictureFile(img, file.name, ownExt(), sheet.lines));
        if (!f) return;
        show(f);
        stopDrawing();
      },
      async crop() {
        const plain = CV_PIC_TYPES[cvExt(file.name)],
          from = plain ? file : await cvPictureFile(img, file.name, 'png'),
          f = await cropImage(from, { ok: 'Save' });
        if (!f || f === from) return;
        const size = await createImageBitmap(f),
          shape = size.height / size.width;
        size.close();
        const saved = await save(f, shape);
        if (!saved) return;
        show(saved);
        paintBars();
      },
      async download(b) {
        const own = cvExt(file.name),
          kinds = ['png', 'jpg'].filter((x) => CV_PIC_TYPES[x] !== CV_PIC_TYPES[own]),
          v = await wsMenu(
            b,
            [
              { v: 'own', t: 'Download', sub: own.toUpperCase() + ', as it is', ic: 'download' },
              ...kinds.map((x) => ({ v: x, t: 'Download as ' + x.toUpperCase(), ic: 'image' })),
            ],
            { right: true, w: 210 },
          );
        if (!v) return;
        const f = v === 'own' ? file : await cvPictureFile(img, file.name, v);
        dl(f.name, f);
      },
    };
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('.cv-pich button');
      if (!b || busy) return;
      if (sheet && (b.dataset.pen || b.dataset.size)) {
        if (b.dataset.pen) sheet.pen.color = b.dataset.pen;
        else sheet.pen.size = +b.dataset.size;
        return paintBars();
      }
      if (!act[b.dataset.a]) return;
      busy = true;
      try {
        await act[b.dataset.a](b);
      } catch (x) {
        toast(x.message);
      }
      busy = false;
    });
    // Escape and a click beside the window stop the drawing first, and ask before it is lost
    const key = (e) => {
      if (!sheet || [...document.querySelectorAll('.modal')].pop() !== back) return;
      const undo = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z';
      if (e.key !== 'Escape' && !undo) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busy) return;
      if (undo) sheet.undo();
      else act.cancel();
    };
    const beside = (e) => {
      if (!sheet || e.target !== back) return;
      e.stopImmediatePropagation();
      if (!busy) act.cancel();
    };
    window.addEventListener('keydown', key, true);
    back.addEventListener('mousedown', beside, true);
    c._beforeClose = () => {
      window.removeEventListener('keydown', key, true);
      if (sheet) sheet.remove();
      URL.revokeObjectURL(url);
    };
    img.src = url;
    paintBars();
    top.querySelector('[data-a="x"]').focus({ preventScroll: true });
  });
}
