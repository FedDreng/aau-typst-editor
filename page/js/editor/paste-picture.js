/*
 * Ctrl+V / Cmd+V with a picture on the clipboard (a screenshot, or "copy image"
 * in a browser) uploads it and puts it in at the cursor.
 */

document.addEventListener(
  'paste',
  async (e) => {
    if (
      !me ||
      mode !== 'editor' ||
      !proj ||
      !proj.canEdit ||
      document.querySelector('.modal') ||
      (typeof wsTab === 'function' && wsTab() !== 'docs')
    )
      return;
    const t = e.target;
    // typing in a text field (chat, comments, search ...)
    if (t && t.closest && t.closest('input,textarea,select')) return;
    const cd = e.clipboardData;
    if (!cd) return;
    const imgs = [...(cd.files || [])].filter((f) => /^image\/(png|jpeg|webp|gif)$/.test(f.type));
    // real text on the clipboard: let the editor paste it as usual
    if (!imgs.length || (cd.getData('text/plain') || '').trim()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const d = new Date(),
      z = (x) => String(x).padStart(2, '0'),
      stamp =
        d.getFullYear() +
        z(d.getMonth() + 1) +
        z(d.getDate()) +
        '-' +
        z(d.getHours()) +
        z(d.getMinutes()) +
        z(d.getSeconds());
    const fl = imgs.map(
      (f, i) =>
        new File(
          [f],
          'pasted-' +
            stamp +
            (imgs.length > 1 ? '-' + (i + 1) : '') +
            '.' +
            (f.type === 'image/jpeg' ? 'jpg' : f.type.slice(6)),
          { type: f.type },
        ),
    );
    try {
      await handleDrop(fl, 'cursor');
    } catch (x) {
      toast(x.message);
    }
  },
  true,
);
