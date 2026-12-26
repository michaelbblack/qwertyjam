// The audience: eight painted strips of people, reused at every depth, and the phones they hold up in fever.
import { context2d, makeCanvas, seededRandom, SPR } from '../../parts/sprites';
import { drawSpill } from './beams';
import { floorY, ROOMS, type Scene } from './venues';

export const STRIP_WIDTH = 1700; // units
export const STRIP_HEIGHT = 230;
export const STRIP_COUNT = 8;
const PEOPLE = 42;

// Body and rim light. Pairs step from dark (near) to hazy (far). The light comes from the stage, so it faces you.
const TONES = [
  ['#0b0807', '#c67a3c'],
  ['#0f0a08', '#d98a48'],
  ['#1a110d', '#c47842'],
  ['#1c1310', '#a9603a'],
  ['#2c1e17', '#c08450'],
  ['#2e211b', '#b5714a'],
  ['#423026', '#c99a68'],
  ['#453329', '#c08a5c'],
] as const;

type Context = CanvasRenderingContext2D;

interface Person {
  x: number;
  y: number; // centre of the head
  r: number;
  shoulder: number;
  tone: string;
  rim: string;
}

function paintArm(g: Context, p: Person, side: number, handX: number, handY: number, open: boolean): void {
  const { x, y, tone, rim } = p;
  const arm = (color: string, width: number, alpha: number) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(x + side * 19, y + 34);
    g.quadraticCurveTo(x + side * 30, y + 12, x + handX, handY);
    g.stroke();
  };
  arm(rim, 13, 0.55);
  arm(tone, 11, 1);
  if (open) {
    g.lineWidth = 3;
    for (let finger = -2; finger < 3; finger++) {
      g.beginPath();
      g.moveTo(x + handX, handY);
      g.lineTo(x + handX + finger * 4, handY - 11 + Math.abs(finger) * 2);
      g.stroke();
    }
  }
  g.fillStyle = tone;
  g.beginPath();
  g.arc(x + handX, handY, 6.8, 0, 7);
  g.fill();
}

// Both hands up, one hand up, a phone, or nothing.
// The random numbers are named in the order they are drawn: the pictures depend on it.
function paintGesture(g: Context, p: Person, mood: number, random: () => number): void {
  if (mood > 0.86) {
    const leftX = -25 - random() * 6;
    paintArm(g, p, -1, leftX, 26 + random() * 12, true);
    const rightX = 25 + random() * 6;
    paintArm(g, p, 1, rightX, 24 + random() * 14, true);
  } else if (mood > 0.66) {
    const side = random() > 0.5 ? 1 : -1;
    const reach = (random() > 0.5 ? 1 : -1) * (16 + random() * 10);
    const handY = 24 + random() * 14;
    paintArm(g, p, side, reach, handY, random() > 0.5);
  } else if (mood > 0.6) {
    g.fillStyle = '#d9e8df';
    g.fillRect(p.x + 10, 34, 11, 17);
    paintArm(g, p, 1, 15, 50, false);
  }
}

function paintBody(g: Context, p: Person, hair: number): void {
  const { x, y, r, shoulder, tone } = p;
  g.fillStyle = tone;
  g.beginPath();
  g.moveTo(x - shoulder, STRIP_HEIGHT);
  g.lineTo(x - shoulder, y + 38);
  g.quadraticCurveTo(x - shoulder + 2, y + 22, x - 6, y + 17);
  g.lineTo(x + 6, y + 17);
  g.quadraticCurveTo(x + shoulder - 2, y + 22, x + shoulder, y + 38);
  g.lineTo(x + shoulder, STRIP_HEIGHT);
  g.fill();
  g.beginPath();
  g.ellipse(x, y, r * 0.92, r * 1.12, 0, 0, 7);
  g.fill();
  if (hair > 0.62) {
    g.beginPath();
    g.ellipse(x, y + 4, r * 1.2, r * 1.45, 0, 0, 7);
    g.fill();
  } else if (hair < 0.14) {
    // a cap
    g.beginPath();
    g.ellipse(x, y - 7, r * 1.5, 3.4, 0, 0, 7);
    g.arc(x, y - 8, r * 0.85, Math.PI, 0);
    g.fill();
  }
}

function paintRim(g: Context, p: Person, side: number): void {
  const { x, y, r, shoulder } = p;
  g.strokeStyle = p.rim;
  g.lineWidth = 2.1;
  g.globalAlpha = 0.9;
  g.beginPath();
  g.ellipse(x, y, r * 0.92, r * 1.12, 0, side > 0 ? -1.5 : -3, side > 0 ? -0.1 : -1.6);
  g.stroke();
  g.globalAlpha = 0.45;
  g.beginPath();
  g.moveTo(x + side * 8, y + 19);
  g.quadraticCurveTo(x + side * (shoulder - 2), y + 22, x + side * (shoulder - 1), y + 48);
  g.stroke();
  g.globalAlpha = 1;
}

// scale is pixels per unit
export function paintCrowdStrip(row: number, scale: number): HTMLCanvasElement {
  const canvas = makeCanvas(STRIP_WIDTH * scale, STRIP_HEIGHT * scale);
  const g = context2d(canvas);
  g.scale(scale, scale);
  g.lineCap = g.lineJoin = 'round';
  const random = seededRandom(9 + row * 97);
  const [tone, rim] = TONES[row];
  for (let i = 0; i < PEOPLE; i++) {
    const x = i * 41 + random() * 18 - 9;
    const y = 68 + random() * 22;
    const r = 12.5 + random() * 3;
    const mood = random();
    const shoulder = 24 + random() * 7;
    const person: Person = { x, y, r, shoulder, tone, rim };
    paintGesture(g, person, mood, random);
    paintBody(g, person, random());
    paintRim(g, person, random() > 0.5 ? 1 : -1);
  }
  return canvas;
}

// Which strip a row uses: the crowd is split in four depths, and neighbours never match
function stripFor(row: number, rows: number): number {
  return Math.min(STRIP_COUNT - 1, Math.floor((row / rows) * 4) * 2 + (row % 2));
}

// Slide each row sideways so people never stand in columns
function rowOffset(row: number): number {
  return ((row * 337) % 200) - 100;
}

// How much of a row is there while the room changes. Going up, the rows fill from the front.
function presence(s: Scene, row: number): number {
  if (s.change <= 0) return 1;
  if (!s.up) return s.arrived;
  if (row < ROOMS[s.previous].crowdRows) return 1;
  return Math.max(0, Math.min(1, s.arrived * 2.4 - row * 0.09));
}

// Repeat a strip across x0 to x1 and nowhere else, so nobody stands on the catwalk
function drawSpan(g: Context, strip: HTMLCanvasElement, x0: number, x1: number, left: number, y: number, w: number, h: number) {
  if (x1 <= x0) return;
  for (let q = -2; q < 3; q++) {
    const l = left + q * w * 0.985;
    const a = Math.max(x0, l);
    const b = Math.min(x1, l + w);
    if (b - a < 1) continue;
    g.drawImage(strip, ((a - l) / w) * strip.width, 0, ((b - a) / w) * strip.width, strip.height, a, y, b - a, h);
  }
}

function drawRow(g: Context, s: Scene, strip: HTMLCanvasElement, row: number): void {
  const { G, tier } = s;
  const { U, lane, cx } = G;
  const z = 0.93 + row * 0.13 + row * row * 0.0045;
  if (z > ROOMS[tier].depth - 0.1) return;
  const alpha = presence(s, row);
  if (alpha <= 0) return;
  const near = 1 / z;
  const size = near * 0.98;
  const w = STRIP_WIDTH * U * size;
  const h = STRIP_HEIGHT * U * size;
  const jump = s.still
    ? 0
    : Math.abs(Math.sin((s.beat + row * 0.09) * Math.PI)) * (5 + 12 * s.energy * (tier / 3) + 9 * s.fever) * U * near;
  const left = cx - w / 2 + rowOffset(row) * U * near;
  const y = floorY(G, near) - 117 * U * size - jump + (1 - alpha) * 40 * U;
  const wall = (ROOMS[tier].halfWidth - (tier === 2 ? 1.6 : 0.2)) * lane * near;
  const catwalk = (G.half - 1.6) * lane * near;
  g.globalAlpha = alpha;
  drawSpan(g, strip, Math.max(0, cx - wall), cx - catwalk, left, y, w, h);
  drawSpan(g, strip, cx + catwalk, Math.min(G.W, cx + wall), left, y, w, h);
  // in the arena the floor carries on past the end of the catwalk
  if (tier === 3 && near < 0.62) g.drawImage(strip, left, y, w, h);
}

// Far rows to near ones. The light spill lands behind the front rows, so the nearest heads stay cut out against it.
export function drawCrowd(g: Context, s: Scene, strips: readonly HTMLCanvasElement[]): void {
  const leaving = s.change > 0 && !s.up ? ROOMS[s.previous].crowdRows : 0;
  const rows = Math.max(ROOMS[s.tier].crowdRows, leaving);
  for (let row = rows - 1; row >= 0; row--) {
    if (row === 2 && s.tier) drawSpill(g, s);
    const strip = strips[stripFor(row, rows)];
    if (strip) drawRow(g, s, strip, row);
  }
  g.globalAlpha = 1;
}

// Fever puts phones in the air, three times as many once the house has sold out
export function drawPhones(g: Context, s: Scene): void {
  if (s.fever <= 0.05) return;
  const { G, now } = s;
  const { U, W, cx, lane } = G;
  const count = s.combo >= 50 ? 150 : 44;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const near = 1 / (1 + ((i * 0.618) % 1) * 1.9);
    const x = cx + (i % 2 ? 1 : -1) * (6.3 + ((i * 0.377) % 1) * 11) * lane * near;
    if (x < 0 || x > W) continue;
    const y = floorY(G, near) - (74 + ((i * 37) % 30)) * U * near;
    const r = 9 * U * near + 2;
    const sway = s.still ? 0 : Math.sin(now * 1.3 + i * 0.1) * 7 * U * near;
    g.globalAlpha = s.fever * (0.55 + 0.45 * Math.sin((s.still ? 0 : now * 1.6) + i));
    g.drawImage(SPR.dot, x - r + sway, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
