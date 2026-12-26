// What a part that can use the keyboard offers its owner. Parts add no listeners of their own: the owner's key scope
// (input/keyScope.ts) decides who gets a key and calls key(e).
export interface KeyPart {
  key(e: KeyboardEvent): boolean; // true if the key was used
  focus(index?: number): void;
}

// Focus an element now, or as soon as the inert layer it sits in comes alive. A screen mounts while a transition
// still covers it, and the browser ignores focus() inside an inert layer. Returns a cancel function.
export function focusWhenLive(el: HTMLElement): () => void {
  const layer = el.closest('[inert]');
  if (!layer) {
    el.focus({ preventScroll: true });
    return () => {};
  }
  let cancelNext: (() => void) | null = null;
  const observer = new MutationObserver(() => {
    if (layer.hasAttribute('inert')) return;
    observer.disconnect();
    cancelNext = focusWhenLive(el); // there may be another inert layer around this one
  });
  observer.observe(layer, { attributes: true, attributeFilter: ['inert'] });
  return () => {
    observer.disconnect();
    cancelNext?.();
  };
}
