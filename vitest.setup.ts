import '@testing-library/jest-dom/vitest';

// jsdom does not implement attachShadow; provide a minimal stand-in for the
// injected content-script panel tests. This runs only where a DOM exists.
if (typeof document !== 'undefined') {
  const originalAttachShadow = HTMLElement.prototype.attachShadow;
  if (!originalAttachShadow) {
    HTMLElement.prototype.attachShadow = function attachShadow(
      _init?: ShadowRootInit,
    ): ShadowRoot {
      const root = document.createElement('div') as unknown as ShadowRoot;
      (root as unknown as HTMLElement).setAttribute('data-shadow-root', 'true');
      this.appendChild(root);
      Object.defineProperty(this, 'shadowRoot', {
        value: root,
        writable: false,
        configurable: true,
      });
      return root;
    };
  }
}
