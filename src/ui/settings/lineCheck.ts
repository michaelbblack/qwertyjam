// The sums behind the line check: which click a tap belongs to, and what a set of taps says about the player

export const LISTEN = 4; // clicks to find the pulse
export const CLICKS = 12; // then eight that count
export const CLICK_MS = 600;
export const OFFSET_LIMIT = 200;

const NEAR_MS = 260; // further than this from any click is not a tap at it
const ENOUGH_TAPS = 5;
const LOOSE_MS = 38; // typical swing around the middle that is still trustworthy

// How late a tap is, or null if it does not count. sinceFirst: ms from the first click to the tap.
export function tapDelta(sinceFirst: number): number | null {
  const click = Math.round(sinceFirst / CLICK_MS);
  const delta = sinceFirst - click * CLICK_MS;
  return click < LISTEN || click >= CLICKS || Math.abs(delta) > NEAR_MS ? null : delta;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export type Verdict = { kind: 'few' } | { kind: 'loose'; swing: number } | { kind: 'good'; offset: number };

export function judgeTaps(deltas: number[]): Verdict {
  if (deltas.length < ENOUGH_TAPS) return { kind: 'few' };
  const middle = median(deltas);
  const swing = median(deltas.map((d) => Math.abs(d - middle)));
  return swing > LOOSE_MS ? { kind: 'loose', swing: Math.round(swing) } : { kind: 'good', offset: Math.round(middle) };
}

export function clampOffset(ms: number): number {
  return Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, ms));
}

export function signed(ms: number): string {
  return `${ms > 0 ? '+' : ''}${ms}`;
}
