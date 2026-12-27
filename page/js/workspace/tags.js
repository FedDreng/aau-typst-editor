/*
 * Tags for tasks: making one, and the window to rename, colour and delete them.
 */

async function wsNewTag() {
  const n = await askText('New tag', { placeholder: 'Research, Writing, Figures…', ok: 'Create' });
  if (!n) return null;
  const tags = WSD.cfg().tags,
    used = new Set(tags.map((t) => t.h)),
    h = WS_HUES.filter((x) => x >= 0).find((x) => !used.has(x));
  const t = { id: wsId(), n: n.trim().slice(0, 30), h: h == null ? WS_HUES[tags.length % 9] : h };
  WSD.setCfg({ tags: [...tags, t] });
  return t;
}
function wsTagsDialog() {
  return wsDlg((c, done) => {
    const draw = () => {
      const tags = WSD.cfg().tags;
      c.innerHTML =
        `<div class="ws-dh"><span class="ws-kind">${wsIc('tag', 16)}Tags</span>` +
        `<span class="sp"></span>` +
        `<button type="button" class="wsbtn gh sq" data-a="close" aria-label="Close">` +
        `${wsIc('x')}</button></div>` +
        `<div class="ws-db" style="display:block;padding:16px 20px;overflow:auto">` +
        (tags.length
          ? tags
              .map(
                (t) =>
                  `<div class="ws-tgr" data-id="${esc(t.id)}">` +
                  `<span class="ws-tone" style="${wsTone(t.h)}"><i class="ws-dot"></i></span>` +
                  `<input type="text" value="${esc(t.n)}" data-a="rename" aria-label="Tag name">` +
                  `<div class="ws-sw">` +
                  WS_HUES.map(
                    (h) =>
                      `<button type="button" class="ws-swb ws-tone${t.h === h ? ' on' : ''}" ` +
                      `style="${wsTone(h)}" data-a="hue" data-h="${h}" ` +
                      `aria-label="Colour"></button>`,
                  ).join('') +
                  `</div>` +
                  `<button type="button" class="wsbtn gh sq dg" data-a="del" ` +
                  `aria-label="Delete tag">${wsIc('trash', 15)}</button></div>`,
              )
              .join('')
          : '<p class="ws-none">No tags yet.</p>') +
        `<button type="button" class="wsbtn" data-a="new" style="margin-top:10px">` +
        `${wsIc('plus', 15)}New tag</button></div>`;
    };
    c.addEventListener('change', (e) => {
      const r = e.target.closest('[data-id]');
      if (!r || e.target.dataset.a !== 'rename') return;
      const v = e.target.value.trim();
      WSD.setCfg({
        tags: WSD.cfg().tags.map((t) => (t.id === r.dataset.id ? { ...t, n: v || t.n } : t)),
      });
      draw();
    });
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const r = b.closest('[data-id]'),
        a = b.dataset.a;
      if (a === 'close') return done(null);
      if (a === 'hue') {
        WSD.setCfg({
          tags: WSD.cfg().tags.map((t) => (t.id === r.dataset.id ? { ...t, h: +b.dataset.h } : t)),
        });
        draw();
      } else if (a === 'del') {
        if (
          !(await askConfirm('Delete this tag?', 'It is removed from every task that uses it.', {
            ok: 'Delete',
            danger: true,
          }))
        )
          return;
        const tid = r.dataset.id;
        WSD.batch(() => {
          WSD.setCfg({ tags: WSD.cfg().tags.filter((t) => t.id !== tid) });
          WSD.items().forEach((i) => {
            if ((i.tags || []).includes(tid))
              WSD.setItem(i.id, { tags: i.tags.filter((x) => x !== tid) });
          });
        });
        draw();
      } else if (a === 'new') {
        await wsNewTag();
        draw();
      }
    });
    draw();
  }, 'ws-itemdlg ws-narrow');
}
