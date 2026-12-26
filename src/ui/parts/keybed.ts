// The small keyboard drawing, used three ways: how much each key is played, how often it was hit, or as lights.
//
// The rule: a letter or number sits on ONE flat colour, and its ink is chosen from that colour. No fill edge may
// pass behind a glyph. Every pairing below is at least 4.5:1.
import { F_BODY, GEL, GELD, PAL, ROW_CHARS, ROW_STAGGER, mix, unit as layoutUnit, type RowIndex } from '../theme/tokens';

export interface KeyRate {
  n: number; // times the key was due
  h: number; // times it was hit
}

export interface KeybedOptions {
  x: number; // left edge of an unshifted row's first key
  y: number;
  unit: number; // key pitch in px
  rows: RowIndex[]; // top to bottom
  rowHeight?: number; // row pitch as a share of the key pitch, default 0.9
  use?: Record<string, number>; // times each key is played: heat map
  rate?: Record<string, KeyRate>; // hit rate per key: letter, percentage and a bar
  weak?: string | null; // key to outline as the weakest
  lit?: Record<string, 1 | 2>; // 1 hit, 2 missed
}

interface Skin {
  ground: string;
  ink: string;
}

// The tints skip the middle of each ramp: there, neither ink can be read
const HEAT_STEPS = [
  { k: 0, ink: PAL.text },
  { k: 0.15, ink: PAL.text },
  { k: 0.7, ink: PAL.onGel },
  { k: 1, ink: PAL.onGel },
];
const TINTS: Skin[][] = GEL.map((gel, row) =>
  HEAT_STEPS.map(({ k, ink }) => ({ ground: mix(GELD[row], gel, k), ink })),
);
const UNUSED: Skin = { ground: PAL.case, ink: PAL.unlit };
const LIT: Skin = { ground: PAL.text, ink: PAL.onGel };
const MISSED: Skin = { ground: PAL.red, ink: PAL.onGel };
const OWNED_RATE = 0.86; // from here on a key glows

function heatTint(share: number): number {
  if (share < 0.2) return 0;
  if (share < 0.45) return 1;
  return share < 0.75 ? 2 : 3;
}

interface Cap {
  key: string;
  row: RowIndex;
  x: number;
  y: number;
  w: number;
  h: number;
  press: number; // how far a lit key is down
  skin: Skin;
}

export function drawKeybed(g: CanvasRenderingContext2D, o: KeybedOptions): void {
  const U = layoutUnit(window.innerWidth, window.innerHeight);
  const rowPitch = o.unit * (o.rowHeight ?? 0.9);
  const most = Math.max(1, ...Object.values(o.use ?? {}));
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  o.rows.forEach((row, r) => {
    [...ROW_CHARS[row]].forEach((key, i) => {
      const light = o.lit?.[key];
      const rate = o.rate?.[key];
      const share = rate && rate.n > 0 ? rate.h / rate.n : null;
      const strong = share !== null && share >= OWNED_RATE;
      let skin = UNUSED;
      if (light) skin = light === 2 ? MISSED : LIT;
      else if (share !== null) skin = TINTS[row][strong ? 3 : 0];
      else if (!o.rate && o.use?.[key]) skin = TINTS[row][heatTint(o.use[key] / most)];

      const cap: Cap = {
        key,
        row,
        x: o.x + (i + ROW_STAGGER[row]) * o.unit,
        y: o.y + r * rowPitch,
        w: o.unit - 3 * U,
        h: rowPitch - 3 * U,
        press: light ? 2 * U : 0,
        skin,
      };
      drawGround(g, cap, U);
      if (share !== null) drawRate(g, cap, share, strong, Boolean(light), o.unit, U);
      else drawLetter(g, cap, o.rate ? Math.max(12.5 * U, o.unit * 0.37) : Math.max(12 * U, o.unit * 0.44));

      if (o.rate && key === o.weak && !light) {
        g.strokeStyle = PAL.red;
        g.lineWidth = 3 * U;
        g.strokeRect(cap.x - U, cap.y - U, cap.w + 2 * U, cap.h + U);
      }
    });
  });
  g.restore();
}

function drawGround(g: CanvasRenderingContext2D, { x, y, w, h, press, skin }: Cap, U: number): void {
  g.fillStyle = '#050403';
  g.fillRect(x - U, y, w + 2 * U, h + 2.5 * U);
  g.fillStyle = skin.ground;
  g.fillRect(x, y + press, w, h - U - press);
}

function drawLetter(g: CanvasRenderingContext2D, { key, x, y, w, h, skin }: Cap, size: number): void {
  g.fillStyle = skin.ink;
  g.font = `800 ${size}px ${F_BODY}`;
  g.fillText(key.toUpperCase(), x + w / 2, y + h * 0.5);
}

function drawRate(
  g: CanvasRenderingContext2D,
  cap: Cap,
  share: number,
  strong: boolean,
  lit: boolean,
  pitch: number,
  U: number,
): void {
  const { x, y, w, h, press, row, skin } = cap;
  // The bar has its own slot along the foot of the cap; the digits end above it
  const barHeight = 4.5 * U;
  const barTop = y + h - U - barHeight;
  if (!lit) {
    g.fillStyle = strong ? mix(GELD[row], GEL[row], 0.45) : PAL.onGel;
    g.fillRect(x, barTop, w, barHeight);
    g.fillStyle = strong ? PAL.onGel : GEL[row];
    g.fillRect(x, barTop, w * share, barHeight);
  }

  const room = barTop - y;
  const letter = cap.key.toUpperCase();
  const digits = String(Math.round(share * 100));
  const letterFont = `800 ${Math.max(12.5 * U, pitch * 0.37)}px ${F_BODY}`;
  const digitSize = Math.max(12.5 * U, pitch * 0.36);
  g.fillStyle = skin.ink;
  g.font = letterFont;
  if (room >= 30 * U) {
    g.fillText(letter, x + w / 2, y + room * 0.28 + press / 2);
    g.font = `700 ${digitSize}px ${F_BODY}`;
    g.fillText(digits, x + w / 2, y + room * 0.75 + press / 2);
    return;
  }

  // Four rows leave shallow caps: the letter gets a reversed chip on the left and the number the rest of the cap,
  // or key 4 at 58% would read as 458
  const chipWidth = Math.max(13 * U, g.measureText(letter).width + 4 * U);
  const middle = y + room * 0.54 + press / 2;
  g.fillStyle = lit || strong ? PAL.onGel : GEL[row];
  g.fillRect(x, y + press, chipWidth, room - press - 1.5 * U);
  g.fillStyle = lit ? PAL.text : strong ? GEL[row] : PAL.onGel;
  g.fillText(letter, x + chipWidth / 2, middle);

  g.fillStyle = skin.ink;
  g.font = `700 ${digitSize}px ${F_BODY}`;
  const free = w - chipWidth - 4 * U;
  const wanted = g.measureText(digits).width;
  if (wanted > free) g.font = `700 ${Math.max(12 * U, (digitSize * free) / wanted)}px ${F_BODY}`;
  g.fillText(digits, x + (chipWidth + w) / 2, middle);
}
