// Your keys. The idle board is baked; each frame repaints only the caps that are lit, pressed or coming up.
import { F_BODY, GEL, GELD, PAL } from '../theme/tokens';
import { context2d, makeCanvas } from '../parts/sprites';
import { GOOD_SEC, laneOfKey, SHIFT_CAP_WIDTH, type Geometry } from './geometry';
import { clearKey, isJudged, type StageKey, type StageNote, type StageState } from './stageState';

type G2D = CanvasRenderingContext2D;

const IDLE_FACE = '#2a221d';
const IDLE_WALL = '#120e0c';
const WALL = 8; // front of a cap, in U
const TRAVEL = 5; // how far a pressed cap sinks, in U
const STAGE_AHEAD_SEC = 2.6;
const FRAME_SEC = 0.9; // the white frame closes in on the next key over this long

type ShiftCue = 'idle' | 'soon' | 'now';

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class KeyboardView {
  private idle: HTMLCanvasElement | null = null;
  // The next three different keys, nearest first
  private readonly staged: (StageNote | null)[] = [null, null, null];
  private frame: Frame | null = null;

  // Call after the size, the layout or the fonts change
  bake(s: StageState): void {
    const G = s.geo;
    this.idle = makeCanvas(G.W * s.dpr, (G.H - G.edge) * s.dpr);
    const g = context2d(this.idle);
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, -G.edge * s.dpr);
    for (const k of s.activeKeys) {
      const blank = { ...k };
      clearKey(blank);
      this.drawKey(g, s, blank, -1, null);
    }
    if (G.rows === 3) drawShiftCap(g, G, 'idle', false);
  }

  draw(g: G2D, s: StageState): void {
    const G = s.geo;
    if (!this.idle) this.bake(s);
    if (this.idle) g.drawImage(this.idle, 0, G.edge, G.W, G.H - G.edge);
    this.frame = null;
    const shift = this.stage(s);
    for (const k of s.activeKeys) {
      const rank = this.rankOf(k);
      if (rank >= 0 || k.hit > 0.1 || k.down || k.cross > 0) this.drawKey(g, s, k, rank, this.staged[rank] ?? null);
    }
    if (this.frame) {
      const { x, y, w, h } = this.frame as Frame;
      g.strokeStyle = '#fff';
      g.lineWidth = 3 * G.U;
      g.strokeRect(x, y, w, h);
    }
    if (G.rows === 3 && (shift !== 'idle' || s.shiftDown)) drawShiftCap(g, G, shift, s.shiftDown);
  }

  private rankOf(k: StageKey): number {
    for (let i = 0; i < 3; i++) if (this.staged[i]?.key === k) return i;
    return -1;
  }

  // Finds the next three keys, and whether Shift is needed for the very next note or one of the two after it
  private stage(s: StageState): ShiftCue {
    this.staged.fill(null);
    if (!s.keyHints) return 'idle';
    let found = 0;
    let shift: ShiftCue = 'idle';
    for (let i = s.next; i < s.notes.length && found < 3; i++) {
      const n = s.notes[i];
      if (n.time - s.t > STAGE_AHEAD_SEC) break;
      if (isJudged(n) || n.time < s.t - GOOD_SEC) continue;
      if (n.shift && shift === 'idle') shift = found === 0 ? 'now' : 'soon';
      if (this.staged[0]?.key === n.key || this.staged[1]?.key === n.key) continue;
      this.staged[found++] = n;
    }
    return shift;
  }

  // rank: 0 for the next key, 1 and 2 for the ones after, -1 for the rest
  private drawKey(g: G2D, s: StageState, k: StageKey, rank: number, due: StageNote | null): void {
    const G = s.geo;
    const { U } = G;
    const w = G.u - 5 * U;
    const h = G.capHeight;
    const face = h - WALL * U;
    const x = G.keyX(k.lane) - w / 2;
    const y = G.keyY(k.row);
    const gel = GEL[k.row];
    const next = rank === 0;
    const lit = !next && k.good && k.hit > 0.25;
    const bad = k.cross > 0;
    const dark = next || lit;
    const fill = next ? gel : lit ? PAL.text : bad ? '#5a2415' : rank > 0 ? GELD[k.row] : IDLE_FACE;
    const top = y + drawCap(g, U, x, y, w, h, k.down, fill, next ? GELD[k.row] : IDLE_WALL);

    if (!dark) {
      g.fillStyle = gel;
      g.globalAlpha = rank > 0 ? 1 : 0.5;
      g.fillRect(x, top + face - 3.5 * U, w, 3.5 * U);
      g.globalAlpha = 1;
    }
    if (rank === 1) {
      g.strokeStyle = gel;
      g.lineWidth = 2.5 * U;
      g.strokeRect(x + 1.5 * U, top + 1.5 * U, w - 3 * U, face - 3 * U);
    }
    if (next && due && due.time - s.t < FRAME_SEC) {
      const gap = Math.max(0, Math.min(1, (due.time - s.t) / FRAME_SEC)) * 13 * U;
      this.frame = { x: x - gap - U, y: top - gap - U, w: w + gap * 2 + 2 * U, h: face + gap * 2 + 2 * U };
    }

    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = dark ? PAL.onGel : PAL.text;
    g.font = `800 ${(k.punct ? 31 : 23) * U * (G.rows === 4 ? 0.9 : 1)}px ${F_BODY}`;
    g.fillText(k.label, x + 9 * U, top + face * (k.punct && k.id !== '/' ? 0.36 : 0.52));

    const shifted = due?.shift ?? false;
    if (shifted) drawShiftChip(g, U, x + 35 * U, top + face * 0.5, next ? PAL.onGel : PAL.text, next ? gel : PAL.onGel);
    if (bad) {
      // The cross sits where the pitch name was; the letter itself is never struck out
      drawCross(g, U, x, top, w, face, k.cross, next ? '#c4331a' : PAL.red);
    } else {
      g.textAlign = 'right';
      g.fillStyle = dark ? PAL.onGel : PAL.dim;
      g.font = `600 ${13 * U}px ${F_BODY}`;
      g.fillText(s.keymap[shifted ? `shift+${k.id}` : k.id] ?? '', x + w - 8 * U, top + face * 0.54);
    }
    if ((k.id === 'f' || k.id === 'j') && !k.down) {
      g.fillStyle = '#e3cfa8'; // the home bump, on the front wall
      g.fillRect(x + w / 2 - 9 * U, y + face + 1.5 * U, 18 * U, 3 * U);
    }
  }
}

// A lit top face, a front wall, and travel into its well. Returns how far the face has sunk.
function drawCap(
  g: G2D, U: number, x: number, y: number, w: number, h: number, down: boolean, face: string, wall: string,
): number {
  const sink = down ? TRAVEL * U : 0;
  const front = WALL * U;
  g.fillStyle = '#050302';
  g.fillRect(x - 2 * U, y - 1 * U, w + 4 * U, h + 4 * U);
  g.fillStyle = wall;
  g.fillRect(x, y + sink + h - front - 1 * U, w, front + 1 * U - sink);
  g.fillStyle = face;
  g.fillRect(x, y + sink, w, h - front);
  g.fillStyle = '#ffffff26';
  g.fillRect(x, y + sink, w, 1.6 * U);
  g.fillStyle = '#0000002e';
  g.fillRect(x, y + sink + h - front - 2 * U, w, 2 * U);
  return sink;
}

// An up arrow on a small chip, beside the letter
function drawShiftChip(g: G2D, U: number, x: number, y: number, chip: string, arrow: string): void {
  const q = 6 * U;
  g.fillStyle = chip;
  g.fillRect(x - 9 * U, y - 10 * U, 18 * U, 20 * U);
  g.strokeStyle = arrow;
  g.lineWidth = 2.4 * U;
  g.beginPath();
  g.moveTo(x - q, y);
  g.lineTo(x, y - q);
  g.lineTo(x + q, y);
  g.moveTo(x, y - q);
  g.lineTo(x, y + q * 1.1);
  g.stroke();
}

function drawCross(
  g: G2D, U: number, x: number, y: number, w: number, face: number, life: number, color: string,
): void {
  const cx = x + w - 20 * U;
  const cy = y + face * 0.5;
  const r = 9 * U;
  g.strokeStyle = color;
  g.lineWidth = 4.5 * U;
  g.globalAlpha = Math.min(1, life * 5);
  g.beginPath();
  g.moveTo(cx - r, cy - r);
  g.lineTo(cx + r, cy + r);
  g.moveTo(cx + r, cy - r);
  g.lineTo(cx - r, cy + r);
  g.stroke();
  g.strokeRect(x + 2 * U, y + 2 * U, w - 4 * U, face - 4 * U);
  g.globalAlpha = 1;
}

function drawShiftCap(g: G2D, G: Geometry, cue: ShiftCue, down: boolean): void {
  const { U, u } = G;
  const x = G.keyX(laneOfKey('z') - 0.5 - SHIFT_CAP_WIDTH);
  const w = SHIFT_CAP_WIDTH * u - 5 * U;
  const y = G.keyY(2);
  const face = G.capHeight - WALL * U;
  const now = cue === 'now';
  const top = y + drawCap(g, U, x, y, w, G.capHeight, down, now ? PAL.red : cue === 'soon' ? GELD[2] : IDLE_FACE, IDLE_WALL);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = now ? PAL.onGel : PAL.text;
  if (cue === 'soon') {
    // The outline needs the room the caption would take
    g.strokeStyle = PAL.red;
    g.lineWidth = 2.5 * U;
    g.strokeRect(x + 1.5 * U, top + 1.5 * U, w - 3 * U, face - 3 * U);
    g.font = `800 ${18 * U}px ${F_BODY}`;
    g.fillText('SHIFT SOON', x + 10 * U, top + face * 0.54);
    return;
  }
  g.font = `800 ${15 * U}px ${F_BODY}`;
  g.fillText('SHIFT', x + 10 * U, top + face * 0.3);
  g.fillStyle = now ? PAL.onGel : PAL.dim;
  g.font = `600 ${12.5 * U}px ${F_BODY}`;
  g.fillText('+1 semitone', x + 10 * U, top + face * 0.72);
}
