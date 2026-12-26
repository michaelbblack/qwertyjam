import { useLayoutEffect, useRef, type JSX } from 'react';

export interface CueCard {
  up: boolean;
  title: string;
  part: string;
  note: string; // said while the band keeps us waiting
  lit: readonly boolean[]; // the five lamps
}

const WIDEST = 0.86; // of the window

// The stage manager's card in the dark before a run: "Stand by", the song, and five lamps
export function Cue({ up, title, part, note, lit }: CueCard): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const h = heading.current;
    if (!h || !up) return;
    h.style.fontSize = '';
    const room = innerWidth * WIDEST;
    if (h.offsetWidth > room) h.style.fontSize = `${(parseFloat(getComputedStyle(h).fontSize) * room) / h.offsetWidth}px`;
  }, [title, up]);

  return (
    <div className={up ? 'cue on' : 'cue'} role="status">
      {up && <p className="sr">{`Stand by. ${title}. ${note}`}</p>}
      <div className="cue-card" aria-hidden="true">
        <p>Stand by</p>
        <h2 ref={heading}>{title}</h2>
        <span>{part}</span>
        <em>{note}</em>
        <div className="cue-lamps">
          {lit.map((on, i) => (
            <i key={i} className={on ? 'on' : undefined} />
          ))}
        </div>
      </div>
    </div>
  );
}
