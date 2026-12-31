/*
 * Buttons that only show a symbol are named after their tooltip, so screen
 * readers can say what they do.
 */

(function () {
  const UNNAMED = ['button', '[role=button]', 'a']
    .map((x) => x + '[title]:not([aria-label])')
    .join();
  const named = new WeakSet(); // the ones that got their name here
  const name = (b) => {
    if (b.textContent.trim().length > 2) return;
    b.setAttribute('aria-label', b.title);
    named.add(b);
  };
  // `el` itself, and everything in it
  const nameAll = (el) => {
    if (el.matches(UNNAMED)) name(el);
    el.querySelectorAll(UNNAMED).forEach(name);
  };
  // Only what was just added is looked at, never the whole page: the preview of a long report has
  // hundreds of thousands of elements, and something on the page changes all the time.
  new MutationObserver((changes) => {
    for (const { target, addedNodes } of changes) {
      if (target.closest('#view')) continue; // (the preview has no such buttons)
      // (a name from here follows its tooltip when that changes)
      if (target.matches(UNNAMED) || (named.has(target) && target.title)) name(target);
      for (const el of addedNodes) if (el.nodeType === 1) nameAll(el);
    }
  }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['title'] });
  nameAll(document.body);
})();
