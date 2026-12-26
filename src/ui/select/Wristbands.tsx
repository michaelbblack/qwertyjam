import type { CSSProperties, JSX, RefObject } from 'react';
import type { Song } from '../../data/songs/types';
import { isLayerLocked, layerNote } from './chart';
import { useFocusFollows } from './useFocusFollows';

interface WristbandsProps {
  song: Song;
  selected: number;
  onPick(layerIndex: number): void;
  groupRef: RefObject<HTMLDivElement | null>; // its children are the bands, in layer order
}

// Easiest, middle, fullest
const COLORS = ['var(--row-top)', 'var(--select)', 'var(--row-bottom)'];

// One band per difficulty layer. The colour says how far backstage it gets you.
export function Wristbands({ song, selected, onPick, groupRef }: WristbandsProps): JSX.Element {
  useFocusFollows(groupRef, selected);
  const { layers } = song;
  return (
    <div className="ss-bands">
      <b className="lbl">Wristband</b>
      <div ref={groupRef} role="group" aria-label="Wristband">
        {layers.map((layer, i) => {
          const locked = isLayerLocked(song, i);
          const color = COLORS[layers.length === 2 && i === 1 ? 2 : Math.min(i, 2)];
          return (
            <button
              key={layer.name}
              type="button"
              tabIndex={i === selected ? 0 : -1}
              aria-pressed={i === selected}
              aria-disabled={locked}
              title={layer.description}
              className={`ss-band${i === selected ? ' sel' : ''}${locked ? ' lock' : ''}`}
              style={{ '--c': color } as CSSProperties}
              onClick={() => onPick(i)}
            >
              <b>{layer.name}</b>
              <span>{locked ? `Needs ${layer.unlockThreshold}% on ${layers[i - 1].name}` : layerNote(layer)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
