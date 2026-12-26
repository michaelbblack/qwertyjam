import type { JSX } from 'react';

// The body face has no left or right arrow and no Shift arrow, so all of them are drawn
const ARROWS: Record<string, { path: string; name: string }> = {
  '\u2190': { path: 'M9 6H2M5 3 2 6l3 3', name: 'Left' },
  '\u2192': { path: 'M3 6h7M7 3l3 3-3 3', name: 'Right' },
  '\u2191': { path: 'M6 10V2M3 5l3-3 3 3', name: 'Up' },
  '\u2193': { path: 'M6 2v8M3 7l3 3 3-3', name: 'Down' },
  '\u21E7': { path: 'M6 1.5 1.5 6H4v4.5h4V6h2.5z', name: 'Shift' },
};

// A key cap in running text
export function Kbd({ children }: { children: string }): JSX.Element {
  const arrow = ARROWS[children];
  return (
    <kbd>
      {arrow ? (
        <svg viewBox="0 0 12 12" role="img" aria-label={arrow.name}>
          <path d={arrow.path} />
        </svg>
      ) : (
        children
      )}
    </kbd>
  );
}
