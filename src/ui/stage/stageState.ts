// What the drawing modules see of a run. StageEngine keeps it up to date; nothing here is React state.
import type { ScheduledNote, TimingGrade } from '../../engine/TimingEngine';
import { baseKey, isShiftKey, type KeyMapping } from '../../data/keymap';
import type { Song } from '../../data/songs/types';
import { ROW_CHARS, type RowIndex } from '../theme/tokens';
import { laneOf, WINDOW_SEC, type Geometry } from './geometry';
import type { Tier } from './house/House';

export const ROOMS: ReadonlyArray<{ name: string; sign: string; at: number }> = [
  { name: 'Rehearsal room', sign: 'THE ROOM', at: 0 },
  { name: 'Basement club', sign: 'THE CLUB', at: 10 },
  { name: 'City hall', sign: 'THE HALL', at: 18 },
  { name: 'The arena', sign: 'THE ARENA', at: 25 },
];
export const FEVER_COMBO = 25;
export const SOLD_OUT_COMBO = 50;
export const ENCORE_COMBO = 100;

export function tierOf(combo: number): Tier {
  return combo >= ROOMS[3].at ? 3 : combo >= ROOMS[2].at ? 2 : combo >= ROOMS[1].at ? 1 : 0;
}

// One physical key: where it is, and what just happened to it
export interface StageKey {
  id: string;
  label: string;
  row: RowIndex;
  lane: number;
  punct: boolean;
  down: boolean;
  hit: number; // light on the lane and the cap, fades
  ring: number; // light falling on the key from the lip, fades
  hold: number; // seconds the light stays up for a held note
  good: boolean; // lit by a hit
  bad: boolean; // lit by a wrong or missed note
  cross: number; // seconds the red cross stays
}

function createKeys(): Map<string, StageKey> {
  const keys = new Map<string, StageKey>();
  ROW_CHARS.forEach((chars, row) =>
    [...chars].forEach((id, column) =>
      keys.set(id, {
        id, label: id.toUpperCase(), row: row as RowIndex, lane: laneOf(row as RowIndex, column), punct: /\W/.test(id),
        down: false, hit: 0, ring: 0, hold: 0, good: false, bad: false, cross: 0,
      }),
    ),
  );
  return keys;
}

export function clearKey(k: StageKey): void {
  k.down = k.good = k.bad = false;
  k.hit = k.ring = k.hold = k.cross = 0;
}

// The same key struck again and again. Drawn as one joined block, each strike owning its piece.
export interface Run {
  first: number;
  last: number;
  gap: number; // shortest gap inside it, seconds
}

export type HoldState = 'none' | 'held' | 'full' | 'torn';

export interface StageNote {
  index: number;
  source: ScheduledNote; // the engine's own record: read hit and grade from here
  time: number;
  holdEnd: number;
  key: StageKey;
  shift: boolean;
  run: Run | null;
  gap: number; // seconds of room behind this note in its lane
  after: number; // the same, to the next note of another key close by
  hold: HoldState;
  heldBy: StageKey | null;
  tornAt: number;
}

export const NO_NEIGHBOUR = 9; // "far away", in seconds
const RUN_GAP_SEC = 0.42;
const HOLD_SEC = 0.45;

export const isHold = (n: StageNote) => n.source.duration >= HOLD_SEC;
export const isJudged = (n: StageNote) => n.source.hit || n.source.grade !== null;

// Everything about the chart that drawing needs, worked out once per schedule
export function buildNotes(
  schedule: readonly ScheduledNote[],
  keys: Map<string, StageKey>,
  keyForNote: (note: string) => string | null,
): StageNote[] {
  const notes: StageNote[] = [];
  for (const source of schedule) {
    const id = source.key ?? keyForNote(source.note);
    const key = id === null ? undefined : keys.get(baseKey(id));
    if (id === null || !key) throw new Error(`No key plays ${source.note}`);
    notes.push({
      index: source.index, source, time: source.time, holdEnd: source.time + source.duration * 0.94, key, shift: isShiftKey(id),
      run: null, gap: NO_NEIGHBOUR, after: NO_NEIGHBOUR, hold: 'none', heldBy: null, tornAt: 0,
    });
  }
  findRuns(notes);
  findGaps(notes);
  return notes;
}

function findRuns(notes: StageNote[]): void {
  for (let i = 0; i < notes.length; ) {
    let last = i;
    let gap = NO_NEIGHBOUR;
    while (last + 1 < notes.length) {
      const a = notes[last];
      const b = notes[last + 1];
      if (b.key !== a.key || b.shift !== a.shift || b.time - a.time >= RUN_GAP_SEC) break;
      gap = Math.min(gap, b.time - a.time);
      last++;
    }
    if (last > i) {
      const run: Run = { first: i, last, gap };
      for (let j = i; j <= last; j++) notes[j].run = run;
    }
    i = last + 1;
  }
}

function findGaps(notes: StageNote[]): void {
  notes.forEach((n, i) => {
    if (n.run) n.gap = n.run.gap;
    if (n.run && i !== n.run.last) return;
    for (let j = i + 1; j < Math.min(notes.length, i + 4); j++) {
      const next = notes[j];
      if (Math.abs(next.key.lane - n.key.lane) < 0.9 && next.time - n.time > 0.02) {
        n.after = next.time - n.time;
        if (!n.run) n.gap = n.after;
        return;
      }
    }
  });
}

export interface Judgement {
  text: string;
  detail: string;
  grade: Exclude<TimingGrade, 'miss'>;
  lane: number;
  life: number;
  width: number; // of text and detail at 1U, 0 until measured
  detailWidth: number;
}

export type StampKind = 'miss' | 'early' | 'late' | 'addShift' | 'noShift' | 'wanted';

export interface Stamp {
  key: StageKey;
  kind: StampKind;
  due: StageNote | null;
  ms: number;
  life: number;
  full: number; // life it started with
  width: number; // half the stamp, in U
}

export interface Spark {
  lane: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  row: RowIndex;
}

export interface GridLine {
  time: number;
  bar: boolean;
}

export interface StageState {
  geo: Geometry;
  dpr: number;
  t: number; // schedule time, real seconds. The engine's clock, never our own.
  windowSec: number;
  song: Song | null;
  partName: string;
  keymap: KeyMapping;
  look: number;
  keyHints: boolean;
  keys: Map<string, StageKey>;
  activeKeys: StageKey[]; // the keys on this keyboard: 30 or 40
  shiftDown: boolean;

  notes: StageNote[];
  grid: GridLine[];
  gridIndex: number;
  secPerBeat: number;
  next: number; // first note not judged yet
  from: number; // visible slice: from <= i < to
  to: number;
  lead: number; // first note that can still be hit, or -1
  resumeAt: number | null; // while counting back in: judged notes before this are ghosts

  digit: number; // the 3-2-1, or 0
  runUpBeat: number; // beats until play resumes
  countPulse: number;
  running: boolean;
  paused: boolean;
  over: boolean;

  score: number;
  rolled: number; // the score as shown, catching up
  combo: number;
  multiplier: number;
  judged: number;
  accuracy: number;
  tier: Tier;
  fever: number;
  feverLost: number;
  energy: number;
  bump: number;
  dip: number;
  comboPop: number;
  lost: { combo: number; life: number } | null;
  sign: { text: string; age: number } | null;
  notice: { text: string; life: number } | null;
  plate: number; // opacity of whatever hangs in the slot under the truss

  judgement: Judgement | null;
  stamps: Stamp[];
  sparks: Spark[];
  holds: StageNote[];
  cuts: { key: StageKey; row: RowIndex; life: number }[];
  ticks: number[]; // last timing errors, seconds
}

// Everything a run changes, back to nothing. Called for each new run: the stage itself is not remounted.
export function emptyRun() {
  return {
    t: 0, song: null, partName: '', shiftDown: false,
    notes: [], grid: [], gridIndex: 0, secPerBeat: 0.5, next: 0, from: 0, to: 0, lead: -1, resumeAt: null,
    digit: 0, runUpBeat: 0, countPulse: 0, running: false, paused: false, over: false,
    score: 0, rolled: 0, combo: 0, multiplier: 1, judged: 0, accuracy: 100,
    tier: 0, fever: 0, feverLost: 0, energy: 0, bump: 0, dip: 0, comboPop: 0,
    lost: null, sign: null, notice: null, plate: 1,
    judgement: null, stamps: [], sparks: [], holds: [], cuts: [], ticks: [],
  } satisfies Partial<StageState>;
}

export function createState(geo: Geometry): StageState {
  const keys = createKeys();
  return {
    ...emptyRun(), geo, dpr: 1, windowSec: WINDOW_SEC, keymap: {}, look: 0, keyHints: true, keys, activeKeys: [...keys.values()],
  };
}

// How far down the catwalk a note is
export function depth(s: StageState, n: StageNote): number {
  return s.geo.q((n.time - s.t) / s.windowSec);
}

// Remove finished items without allocating. Order is not kept.
export function sweep<T>(items: T[], keep: (item: T) => boolean): void {
  for (let i = items.length - 1; i >= 0; i--) {
    if (keep(items[i])) continue;
    items[i] = items[items.length - 1];
    items.pop();
  }
}
