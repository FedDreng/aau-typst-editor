/*
 * Buttons that only show a symbol are named after their tooltip, so screen
 * readers can say what they do.
 */

(function () {
  const label = (root) =>
    (root || document)
      .querySelectorAll(
        'button[title]:not([aria-label]),[role=button][title]:not([aria-label]),a[title]:not([aria-label])',
      )
      .forEach((b) => {
        if (b.textContent.trim().length <= 2) b.setAttribute('aria-label', b.getAttribute('title'));
      });
  let pending = false;
  new MutationObserver((ms) => {
    if (pending || !ms.some((m) => !(m.target.closest && m.target.closest('.cm-editor,#view'))))
      return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      label();
    });
  }).observe(document.body, { childList: true, subtree: true });
  label();
})();
