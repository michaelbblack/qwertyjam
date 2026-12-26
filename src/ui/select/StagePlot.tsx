import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type JSX, type RefObject } from 'react';
import type { TabTrackInfo } from '../../band';
import { drawKeybed } from '../parts/keybed';
import { F_BODY, PAL, unit } from '../theme/tokens';
import { clockTime, keyUse, plural, type TimedNote } from './chart';
import { INSTRUMENT_PATHS, instrumentOf, type Instrument } from './instruments';
import type { Preview } from './preview';
import { isPlayable, type StagePlan } from './stagePlan';
import { useCanvas } from './useCanvas';
import { shake, useFocusFollows } from './useFocusFollows';

export function Disc({ kind }: { kind: Instrument }): JSX.Element {
  return (
    <span className="disc">
      <svg viewBox="0 0 30 30" aria-hidden="true"><path d={INSTRUMENT_PATHS[kind]} /></svg>
    </span>
  );
}

interface StagePlotProps {
  tracks: TabTrackInfo[];
  labels: string[]; // what to call each of them
  plan: StagePlan;
  selected: number; // track index
  switching: boolean; // the new part's chart is still being written
  notes: TimedNote[];
  durationSec: number;
  preview: Preview;
  onSelect(trackIndex: number): void;
  onLocked(): void;
}

const STACKED_ROW = 6; // a row this high, in rem, has room for a name under its disc

// An imported song as a stage seen from above. Take someone's place and the band plays the rest.
export function StagePlot(props: StagePlotProps): JSX.Element {
  const { tracks, labels, plan, selected, switching } = props;
  const deck = useRef<HTMLDivElement>(null);
  useFocusFollows(deck, selected);
  const beside = useLowRows(deck, plan.rows);
  const you = plan.spots.get(selected) ?? { x: 50, y: 52 };
  const others = tracks.length - 1;

  return (
    <div className="ss-plot">
      <div className="ss-plothead">
        <b>Where do you stand?</b>
        <span>
          {others > 0
            ? `${tracks.length} on stage. You take one, the band plays the other ${others}.`
            : 'You carry this one alone.'}
        </span>
      </div>
      <div
        ref={deck}
        role="group"
        aria-label="Players"
        className={`ss-deck${beside ? ' beside' : ''}${switching ? ' switching' : ''}`}
        style={plan.widest > 4 ? ({ '--room': `calc(76% / ${plan.widest - 1} - .4rem)` } as CSSProperties) : undefined}
      >
        <div className="ss-spot" style={{ left: `${you.x}%`, height: `${you.y + 58}%` }} />
        {tracks.map((track, i) => {
          const spot = plan.spots.get(track.index)!;
          const on = track.index === selected;
          const playable = isPlayable(track);
          return (
            <button
              key={track.index}
              type="button"
              tabIndex={on ? 0 : -1}
              aria-pressed={on}
              aria-disabled={!playable}
              title={track.name}
              aria-label={`${track.name.includes(labels[i]) ? track.name : labels[i]}, ${describe(track)}`}
              className={`ss-player${on ? ' sel' : ''}${playable ? '' : ' lock'}`}
              style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
              onClick={(e) => {
                if (playable) return props.onSelect(track.index);
                shake(e.currentTarget);
                props.onLocked();
              }}
            >
              <Disc kind={instrumentOf(track)} />
              <span className="who">
                <b>{labels[i]}</b>
                <small>{describe(track)}</small>
              </span>
            </button>
          );
        })}
      </div>
      <PartStrip notes={props.notes} durationSec={props.durationSec} preview={props.preview} />
      <div className="ss-lip">Audience</div>
    </div>
  );
}

// Three rows or more on a low deck. Names then go beside the discs.
function useLowRows(deck: RefObject<HTMLDivElement | null>, rows: number): boolean {
  const [low, setLow] = useState(false);
  useLayoutEffect(() => {
    const el = deck.current;
    if (!el) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setLow(rows > 2 && el.clientHeight / rows < STACKED_ROW * rem);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [deck, rows]);
  return low;
}

function describe(track: TabTrackInfo): string {
  if (track.isDrums) return 'the band has this';
  if (track.noteCount === 0) return 'nothing to play';
  return `${plural(track.noteCount, 'note')}, ${Math.round(track.peakNps * 12)} WPM`;
}

interface PartStripProps {
  notes: TimedNote[];
  durationSec: number;
  preview: Preview;
}

const BUSY = 0.8; // share of the busiest moment from which a column glows

// The part's whole life in one strip, taped along the front of the stage: which keys it lives on, and when it gets busy
function PartStrip({ notes, durationSec, preview }: PartStripProps): JSX.Element {
  const use = useMemo(() => keyUse(notes), [notes]);

  const draw = useCallback((g: CanvasRenderingContext2D, w: number, h: number) => {
    const U = unit(window.innerWidth, window.innerHeight);
    const pitch = h / 2.72;
    drawKeybed(g, { x: 0, y: 0, unit: pitch, rows: [0, 1, 2], use, lit: preview.lit });

    const left = pitch * 11.1 + 16 * U;
    const width = w - left;
    if (width <= 0 || notes.length === 0) return;
    const length = Math.max(durationSec, notes[notes.length - 1].time + 2);
    const columns = Math.max(1, Math.floor(width / (6 * U)));
    const counts = new Array<number>(columns).fill(0);
    for (const n of notes) counts[Math.min(columns - 1, Math.floor((n.time / length) * columns))]++;
    const most = Math.max(...counts);

    const base = h - U;
    const top = 20 * U;
    g.fillStyle = '#0c0908';
    g.fillRect(left, 0, width, h);
    counts.forEach((count, i) => {
      const height = Math.max(1.5 * U, (count / most) * (base - top));
      g.fillStyle = count >= most * BUSY ? PAL.amber : PAL.aluLo;
      g.fillRect(left + (i * width) / columns + 1, base - height, width / columns - 1.6 * U, height);
    });

    g.font = `600 ${12.5 * U}px ${F_BODY}`;
    g.textBaseline = 'top';
    g.textAlign = 'left';
    g.fillStyle = PAL.text;
    g.fillText(`Lives on ${plural(Object.keys(use).length, 'key')}`, left + 7 * U, 4 * U);
    g.textAlign = 'right';
    g.fillStyle = PAL.amber;
    g.fillText(`busiest at ${clockTime((counts.indexOf(most) / columns) * length)}`, w - 7 * U, 4 * U);
  }, [notes, durationSec, use, preview]);

  return <canvas className="ss-strip" ref={useCanvas(draw, preview)} aria-hidden="true" />;
}
