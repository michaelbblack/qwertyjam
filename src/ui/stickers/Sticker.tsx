import type { JSX } from 'react';
import { stickerFor, type StickerArt } from './stickers';

function Art({ art }: { art: StickerArt }): JSX.Element {
  switch (art.kind) {
    case 'text':
      return (
        <text x="50" y={art.y} fontSize={art.size} textAnchor="middle" dominantBaseline="central">
          {art.text}
        </text>
      );
    case 'line':
      return <path d={art.d} fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="square" />;
    case 'target':
      return (
        <>
          <circle cx="50" cy="50" r="29" fill="none" stroke="currentColor" strokeWidth="7" />
          <circle cx="50" cy="50" r="12" />
        </>
      );
  }
}

// The die-cut sticker of an achievement: in colour once earned, a dashed outline before that.
// Decorative: put the achievement's name next to it. Size it with the .stkr class.
export function Sticker({ id, earned = true }: { id: string; earned?: boolean }): JSX.Element | null {
  const def = stickerFor(id);
  if (!def) return null;
  return (
    <svg viewBox="-6 -6 112 112" className="stkr" aria-hidden="true">
      {earned ? (
        <>
          <path d={def.shape} fill={def.color} stroke="#fff4df" strokeWidth="9" strokeLinejoin="round" />
          <path d={def.shape} fill={def.color} />
        </>
      ) : (
        <path d={def.shape} fill="#17110d" stroke="#8d7c65" strokeWidth="2.5" strokeDasharray="6 5" />
      )}
      <g
        fill="currentColor"
        color={earned ? def.ink : '#94836c'}
        fontFamily="'Big Shoulders Stencil Display', Impact, sans-serif"
        fontWeight="900"
      >
        {def.art.map((art, i) => <Art key={i} art={art} />)}
      </g>
    </svg>
  );
}
