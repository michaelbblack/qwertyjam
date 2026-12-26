// src/ui/input/keyScope.ts (builder A). One window listener for the whole UI. Highest priority scope wins and nothing
// below it sees the key. A key belongs to the scope that got its press: repeats and the release go there, or nowhere.
import { useLayoutEffect, useRef } from 'react';

export const KEY_PRIORITY = { screen: 0, hold: 10, overlay: 20, capture: 30, cover: 100 } as const;

// Return false to leave the key to the browser (Tab, mostly). Anything else counts as handled.
export type KeyDownHandler = (e: KeyboardEvent) => boolean | void;
export type KeyUpHandler = (e: KeyboardEvent) => void;

interface Scope {
  priority: number;
  down: KeyDownHandler;
  up: KeyUpHandler;
}

const scopes: Scope[] = []; // in the order they opened
const owners = new Map<string, Scope>();

function topScope(): Scope | null {
  let top: Scope | null = null;
  for (const s of scopes) if (!top || s.priority >= top.priority) top = s;
  return top;
}

const idOf = (e: KeyboardEvent) => e.code || e.key;

function onKeyDown(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || /^F\d+$/.test(e.key)) return;
  const id = idOf(e);
  const top = topScope();
  if (e.repeat) {
    // The scope that got the press has gone or been covered: swallow the rest of it
    if (!top || owners.get(id) !== top) {
      e.preventDefault();
      return;
    }
  } else if (top) {
    owners.set(id, top);
  }
  if (top && top.down(e) !== false) e.preventDefault();
}

function onKeyUp(e: KeyboardEvent): void {
  const id = idOf(e);
  const owner = owners.get(id);
  owners.delete(id);
  // Space clicks a focused button on release, so the release is ours too
  if (owner && e.key === ' ') e.preventDefault();
  if (owner && scopes.includes(owner)) owner.up(e);
}

const onBlur = () => owners.clear();

function open(scope: Scope): () => void {
  if (scopes.length === 0) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
  }
  scopes.push(scope);
  return () => {
    scopes.splice(scopes.indexOf(scope), 1);
    if (scopes.length === 0) {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    }
  };
}

export function useKeyScope(
  priority: number,
  onDown: KeyDownHandler,
  options: { active?: boolean; onUp?: KeyUpHandler } = {},
): void {
  const { active = true, onUp } = options;
  const latest = useRef({ onDown, onUp });
  useLayoutEffect(() => {
    latest.current = { onDown, onUp };
  });
  useLayoutEffect(() => {
    if (!active) return;
    return open({
      priority,
      down: (e) => latest.current.onDown(e),
      up: (e) => latest.current.onUp?.(e),
    });
  }, [active, priority]);
}
