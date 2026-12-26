// Gives every track of a tab a place to stand: singers and guitars in front, drums at the back.
import type { TabTrackInfo } from '../../band';
import { instrumentOf } from './instruments';

const FULL_ROW = 4;

export interface StagePlan {
  spots: Map<number, { x: number; y: number }>; // by track index, in percent of the deck
  order: number[]; // playable tracks as the arrows walk them, back row first, left to right
  rows: number;
  widest: number; // players in the fullest row
}

export function isPlayable(track: TabTrackInfo): boolean {
  return !track.isDrums && track.noteCount > 0;
}

function sortIntoRows(tracks: TabTrackInfo[]): TabTrackInfo[][] {
  const front: TabTrackInfo[] = [];
  let middle: TabTrackInfo[] = [];
  const spare: TabTrackInfo[] = []; // a fourth row, behind the middle one, for a very big band
  const back: TabTrackInfo[] = [];
  for (const track of tracks) {
    const kind = instrumentOf(track);
    if (kind === 'drums') back.push(track);
    else if (kind === 'mic' || (kind === 'guitar' && front.length < FULL_ROW)) front.push(track);
    else if (kind === 'bass' || kind === 'guitar') middle.push(track);
    else back.push(track);
  }
  while (front.length > FULL_ROW) middle.push(front.pop()!);
  while (middle.length > FULL_ROW) back.push(middle.pop()!);
  while (back.length > FULL_ROW && middle.length < FULL_ROW) middle.push(back.shift()!);
  if (back.length > FULL_ROW) {
    const crowd = [...back.splice(0, back.length - FULL_ROW), ...middle];
    spare.push(...crowd.splice(0, Math.floor(crowd.length / 2)));
    middle = crowd;
  }
  if (!front.length && middle.length) front.push(middle.pop()!);

  // The kit goes in the middle of the back row
  const kit = back.findIndex((t) => t.isDrums);
  if (kit >= 0) {
    const [drums] = back.splice(kit, 1);
    back.splice(Math.floor(back.length / 2 + 0.5), 0, drums);
  }
  return [back, spare, middle, front].filter((row) => row.length > 0);
}

const ROW_HEIGHTS: Record<number, number[]> = { 1: [52], 2: [28, 72], 3: [17, 49, 81], 4: [13, 38, 63, 88] };

function placeInRow(count: number, k: number, isFront: boolean): number {
  if (count === 1) return 50;
  if (count === 2) return isFront ? 32 + 36 * k : 27 + 46 * k;
  return 12 + (76 * k) / (count - 1);
}

export function planStage(tracks: TabTrackInfo[]): StagePlan {
  const rows = sortIntoRows(tracks);
  const spots: StagePlan['spots'] = new Map();
  const order: number[] = [];
  rows.forEach((row, r) => {
    row.forEach((track, k) => {
      spots.set(track.index, { x: placeInRow(row.length, k, r === rows.length - 1), y: ROW_HEIGHTS[rows.length][r] });
      if (isPlayable(track)) order.push(track.index);
    });
  });
  return { spots, order, rows: rows.length, widest: Math.max(...rows.map((row) => row.length)) };
}
