// The floor: catwalk, stage lip and the lacquered body of your instrument are baked once per size.
// Footlights, bar lines, lane glow, the count and the strike line are drawn on top of it every frame, under the notes.
import { F_BODY, F_NUM, GEL, PAL } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { context2d, makeCanvas, polygon, strokeLine, type Point } from '../parts/sprites';
import { GOOD_SEC, laneOfKey, SHIFT_CAP_WIDTH, type Geometry } from './geometry';
import { ENCORE_COMBO, SOLD_OUT_COMBO, type StageState } from './stageState';

type G2D = CanvasRenderingContext2D;

export const PANEL = { x: 22, y: 26, w: 252, h: 128 }; // HUD panels, in U

const fades = new Map<string, HTMLCanvasElement>();

// A thin vertical fade of one colour, baked on first use so frames never build a gradient.
// 'up' is solid at the bottom, 'down' is solid at the top.
export function fadeStrip(color: string, direction: 'up' | 'down'): HTMLCanvasElement {
  const id = color + direction;
  let strip = fades.get(id);
  if (!strip) {
    strip = makeCanvas(4, 128);
    const g = context2d(strip);
    const gradient = g.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, direction === 'up' ? `${color}00` : color);
    gradient.addColorStop(1, direction === 'up' ? color : `${color}22`);
    g.fillStyle = gradient;
    g.fillRect(0, 0, 4, 128);
    fades.set(id, strip);
  }
  return strip;
}

/* Baked */

// windowSec only places the dashes that mark the end of the hit window
export function paintFloor(G: Geometry, dpr: number, windowSec: number): HTMLCanvasElement {
  const canvas = makeCanvas(G.W * dpr, G.H * dpr);
  const g = context2d(canvas);
  g.scale(dpr, dpr);
  paintRamp(g, G, windowSec);
  paintStage(g, G);
  paintInstrument(g, G);
  paintHousings(g, G);
  paintLegends(g, G);
  return canvas;
}

function paintRamp(g: G2D, G: Geometry, windowSec: number): void {
  const { U, u, cx, half } = G;
  const at = (lane: number, q: number): Point => [G.x(lane, q), G.y(q)];
  const strip = (a: number, b: number, q0: number, q1: number, fill: string | CanvasGradient) =>
    polygon(g, [at(a, q1), at(b, q1), at(b, q0), at(a, q0)], fill);

  strip(-half - 0.28, half + 0.28, G.lip, 1, '#7d6d58');
  strip(-half - 0.2, half + 0.2, G.lip, 1, '#241d18');

  // The far end is rounded
  const far = G.y(1) + 1;
  const reach = u * G.scale(1);
  for (const [extra, height, color] of [[0.28, 18, '#7d6d58'], [0.1, 15, '#1a1613']] as const) {
    g.beginPath();
    g.ellipse(cx, far, (half + extra) * reach, height * U, 0, Math.PI, 0);
    g.fillStyle = color;
    g.fill();
  }

  const surface = g.createLinearGradient(0, G.y(1), 0, G.line);
  surface.addColorStop(0, '#1b1714');
  surface.addColorStop(1, '#0e0b0a');
  strip(-half, half, G.lip, 1, surface);
  for (let c = 0; c < 11; c += 2) {
    const a = Math.max(-half, c - 5.125);
    strip(a, Math.min(half, a + 1), G.lip, 1, '#ffe9c208');
  }

  // The F and J lanes are inlaid, the way the bumps are on the keys: two fixed marks to judge sideways jumps from
  for (const key of ['f', 'j']) {
    const lane = laneOfKey(key);
    strip(lane - 0.45, lane + 0.45, G.lip, 1, '#ffe9c20d');
    for (const d of [-0.45, 0.45]) strokeLine(g, at(lane + d, 1), at(lane + d, G.lip), '#ffe9c226', 1.2 * U);
  }

  // The late zone: a note that has crossed the line is still whole, still lettered and still yours down to the dashes
  strip(-half, half, G.lip, 0, '#ffe9c20b');
  const last = Math.min(G.y(G.q(-GOOD_SEC / windowSec)) + 20 * U, G.edge - 6 * U);
  g.setLineDash([10 * U, 8 * U]);
  strokeLine(g, [G.x(-half, -0.1), last], [G.x(half, -0.1), last], '#ffe9c233', 1.6 * U);
  g.setLineDash([]);
}

function paintStage(g: G2D, G: Geometry): void {
  const { U, u, W, H, cx, edge } = G;
  const deck = g.createLinearGradient(0, edge, 0, H);
  deck.addColorStop(0, '#2a211b');
  deck.addColorStop(0.2, '#171210');
  deck.addColorStop(1, '#0a0807');
  g.fillStyle = deck;
  g.fillRect(0, edge, W, H - edge);
  g.globalAlpha = 0.35;
  for (let i = -9; i < 10; i++) {
    strokeLine(g, [cx + i * 1.6 * u, edge], [cx + i * 1.6 * u * 1.25, H], '#060504', 1.5 * U);
  }
  g.globalAlpha = 1;
  g.fillStyle = PAL.aluLo;
  g.fillRect(0, edge - 2 * U, W, 3 * U);
  g.fillStyle = '#0f0c0a'; // the judgement rail
  g.fillRect(0, edge + 1 * U, W, 30 * U);
}

// Your instrument: a lacquered body with a neck, lying on the lip of the stage. The keys are cut into it.
function paintInstrument(g: G2D, G: Geometry): void {
  const { U, H, edge } = G;
  const top = edge + 31 * U;
  const left = G.keyX(laneOfKey('z') - 0.5 - SHIFT_CAP_WIDTH) - 14 * U;
  const right = G.keyX(Math.max(laneOfKey('/'), 4.875) + 0.5) + 10 * U;
  const neckY = top + 34 * U;
  const neckH = 58 * U;
  const body = (grow: number, drop = 0) => {
    const points: Point[] = [
      [-9, neckY - grow],
      [left - 34 * U, neckY - grow],
      [left + 4 * U, top - grow],
      [right - 10 * U, top - grow],
      [right + grow, top + 22 * U],
      [right + 20 * U + grow, H + 9],
      [left - 12 * U - grow, H + 9],
      [left - 40 * U, neckY + neckH + grow],
      [-9, neckY + neckH + grow],
    ];
    return points.map(([x, y]): Point => [x, y + drop]);
  };
  const lacquer = g.createLinearGradient(0, top, 0, H);
  lacquer.addColorStop(0, PAL.lacquer);
  lacquer.addColorStop(0.12, PAL.lacquer2);
  lacquer.addColorStop(1, PAL.lacquer3);
  polygon(g, body(0, 5 * U), '#050303');
  polygon(g, body(0), PAL.dim);
  polygon(g, body(-3 * U), lacquer);

  // Fretboard
  const frets = (left - 62 * U) / 6;
  g.fillStyle = '#1d1511';
  g.fillRect(0, neckY + 7 * U, left - 52 * U, neckH - 14 * U);
  for (let i = 0; i < 6; i++) {
    const x = frets * (i + 0.6);
    g.fillStyle = PAL.aluLo;
    g.fillRect(x, neckY + 7 * U, 2 * U, neckH - 14 * U);
    if (i % 2 === 0) continue;
    g.fillStyle = '#d9c9a8';
    g.beginPath();
    g.arc(x - frets / 2, neckY + neckH / 2, 3.4 * U, 0, 7);
    g.fill();
  }
}

// The HUD panels hang from the truss. Their frames never change, so they live in the floor.
function paintHousings(g: G2D, G: Geometry): void {
  const { U, W } = G;
  const w = PANEL.w * U;
  const y = PANEL.y * U;
  for (const x of [PANEL.x * U, W - w - PANEL.x * U]) {
    for (const d of [24 * U, w - 24 * U]) strokeLine(g, [x + d, 0], [x + d, y], '#0a0807', 3 * U);
    g.fillStyle = PAL.aluLo;
    g.fillRect(x - 3 * U, y - 3 * U, w + 6 * U, PANEL.h * U + 6 * U);
  }
}

// Pitch arrows inlaid in the body beside P: up a row and to the right are both higher
function paintLegends(g: G2D, G: Geometry): void {
  const { U, u } = G;
  const x = G.keyX(laneOfKey('p')) + 0.58 * u;
  const y = G.keyY(0) - 3 * U;
  g.strokeStyle = g.fillStyle = '#e3cfa8';
  g.lineWidth = 2 * U;
  g.beginPath();
  for (const [x0, y0, x1, y1] of [
    [8, 34, 8, 8], [3, 14, 8, 7], [8, 7, 13, 14],
    [8, 34, 36, 34], [30, 29, 37, 34], [37, 34, 30, 39],
  ]) {
    g.moveTo(x + x0 * U, y + y0 * U);
    g.lineTo(x + x1 * U, y + y1 * U);
  }
  g.stroke();
  g.textBaseline = 'middle';
  g.font = `600 ${12.5 * U}px ${F_BODY}`;
  g.fillText('higher', x + 16 * U, y + 18 * U);
  if (G.rows === 4) g.fillText('sharps', G.keyX(laneOfKey('0')) + 0.6 * u, G.keyY(3) + G.capHeight / 2);
}

/* Every frame */

export function drawCatwalk(g: G2D, s: StageState): void {
  drawFootlights(g, s);
  drawFeverEdge(g, s);
  drawBarLines(g, s);
  drawLaneGlow(g, s);
  drawCount(g, s);
  drawStrikeLine(g, s);
}

// They run toward you at note speed, and double up once the arena is sold out
function drawFootlights(g: G2D, s: StageState): void {
  const G = s.geo;
  const { U } = G;
  const count = s.combo >= SOLD_OUT_COMBO ? 22 : 12;
  const run = motionFlag.reduced ? 0 : s.t / s.windowSec;
  g.globalAlpha = 0.35 + 0.65 * Math.max(s.fever, s.energy * 0.8);
  for (let i = 0; i < count; i++) {
    const q = G.q((((i / count - run) % 1) + 1) % 1);
    const z = G.scale(q);
    const y = G.y(q) - 8 * U * z;
    g.fillStyle = s.fever > 0.5 ? (s.combo >= ENCORE_COMBO && i % 2 ? PAL.cream : PAL.amber) : PAL.tung;
    for (let d = -1; d < 2; d += 2) g.fillRect(G.x(d * (G.half + 0.14), q) - 3.2 * U * z, y, 6.4 * U * z, 13 * U * z);
  }
  g.globalAlpha = 1;
}

function drawFeverEdge(g: G2D, s: StageState): void {
  if (s.fever <= 0.02) return;
  const G = s.geo;
  g.globalAlpha = s.fever * (0.16 + 0.14 * s.bump);
  g.fillStyle = s.combo >= ENCORE_COMBO ? PAL.cream : PAL.amber;
  for (let d = -1; d < 2; d += 2) {
    g.beginPath();
    g.moveTo(G.x(d * G.half, 1), G.top);
    g.lineTo(G.x(d * (G.half - 0.34), 1), G.top);
    g.lineTo(G.x(d * (G.half - 0.34), 0), G.line);
    g.lineTo(G.x(d * G.half, 0), G.line);
    g.fill();
  }
  g.globalAlpha = 1;
}

function drawBarLines(g: G2D, s: StageState): void {
  const G = s.geo;
  for (let i = Math.max(0, s.gridIndex - 1); i < s.grid.length; i++) {
    const { time, bar } = s.grid[i];
    const d = time - s.t;
    if (d < 0) continue;
    if (d > s.windowSec) break;
    const q = G.q(d / s.windowSec);
    const x = G.x(-G.half, q);
    g.fillStyle = bar ? '#ffe9c24a' : '#ffe9c21a';
    g.fillRect(x, G.y(q), 2 * (G.cx - x), (bar ? 2.2 : 1.2) * G.U);
  }
}

// Low, on the floor, under everything you read
function drawLaneGlow(g: G2D, s: StageState): void {
  const G = s.geo;
  const reach = 0.34;
  const y = G.y(reach);
  for (const k of s.activeKeys) {
    if (k.hit <= 0.05) continue;
    const a = G.x(k.lane - 0.46, G.lip);
    const b = G.x(k.lane - 0.46, reach);
    const c = G.x(k.lane + 0.46, G.lip);
    const d = G.x(k.lane + 0.46, reach);
    const left = Math.min(a, b);
    g.save();
    g.globalAlpha = k.hit * 0.28;
    g.beginPath();
    g.moveTo(a, G.edge);
    g.lineTo(c, G.edge);
    g.lineTo(d, y);
    g.lineTo(b, y);
    g.clip();
    g.drawImage(fadeStrip(k.bad ? '#8a5a4a' : GEL[k.row], 'up'), left, y, Math.max(c, d) - left, G.edge - y);
    g.restore();
  }
}

function drawBig(g: G2D, G: Geometry, n: number, size: number, q: number, alpha: number, caption?: string): void {
  const { U } = G;
  g.save();
  g.translate(G.cx, G.y(q));
  g.scale(1.25, 0.8); // lying on the floor
  g.font = `900 ${size * U}px ${F_NUM}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.globalAlpha = alpha;
  g.fillStyle = PAL.amber;
  g.fillText(String(n), 0, 0);
  if (caption) {
    g.globalAlpha = 0.8;
    g.font = `600 ${20 * U}px ${F_BODY}`;
    g.fillText(caption, 0, size * 0.56 * U);
  }
  g.restore();
}

// The 3-2-1, the count back in after a hold, or how long a rest still is
function drawCount(g: G2D, s: StageState): void {
  const G = s.geo;
  if (s.digit > 0) {
    drawBig(g, G, s.digit, 230, 0.45, 0.24 + 0.4 * s.countPulse);
    return;
  }
  if (s.resumeAt !== null) {
    if (s.runUpBeat > 0) drawBig(g, G, s.runUpBeat, 210, 0.45, 0.26 + 0.4 * s.countPulse); // the plate under the truss says why
    return;
  }
  const due = s.notes[s.next];
  if (!due || s.over || due.time - s.t <= 1.2) return;
  const before = s.notes[s.next - 1];
  if (before && due.time - before.time <= 2.6) return;
  const beats = (due.time - s.t) / s.secPerBeat;
  const n = Math.ceil(beats);
  drawBig(g, G, n, 190, 0.5, 0.3 + 0.3 * (1 - (n - beats)), before ? 'beats of rest' : 'beats until you come in');
}

// The strike line and its brackets lie on the floor, under the notes, so nothing ever cuts a letter
function drawStrikeLine(g: G2D, s: StageState): void {
  const G = s.geo;
  const { U, u, line } = G;
  g.globalAlpha = 1;
  g.fillStyle = PAL.text;
  g.fillRect(G.x(-G.half - 0.2, 0), line - 1.5 * U, (G.half + 0.2) * 2 * u, 3 * U);
  const lead = s.notes[s.lead];
  if (!lead || s.over) return;
  const k = Math.max(0, 1 - Math.max(0, lead.time - s.t) / 0.9);
  const x = G.x(lead.key.lane, 0);
  const w = 0.5 * u + (1 - k) * 0.35 * u;
  g.globalAlpha = 0.25 + 0.75 * k;
  g.strokeStyle = '#fff';
  g.lineWidth = 4 * U;
  for (let e = -1; e < 2; e += 2) {
    g.beginPath();
    g.moveTo(x + e * (w - 9 * U), line - 27 * U);
    g.lineTo(x + e * w, line - 27 * U);
    g.lineTo(x + e * w, line + 27 * U);
    g.lineTo(x + e * (w - 9 * U), line + 27 * U);
    g.stroke();
  }
  g.globalAlpha = 1;
}
