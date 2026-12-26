import { useSyncExternalStore } from 'react';
import { useGameStore } from '../../game/store';

const query = window.matchMedia('(prefers-reduced-motion: reduce)');

function current(): boolean {
  const { reduceMotion } = useGameStore.getState().settings;
  return reduceMotion === 'on' || (reduceMotion === 'system' && query.matches);
}

// For canvas code: read it inside a frame. Always up to date, whether or not any component uses the hook.
export const motionFlag: { reduced: boolean } = { reduced: current() };

const listeners = new Set<() => void>();

function sync(): void {
  motionFlag.reduced = current();
  // Stills CSS animations and transitions (index.css)
  document.documentElement.classList.toggle('still', motionFlag.reduced);
  listeners.forEach((l) => l());
}

query.addEventListener('change', sync);
useGameStore.subscribe((s, prev) => {
  if (s.settings.reduceMotion !== prev.settings.reduceMotion) sync();
});
sync();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => motionFlag.reduced);
}
