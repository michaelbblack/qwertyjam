import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type JSX, type Ref } from 'react';
import { cues } from '../sound/cues';
import { focusWhenLive, type KeyPart } from './keyPart';

export type { KeyPart } from './keyPart';

export interface TapeItem {
  label: string;
  note?: string;
  primary?: boolean;
  onSelect(button: HTMLButtonElement): void; // the button, for launch(button.getBoundingClientRect(), ...)
}

interface TapeMenuProps {
  items: TapeItem[];
  row?: boolean; // side by side: left and right move. Otherwise a column, where all four arrows do.
  autoFocus?: boolean;
  start?: number; // the one picked out at first
  label: string;
  ref?: Ref<KeyPart>;
}

const PRESS_MS = 120;

function stepFor(e: KeyboardEvent, row: boolean): number {
  switch (e.key) {
    case 'ArrowRight':
      return 1;
    case 'ArrowLeft':
      return -1;
    case 'ArrowDown':
      return row ? 0 : 1;
    case 'ArrowUp':
      return row ? 0 : -1;
    case 'Tab':
      return e.shiftKey ? -1 : 1;
    default:
      return 0;
  }
}

// A menu of taped paper labels. One is always picked out; hover and focus are the same thing.
export function TapeMenu({ items, row = false, autoFocus = false, start = 0, label, ref }: TapeMenuProps): JSX.Element {
  const nav = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState(start);
  const [pressed, setPressed] = useState(-1);
  const current = Math.min(picked, items.length - 1);

  const buttonAt = (i: number) => (nav.current?.children[i] as HTMLButtonElement | undefined) ?? null;

  const move = (to: number) => {
    const next = (to + items.length) % items.length;
    if (next === current) return;
    setPicked(next);
    buttonAt(next)?.focus({ preventScroll: true });
    cues.tape();
    cues.move(next);
  };

  const fire = (i: number) => {
    const button = buttonAt(i);
    if (!button) return;
    setPicked(i);
    setPressed(i);
    cues.latch();
    items[i].onSelect(button);
  };

  useImperativeHandle(ref, () => ({
    key(e) {
      if (items.length === 0) return false;
      const step = stepFor(e, row);
      if (step) {
        if (!e.repeat) move(current + step);
        return true;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        if (!e.repeat) fire(current);
        return true;
      }
      return false;
    },
    focus(index = current) {
      setPicked(index);
      const button = buttonAt(index);
      if (button) focusWhenLive(button);
    },
  }));

  useEffect(() => {
    if (pressed < 0) return;
    const timer = setTimeout(() => setPressed(-1), PRESS_MS);
    return () => clearTimeout(timer);
  }, [pressed]);

  useEffect(() => {
    const first = nav.current?.children[start];
    if (autoFocus && first instanceof HTMLElement) return focusWhenLive(first);
  }, [autoFocus, start]);

  return (
    <nav ref={nav} className={row ? 'tapes row' : 'tapes'} aria-label={label}>
      {items.map((item, i) => (
        <button
          key={item.label}
          type="button"
          className={`tape${item.primary ? ' primary' : ''}${i === current ? ' sel' : ''}${i === pressed ? ' press' : ''}`}
          style={{ '--r': `${i % 2 ? 0.7 : -0.8}deg` } as CSSProperties}
          tabIndex={i === current ? 0 : -1}
          onPointerEnter={() => move(i)}
          onFocus={() => setPicked(i)}
          onClick={() => fire(i)}
        >
          {item.label}
          {item.note && <small>{item.note}</small>}
        </button>
      ))}
    </nav>
  );
}
