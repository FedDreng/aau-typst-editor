/*
 * Cropping a picture before it is used: pictures in a project, your profile
 * picture and a team picture.
 */

// Resolves to: a Blob/File with the cropped picture, the original file when nothing was cropped, or
// null when cancelled.
async function cropImage(
  file,
  { aspect = 0, title = 'Crop picture', ok = 'Use picture', out = 0, tune = false } = {},
) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('That file could not be read as a picture');
  }
  const url = URL.createObjectURL(file),
    kb = (n) =>
      n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  try {
    return await modal((c, done) => {
      c.classList.add('cropcard');
      const hs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].filter(
        (h) => !aspect || h.length === 2,
      );
      const origF = /jpe?g/i.test(file.type) ? 'jpg' : /webp/i.test(file.type) ? 'webp' : 'png',
        FN = { png: 'PNG', jpg: 'JPG', webp: 'WebP' },
        fmts = [origF, ...['png', 'jpg'].filter((x) => x !== origF)];
      c.innerHTML =
        `<b>${esc(title)}</b><div class="cstage">` +
        `<img alt="Picture to crop" draggable="false">` +
        `<div class="cbox" tabindex="0" role="group" ` +
        `aria-label="Crop area, move with the arrow keys">` +
        hs.map((h) => `<i class="ch ${h}" data-h="${h}"></i>`).join('') +
        `</div></div>` +
        `<div class="cinfo"><span class="cdim">` +
        `<label>Width <input type="number" id="cw" min="1" step="1" inputmode="numeric">` +
        `</label><span>×</span>` +
        `<label>Height <input type="number" id="chh" min="1" step="1" inputmode="numeric">` +
        `</label><span>px</span></span>` +
        `<button type="button" data-r="full">Reset</button></div>` +
        (tune
          ? `<div class="ctune"><div class="crow2"><span class="clab">Format</span>` +
            `<div class="seg" id="cfmt" role="group" aria-label="File format">` +
            fmts
              .map(
                (f) =>
                  `<button type="button" data-f="${f}" class="${f === origF ? 'on' : ''}" title="` +
                  (f === origF ? 'The format the picture already has' : 'Convert to ' + FN[f]) +
                  `">${FN[f]}${f === origF ? '<em>original</em>' : ''}</button>`,
              )
              .join('') +
            `</div></div><div class="crow2"><span class="clab">Compression</span>` +
            `<output id="cqv" class="cpill">None</output></div>` +
            `<input type="range" id="cq" min="0" max="100" value="0" aria-label="Compression">` +
            `<div class="cscale"><span>Best quality</span><span>Smallest file</span>` +
            `</div><div class="cres"><div class="cbar"><i id="cbari"></i></div>` +
            `<span id="cest"></span></div></div>`
          : '') +
        `<div class="row"><button data-r="x">Cancel</button>` +
        `<button class="primary" data-r="ok">${esc(ok)}</button></div>`;
      const img = c.querySelector('img'),
        box = c.querySelector('.cbox'),
        cw = c.querySelector('#cw'),
        chh = c.querySelector('#chh');
      let W = 1,
        H = 1,
        b = { x: 0, y: 0, w: 1, h: 1 },
        fmt = origF,
        cq = 0;
      const MIN = 12;
      const clamp = (v, a, z) => Math.max(a, Math.min(z, v)),
        K = () => bmp.width / W;
      const full = () => {
        if (aspect) {
          const w = Math.min(W, H * aspect),
            h = w / aspect;
          b = { x: (W - w) / 2, y: (H - h) / 2, w, h };
        } else b = { x: 0, y: 0, w: W, h: H };
        paint();
      };
      const paint = () => {
        box.style.left = b.x + 'px';
        box.style.top = b.y + 'px';
        box.style.width = b.w + 'px';
        box.style.height = b.h + 'px';
        const k = K();
        if (document.activeElement !== cw) cw.value = Math.round(b.w * k);
        if (document.activeElement !== chh) chh.value = Math.round(b.h * k);
        schedEst();
      };
      const start = () => {
        W = img.clientWidth || 1;
        H = img.clientHeight || 1;
        full();
      };
      img.onload = start;
      img.src = url;
      if (img.complete && img.naturalWidth) start();
      // typed sizes: width and height of the crop in pixels of the original picture
      const typed = (which) => {
        const v = parseInt((which === 'w' ? cw : chh).value, 10);
        if (!(v > 0)) return;
        const k = K();
        if (aspect) {
          let w = which === 'w' ? v / k : (v / k) * aspect;
          w = clamp(w, MIN, Math.min(W, H * aspect));
          const h = w / aspect;
          b = { x: clamp(b.x, 0, W - w), y: clamp(b.y, 0, H - h), w, h };
        } else if (which === 'w') {
          const w = clamp(v / k, 2, W);
          b = { ...b, w, x: clamp(b.x, 0, W - w) };
        } else {
          const h = clamp(v / k, 2, H);
          b = { ...b, h, y: clamp(b.y, 0, H - h) };
        }
        paint();
      };
      cw.addEventListener('input', () => typed('w'));
      chh.addEventListener('input', () => typed('h'));
      for (const i of [cw, chh]) i.addEventListener('blur', () => paint());
      let drag = null;
      box.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        box.setPointerCapture(e.pointerId);
        drag = { h: e.target.dataset.h || '', x: e.clientX, y: e.clientY, b: { ...b } };
        box.focus();
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y,
          s = drag.b,
          hd = drag.h;
        if (!hd) {
          b = { ...s, x: clamp(s.x + dx, 0, W - s.w), y: clamp(s.y + dy, 0, H - s.h) };
        } else if (aspect) {
          const sx = hd.includes('e') ? 1 : -1,
            sy = hd.includes('s') ? 1 : -1,
            ax = sx > 0 ? s.x : s.x + s.w,
            ay = sy > 0 ? s.y : s.y + s.h;
          const maxW = Math.min(sx > 0 ? W - ax : ax, (sy > 0 ? H - ay : ay) * aspect),
            w = clamp(s.w + (sx * dx + sy * dy * aspect) / 2, Math.min(MIN * aspect, maxW), maxW),
            h = w / aspect;
          b = { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
        } else {
          let { x, y, w, h } = s;
          if (hd.includes('w')) {
            const nx = clamp(x + dx, 0, x + w - MIN);
            w = x + w - nx;
            x = nx;
          }
          if (hd.includes('e')) w = clamp(w + dx, MIN, W - x);
          if (hd.includes('n')) {
            const ny = clamp(y + dy, 0, y + h - MIN);
            h = y + h - ny;
            y = ny;
          }
          if (hd.includes('s')) h = clamp(h + dy, MIN, H - y);
          b = { x, y, w, h };
        }
        paint();
      });
      const end = () => {
        drag = null;
      };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);
      box.addEventListener('keydown', (e) => {
        const st = e.shiftKey ? 16 : 4,
          d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[
            e.key
          ];
        if (!d) return;
        e.preventDefault();
        b.x = clamp(b.x + d[0], 0, W - b.w);
        b.y = clamp(b.y + d[1], 0, H - b.h);
        paint();
      });
      c.querySelector('[data-r=full]').onclick = () => {
        full();
        if (tune) {
          fmt = origF;
          cq = 0;
          c.querySelector('#cq').value = 0;
          c.querySelector('#cqv').textContent = 'None';
          c.querySelectorAll('#cfmt button').forEach((x) =>
            x.classList.toggle('on', x.dataset.f === origF),
          );
          schedEst();
        }
      };
      c.querySelector('[data-r=x]').onclick = () => done(null);
      // produce the picture: crop, then PNG (colours reduced as compression rises) or JPG/WebP
      // (quality drops as compression rises)
      const outType = () => ({ png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' })[fmt];
      const untouched = () => {
        const k = K();
        return (
          !aspect &&
          fmt === origF &&
          cq === 0 &&
          b.x <= 1 &&
          b.y <= 1 &&
          Math.round(b.w * k) >= bmp.width - 2 &&
          Math.round(b.h * k) >= bmp.height - 2
        );
      };
      async function render() {
        const k = K(),
          sx = clamp(Math.round(b.x * k), 0, bmp.width - 1),
          sy = clamp(Math.round(b.y * k), 0, bmp.height - 1),
          sw = Math.min(bmp.width - sx, Math.max(1, Math.round(b.w * k))),
          sh = Math.min(bmp.height - sy, Math.max(1, Math.round(b.h * k)));
        const cv = document.createElement('canvas');
        cv.width = out || sw;
        cv.height = out ? Math.round(out / (sw / sh)) : sh;
        const cx = cv.getContext('2d'),
          t = out ? 'image/png' : outType();
        if (t === 'image/jpeg') {
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, cv.width, cv.height);
        }
        cx.drawImage(bmp, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        const blob = (ty, q) => new Promise((r) => cv.toBlob(r, ty, q));
        if (out) {
          let r = await blob('image/png');
          if (!r || r.size > 250000) r = await blob('image/jpeg', 0.88);
          return { blob: r, name: file.name, type: r && r.type };
        }
        if (t === 'image/png' && cq > 0) {
          // lossy PNG: fewer colour levels per channel makes the file much smaller
          const id = cx.getImageData(0, 0, cv.width, cv.height),
            d = id.data,
            levels = Math.round(256 - (cq / 100) * 248),
            step = 255 / (levels - 1);
          for (let i = 0; i < d.length; i += 4) {
            d[i] = Math.round(Math.round(d[i] / step) * step);
            d[i + 1] = Math.round(Math.round(d[i + 1] / step) * step);
            d[i + 2] = Math.round(Math.round(d[i + 2] / step) * step);
          }
          cx.putImageData(id, 0, 0);
        }
        const r = await blob(t, t === 'image/png' ? undefined : Math.max(0.05, (100 - cq) / 100));
        const at = (r && r.type) || t,
          ext = at === 'image/jpeg' ? 'jpg' : at === 'image/webp' ? 'webp' : 'png',
          base = file.name.replace(/\.[^.]+$/, '');
        const name = fmt === origF ? file.name : base + '.' + ext;
        return { blob: r, name, type: at };
      }
      let estT = null,
        estSeq = 0;
      function schedEst() {
        const el = c.querySelector('#cest');
        if (!el) return;
        clearTimeout(estT);
        estT = setTimeout(async () => {
          const my = ++estSeq,
            bar = c.querySelector('#cbari');
          el.textContent = 'Working out the size…';
          try {
            if (untouched()) {
              if (my === estSeq) {
                el.innerHTML = '<b>' + kb(file.size) + '</b> · the original file, unchanged';
                bar.style.width = '100%';
              }
              return;
            }
            const r = await render();
            if (my !== estSeq) return;
            const ratio = r.blob.size / file.size;
            bar.style.width = Math.max(3, Math.min(100, ratio * 100)) + '%';
            el.innerHTML =
              '<b>about ' +
              kb(r.blob.size) +
              '</b> · ' +
              (ratio < 1
                ? Math.round((1 - ratio) * 100) +
                  '% smaller than the original (' +
                  kb(file.size) +
                  ')'
                : ratio > 1.02
                  ? Math.round((ratio - 1) * 100) +
                    '% larger than the original (' +
                    kb(file.size) +
                    ')'
                  : 'about the same as the original');
          } catch {
            el.textContent = '';
          }
        }, 200);
      }
      if (tune) {
        c.querySelectorAll('#cfmt button').forEach(
          (x) =>
            (x.onclick = () => {
              fmt = x.dataset.f;
              c.querySelectorAll('#cfmt button').forEach((y) => y.classList.toggle('on', y === x));
              schedEst();
            }),
        );
        const q = c.querySelector('#cq'),
          qv = c.querySelector('#cqv');
        q.oninput = () => {
          cq = +q.value;
          qv.textContent = cq ? cq + '%' : 'None';
          schedEst();
        };
      }
      c.querySelector('[data-r=ok]').onclick = async () => {
        if (untouched()) return done(file);
        try {
          const r = await render();
          done(r.blob ? new File([r.blob], r.name, { type: r.type }) : file);
        } catch {
          done(file);
        }
      };
      setTimeout(() => box.focus(), 30);
    });
  } finally {
    URL.revokeObjectURL(url);
    try {
      bmp.close();
    } catch {}
  }
}
const cropAvatar = (file) =>
  cropImage(file, { aspect: 1, out: 256, title: 'Crop your picture', ok: 'Use picture' });
// every ordinary picture going into a project can be trimmed first; leaving the box alone uploads
// the original
async function cropProjectImages(fl) {
  const keep = fl.filter((f) => f._dir !== undefined);
  // pictures that came inside a folder are part of its structure: they go in as they are
  fl = fl.filter((f) => f._dir === undefined);
  const res = [];
  const many = fl.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name) && f.size <= 12e6).length;
  if (many > 1) {
    // a pile of pictures: ask once instead of opening a dialog for each
    const a = await askChoice(
      'Add ' + many + ' pictures',
      'Do you want to crop or compress them first?',
      [
        {
          v: 'each',
          t: 'Adjust each picture',
          d: 'A crop and compression window opens for every picture',
          primary: true,
        },
        { v: 'asis', t: 'Upload them as they are' },
      ],
    );
    if (a === null) return [];
    if (a === 'asis') return [...fl, ...keep];
  }
  for (const f of fl) {
    if (!/\.(png|jpe?g|webp)$/i.test(f.name) || f.size > 12e6) {
      res.push(f);
      continue;
    }
    let r;
    try {
      r = await cropImage(f, {
        title: 'Crop “' + f.name + '” (optional)',
        ok: 'Upload',
        tune: true,
      });
    } catch {
      res.push(f);
      continue;
    }
    if (r) res.push(r);
  }
  return [...res, ...keep];
}
