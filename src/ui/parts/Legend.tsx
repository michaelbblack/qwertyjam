import type { JSX } from 'react';
import { Kbd } from './Kbd';

export interface LegendItem {
  keys?: string; // separated by spaces: '\u2191 \u2193', '[ ]', 'Enter'
  label: string;
}

// The line of key hints along the foot of a screen
export function Legend({ items, className = '' }: { items: LegendItem[]; className?: string }): JSX.Element {
  return (
    <p className={`legend ${className}`.trim()}>
      {items.map(({ keys, label }) => (
        <span key={`${keys}:${label}`}>
          {keys?.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)} {label}
        </span>
      ))}
    </p>
  );
}
