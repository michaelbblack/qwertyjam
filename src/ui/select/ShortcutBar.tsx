import type { JSX } from 'react';
import { Kbd } from '../parts/Kbd';

export interface Shortcut {
  keys?: string; // separated by spaces
  label: string;
  onClick?(): void; // for shortcuts with no other control on the screen
}

// The line of key hints along the foot of the screen. Some of them are also the button for what they name.
export function ShortcutBar({ items }: { items: Shortcut[] }): JSX.Element {
  return (
    <footer className="ss-keys">
      {items.map(({ keys, label, onClick }) => {
        const body = <>{keys?.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)} {label}</>;
        return onClick ? (
          <button key={label} type="button" tabIndex={-1} onClick={onClick}>{body}</button>
        ) : (
          <span key={label}>{body}</span>
        );
      })}
    </footer>
  );
}
