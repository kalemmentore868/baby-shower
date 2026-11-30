(() => {
  "use strict";
  // Only Netlify's injected promotional UI; never match ordinary site buttons.
  const selector = '#nl-badge, #nl-card, button.nl-badge[aria-controls="nl-card"]';
  const css = `${selector}{display:none!important;visibility:hidden!important;pointer-events:none!important}`;
  const observed = new WeakSet();

  function scan(root) {
    if (root.nodeType === 1 && root.matches(selector)) {
      root.remove();
      return;
    }
    if (!root.querySelectorAll) return;
    for (const badge of root.querySelectorAll(selector)) badge.remove();
    if (root.shadowRoot) watch(root.shadowRoot);
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) watch(node.shadowRoot);
    }
  }

  function watch(root) {
    if (observed.has(root)) return;
    observed.add(root);
    if (root !== document) {
      const style = document.createElement('style');
      style.textContent = css;
      root.append(style);
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) scan(node);
      }
    });
    observer.observe(root, {childList:true, subtree:true});
    scan(root);
  }

  watch(document);
  // A widget may attach its shadow root after its host is inserted. Catch that
  // brief startup window without polling for the lifetime of the page.
  let remaining = 20;
  const startup = setInterval(() => {
    scan(document);
    if (--remaining === 0) clearInterval(startup);
  }, 500);
  window.addEventListener('pagehide', () => clearInterval(startup), {once:true});
})();
