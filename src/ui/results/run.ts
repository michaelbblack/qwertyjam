// What the results screen shows, worked out once from the finished run. Nothing here is saved.
import { baseKey, isShiftKey } from '../../data/keymap';
import { songTimingBpm, type Song } from '../../data/songs/types';
import type { LetterGrade } from '../../engine/ScoreEngine';
import type { TimingGrade } from '../../engine/TimingEngine';
import type { GameResults } from '../../game/GameController';
import {
  getLevelInfo,
  loadProgress,
  type AchievementDef,
  type LevelInfo,
  type ProgressUpdate,
} from '../../game/progression';
import type { RecordUpdate } from '../../game/records';
import type { KeyRate } from '../parts/keybed';
import type { RowIndex } from '../theme/tokens';

export const GRADES: readonly LetterGrade[] = ['F', 'D', 'C', 'B', 'A', 'S']; // worst to best
export type Room = 0 | 1 | 2 | 3;

export const FEWEST_NOTES = 3; // a key needs this many before its rate means anything

const ROOMS = ['the rehearsal room', 'the basement club', 'the city hall', 'the arena'];
const ROOM_STEPS = [10, 18, 25]; // combo that opens the next room

// What the night was depends on how you played and on how big a room you filled: LINES[room][grade]
const LINES = [
  ['Nobody saw that', 'Tune up, run it again', 'Getting tighter', 'Ready for a real room', 'Book a gig', 'Wasted on a rehearsal room'],
  ['The bar did well', 'Rough night at the club', 'They clapped', 'Solid set', 'The club wants more', 'Tore the club apart'],
  ['Long walk to the van', 'The hall echoed', 'Polite applause', 'You held the hall', 'The hall is on its feet', 'Brought the balcony down'],
  ['Lights up, load out', 'Lost them by the encore', 'Half the arena sang', 'The arena stayed', 'The arena wants more', 'Tore the roof off'],
];

// A note that was judged. Times are seconds on the song's 1x timeline.
export interface PlayedNote {
  time: number;
  duration: number;
  pitch: string;
  key: string | null; // key id, 'shift+' included
  hit: boolean;
  combo: number; // the running combo after this note
}

export interface WeakKey extends KeyRate {
  key: string;
}

export interface XpStory {
  gained: number; // 0 when the set was cut short
  before: LevelInfo;
  after: LevelInfo;
}

export interface ResultRun {
  song: Song;
  layerIndex: number;
  speed: number;
  part: string;
  early: boolean;
  letter: LetterGrade;
  grade: number; // index into GRADES
  room: Room;
  headline: string;
  summary: string;
  score: number;
  counts: Record<TimingGrade, number>;
  accuracy: number;
  maxCombo: number;
  judged: number;
  total: number;
  tallied: number; // notes the score engine counted
  fullCombo: boolean;
  newRecord: boolean;
  previousBest: number | null; // accuracy
  notes: PlayedNote[];
  start: number; // first and last note of the whole part, played or not
  end: number;
  keyRows: RowIndex[];
  keys: Record<string, KeyRate>;
  weakest: WeakKey | null;
  xp: XpStory;
  achievements: AchievementDef[];
}

interface RunInput {
  results: GameResults;
  early: boolean;
  recordInfo: RecordUpdate | null;
  progressInfo: ProgressUpdate | null;
  previousBest: number | null;
  keyForNote(note: string): string | null;
}

// `timeline` is in chart order, so entry i belongs to note i of the layer
function playedNotes(results: GameResults, keyForNote: (note: string) => string | null): PlayedNote[] {
  const { song, layerIndex, speed, timeline } = results;
  const secondsPerBeat = 60 / songTimingBpm(song);
  let combo = 0;
  return song.layers[layerIndex].notes
    .map((note, i) => ({ note, entry: timeline[i] }))
    .filter(({ entry }) => entry?.grade)
    .sort((a, b) => a.entry.time - b.entry.time)
    .map(({ note, entry }) => {
      const hit = entry.grade !== 'miss';
      combo = hit ? combo + 1 : 0;
      return {
        time: entry.time * speed,
        duration: note.duration * secondsPerBeat,
        pitch: note.note,
        key: note.key ?? keyForNote(note.note),
        hit,
        combo,
      };
    });
}

function ratePerKey(notes: readonly PlayedNote[]): Record<string, KeyRate> {
  const rates: Record<string, KeyRate> = {};
  for (const note of notes) {
    if (!note.key) continue;
    const rate = (rates[baseKey(note.key)] ??= { n: 0, h: 0 });
    rate.n++;
    if (note.hit) rate.h++;
  }
  return rates;
}

// The lowest rate among keys used at least three times, unless even that one was nearly always hit
function weakestKey(rates: Record<string, KeyRate>): WeakKey | null {
  let weakest: WeakKey | null = null;
  for (const [key, { n, h }] of Object.entries(rates)) {
    if (n >= FEWEST_NOTES && (!weakest || h / n < weakest.h / weakest.n)) weakest = { key, n, h };
  }
  return weakest && weakest.h / weakest.n < 0.95 ? weakest : null;
}

function xpStory(progress: ProgressUpdate | null): XpStory {
  const { xp } = loadProgress(); // the run is already in it
  const gained = progress?.xpGained ?? 0;
  return { gained, before: getLevelInfo(Math.max(0, xp - gained)), after: progress?.levelInfo ?? getLevelInfo(xp) };
}

export function describeRun({ results, early, recordInfo, progressInfo, previousBest, keyForNote }: RunInput): ResultRun {
  const { song, layerIndex, score, speed, timeline } = results;
  const layer = song.layers[layerIndex];
  const notes = playedNotes(results, keyForNote);
  const times = timeline.map((n) => n.time * speed);
  const grade = GRADES.indexOf(results.grade);
  const room = ROOM_STEPS.filter((step) => score.maxCombo >= step).length as Room;
  const total = timeline.length;
  const keys = ratePerKey(notes);
  return {
    song,
    layerIndex,
    speed,
    part: song.partName ?? layer.name,
    early,
    letter: results.grade,
    grade,
    room,
    headline: early ? 'Set cut short' : LINES[room][grade],
    summary: early
      ? `You stopped ${percentPlayed(notes.length, total)}% of the way through`
      : `You played ${ROOMS[room]} with ${score.accuracy.toFixed(1)}% accuracy`,
    score: score.score,
    counts: { perfect: score.perfects, great: score.greats, good: score.goods, miss: score.misses },
    accuracy: score.accuracy,
    maxCombo: score.maxCombo,
    judged: notes.length,
    total,
    tallied: score.totalNotes,
    fullCombo: !early && score.misses === 0 && score.totalNotes > 0,
    newRecord: !early && Boolean(recordInfo && !recordInfo.firstPlay && recordInfo.newBestScore),
    previousBest,
    notes,
    start: times[0] ?? 0,
    end: times[times.length - 1] ?? 0,
    keyRows: song.keymap ? [0, 1, 2] : [3, 0, 1, 2],
    keys,
    weakest: weakestKey(keys),
    xp: xpStory(early ? null : progressInfo),
    achievements: early ? [] : (progressInfo?.newAchievements ?? []),
  };
}

export function percentPlayed(judged: number, total: number): number {
  return total ? Math.round((judged / total) * 100) : 0;
}

// A slower speed worth offering, or null when this run was already as slow as it gets
export function slowerSpeed(speed: number): number | null {
  const slower = Math.max(0.5, Math.round((speed - 0.25) * 4) / 4);
  return slower < speed ? slower : null;
}

export function keyName(keyId: string): string {
  return `${isShiftKey(keyId) ? 'Shift+' : ''}${baseKey(keyId).toUpperCase()}`;
}
