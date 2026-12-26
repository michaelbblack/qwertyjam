import { useEffect, useRef, type RefObject } from 'react';

// In a group with one tab stop, keep focus on the chosen item when it changes while the group has focus
export function useFocusFollows(group: RefObject<HTMLElement | null>, chosen: string | number): void {
  const last = useRef(chosen);
  useEffect(() => {
    if (last.current === chosen) return;
    last.current = chosen;
    if (!group.current?.contains(document.activeElement)) return;
    group.current.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [group, chosen]);
}

// Shake something locked. Restarts if it is still shaking.
export function shake(el: Element | null | undefined): void {
  if (!el) return;
  el.classList.remove('shake');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('shake');
}
