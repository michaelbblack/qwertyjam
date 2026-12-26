import { useCallback, useMemo, type JSX } from 'react';
import { drawKeybed } from '../parts/keybed';
import { GEL, rowOf, unit, type RowIndex } from '../theme/tokens';
import { keyUse, plural, type TimedNote } from './chart';
import type { Preview } from './preview';
import { Disc } from './StagePlot';
import { useCanvas } from './useCanvas';

const ROWS: RowIndex[] = [3, 0, 1, 2]; // the built-in layout keeps its sharps on the number row
const KEY_ASPECT = 0.87;

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Semitones above C0
function pitchOf(note: string): number {
  const parts = /^([A-G])(#?)(-?\d+)$/.exec(note);
  return parts ? STEPS[parts[1]] + (parts[2] ? 1 : 0) + 12 * Number(parts[3]) : 0;
}

// A built-in song has no band, so instead of a stage plot: where the tune lies under your fingers, and the tune itself
export function HandsMap({ notes, preview }: { notes: TimedNote[]; preview: Preview }): JSX.Element {
  const use = useMemo(() => keyUse(notes), [notes]);
  const usesSharps = Object.keys(use).some((key) => rowOf(key) === 3);

  const draw = useCallback((g: CanvasRenderingContext2D, w: number, h: number) => {
    const U = unit(window.innerWidth, window.innerHeight);
    const pitch = Math.min((w * 0.7) / 11, (h * 0.66) / ROWS.length / KEY_ASPECT);
    const x = w * 0.27 + (w * 0.7 - pitch * 11.3) / 2 + pitch / 2;
    const y = h * 0.03 + (h * 0.68 - pitch * KEY_ASPECT * ROWS.length) / 2;
    drawKeybed(g, { x, y, unit: pitch, rows: ROWS, use, lit: preview.lit });
    drawTune(g, notes, preview.time, w, h, U);
  }, [notes, use, preview]);

  return (
    <div className="ss-plot solo">
      <div className="ss-plothead">
        <b>Where your hands go</b>
        <span>
          {plural(notes.length, 'note')} on {plural(Object.keys(use).length, 'key')}.
          {usesSharps && ' Number row plays the sharps.'}
        </span>
      </div>
      <div className="ss-deck">
        <div className="ss-spot" style={{ left: '50%', height: '112%' }} />
        <div className="ss-player sel" style={{ left: '50%', top: '50%' }}>
          <Disc kind="keys" />
          <b>You carry the tune</b>
          <small>solo spot</small>
        </div>
      </div>
      <canvas className="ss-hands" ref={useCanvas(draw, preview)} aria-hidden="true" />
    </div>
  );
}

// The tune as you will play it: left to right is time, up is pitch, colour is the row
function drawTune(
  g: CanvasRenderingContext2D,
  notes: TimedNote[],
  now: number | null,
  w: number,
  h: number,
  U: number,
): void {
  if (notes.length === 0) return;
  const top = h * 0.76;
  const height = h * 0.2;
  const start = notes[0].time;
  const last = notes[notes.length - 1];
  const length = last.time + last.duration - start || 1;
  const pitches = notes.map((n) => pitchOf(n.note));
  const low = Math.min(...pitches);
  const range = Math.max(...pitches) - low || 1;
  const xAt = (time: number) => w * 0.04 + ((time - start) / length) * w * 0.92;

  g.fillStyle = '#0c0908';
  g.fillRect(w * 0.03, top - 6 * U, w * 0.94, height + 12 * U);
  notes.forEach((n, i) => {
    g.fillStyle = GEL[rowOf(n.key) ?? 1];
    g.globalAlpha = now !== null && n.time <= now ? 1 : 0.72;
    const y = top + height - 6 * U - ((pitches[i] - low) / range) * (height - 6 * U);
    g.fillRect(xAt(n.time), y, Math.max(3 * U, (n.duration / length) * w * 0.92 - 1.5 * U), 5 * U);
  });
  g.globalAlpha = 1;
  if (now === null) return;
  g.fillStyle = '#ffffff';
  g.fillRect(xAt(now), top - 6 * U, 2 * U, height + 12 * U);
}
