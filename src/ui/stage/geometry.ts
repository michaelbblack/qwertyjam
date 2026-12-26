// Where everything on the catwalk is. One function of the window size and the number of key rows.
import { ROW_CHARS, ROW_STAGGER, unit, type RowIndex } from '../theme/tokens';

// Seconds a note is in view at note speed 100%
export const WINDOW_SEC = 2.1;
// The hit window and the moment the engine calls a miss, in seconds. Same as TimingEngine.
export const GOOD_SEC = 0.13;
export const TIMEOUT_SEC = 0.18;

const FAR_SCALE = 0.64; // lane width at the far end
const CURVE = 0.04; // how much far notes bunch up. Small, so repeats keep their spacing.
const CENTRE = 5.375; // puts the middle of the three letter rows on the middle of the screen
export const SHIFT_CAP_WIDTH = 1.42; // of the key pitch

export type RowCount = 3 | 4;

export interface Geometry {
  W: number;
  H: number;
  U: number; // 1px at 1280x720
  u: number; // key pitch, and lane width at the strike line
  rows: RowCount;
  cx: number;
  top: number; // far end of the catwalk
  line: number; // strike line
  edge: number; // lip of the stage
  length: number; // line - top
  half: number; // half the catwalk's width, in lanes
  lip: number; // q at the lip (negative)
  capHeight: number;
  rowPitch: number;
  firstRow: number; // from the lip to the first row of caps
  dash: number[]; // plumb lines
  // p is time until the note over the window. q is 0 at the strike line, 1 at the far end, negative when late.
  q(p: number): number;
  y(q: number): number;
  scale(q: number): number;
  x(lane: number, q: number): number;
  keyX(lane: number): number; // same lane, on the keyboard
  keyY(row: RowIndex): number;
}

// Position of a key across the board, in key pitches from the middle
export function laneOf(row: RowIndex, column: number): number {
  return column + ROW_STAGGER[row] + 0.5 - CENTRE;
}

const LANES = new Map(
  ROW_CHARS.flatMap((keys, row) => [...keys].map((k, column) => [k, laneOf(row as RowIndex, column)] as const)),
);

export function laneOfKey(key: string): number {
  return LANES.get(key) ?? 0;
}

// The catwalk is a raked ramp: y is close to linear in time and lane width narrows linearly with y, so lane edges
// are straight while far notes keep their spacing. Between the line and the lip is the late zone, tall enough for
// a whole tile until its hit window closes.
export function makeGeometry(W: number, H: number, rows: RowCount): Geometry {
  const U = unit(W, H);
  const u = 84 * U;
  const four = rows === 4;
  const edge = H - (four ? 200 : 184) * U;
  const line = edge - 58 * U;
  const top = 114 * U;
  const length = line - top;
  const cx = W / 2;
  const firstRow = (four ? 35 : 37) * U;
  const rowPitch = (four ? 40 : 46) * U;
  const scale = (q: number) => 1 - (1 - FAR_SCALE) * q;
  return {
    W, H, U, u, rows, cx, top, line, edge, length, firstRow, rowPitch, scale,
    half: four ? 6.1 : 5.6,
    lip: -(edge - line) / length,
    capHeight: (four ? 33 : 39) * U,
    dash: [5 * U, 7 * U],
    q: (p) => (p <= 0 ? p * (1 + CURVE) : (p * (1 + CURVE)) / (1 + CURVE * p)),
    y: (q) => line - length * q,
    x: (lane, q) => cx + lane * u * scale(q),
    keyX: (lane) => cx + lane * u,
    // The number row sits above the letters when it is there
    keyY: (row) => edge + firstRow + (four ? (row + 1) % 4 : row) * rowPitch,
  };
}
