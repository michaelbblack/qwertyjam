// The band you rehearse with: guitar, drums, bass and keys against the back wall, under one swinging work lamp.
import { F_STENCIL, PAL } from '../../theme/tokens';
import { context2d, drawBeam, makeCanvas, polygon, SPR, strokeLine, type Point } from '../../parts/sprites';
import { floorY, type Scene } from './venues';

type Context = CanvasRenderingContext2D;

const TONE = '#150e0b';
const RIM = '#e79a52';
const BLACK = '#17110d';
const STAND = '#6b5d4c';
const SHELL_RED = '#6b2a1a';
const WOOD = '#e8c790';

const WIDTH = 150;
const HEIGHT = 140;
const SIZE = 0.92;
const STANDS_AT = [-268, -168, 176, 282]; // from the centre, in units

function limb(g: Context, width: number, points: readonly Point[], color = TONE): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

function oval(g: Context, x: number, y: number, rx: number, ry: number, color: string, turn = 0): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, 7);
  g.fill();
}

function rimLight(g: Context, points: readonly Point[]): void {
  g.globalAlpha = 0.9;
  limb(g, 1.8, points, RIM);
  g.globalAlpha = 1;
}

function paintDrummer(g: Context): void {
  oval(g, 0, -74, 8, 10, TONE);
  limb(g, 24, [[0, -56], [0, -34]]);
  limb(g, 6, [[-10, -60], [-26, -50], [-20, -66]]);
  limb(g, 6, [[10, -60], [28, -52], [24, -72]]);
  limb(g, 2, [[-20, -66], [-36, -60]], WOOD);
  limb(g, 2, [[24, -72], [42, -64]], WOOD);
  rimLight(g, [[6, -80], [8, -72], [5, -66]]);
  rimLight(g, [[11, -62], [13, -50]]);
  // kick drum with the band's initials, then the toms and cymbals
  oval(g, 0, -20, 21, 21, SHELL_RED);
  oval(g, 0, -20, 17, 17, '#d8b476');
  g.fillStyle = BLACK;
  g.font = `900 13px ${F_STENCIL}`;
  g.textAlign = 'center';
  g.fillText('KT', 0, -15);
  for (const [x, y, w, h] of [[-33, -36, 22, 12], [33, -34, 24, 15], [-14, -47, 18, 9], [15, -47, 18, 9]]) {
    g.fillStyle = SHELL_RED;
    g.fillRect(x - w / 2, y, w, h);
    oval(g, x, y, w / 2, 3, '#d9c39c');
  }
  for (const [x, y] of [[-46, -62], [47, -66]]) {
    limb(g, 1.6, [[x, y], [x, 0]], STAND);
    oval(g, x, y, 17, 2.6, '#e0a24a', x < 0 ? 0.12 : -0.14);
  }
  limb(g, 1.6, [[-33, -24], [-40, 0]], STAND);
  limb(g, 1.6, [[33, -20], [40, 0]], STAND);
}

function paintKeyboardist(g: Context): void {
  oval(g, 0, -92, 8.5, 10, TONE);
  oval(g, 0, -88, 10.5, 11, TONE);
  limb(g, 22, [[0, -72], [0, -46]]);
  limb(g, 9, [[-5, -40], [-7, -2]]);
  limb(g, 9, [[5, -40], [8, -2]]);
  limb(g, 6, [[-10, -74], [-20, -58], [-14, -50]]);
  limb(g, 6, [[10, -74], [20, -60], [12, -50]]);
  rimLight(g, [[-8, -98], [-10, -88], [-8, -80]]);
  rimLight(g, [[-11, -76], [-12, -52]]);
  g.fillStyle = '#8a2f1a';
  g.fillRect(-40, -50, 80, 9);
  g.fillStyle = PAL.paper;
  g.fillRect(-37, -52, 74, 4);
  g.fillStyle = BLACK;
  for (let i = 0; i < 14; i++) if (i % 7 !== 2 && i % 7 !== 6) g.fillRect(-33 + i * 5.2, -52, 2, 2.4);
  limb(g, 2.4, [[-28, -41], [26, 0]], STAND);
  limb(g, 2.4, [[28, -41], [-26, 0]], STAND);
}

// Guitarist, or bassist with a longer neck held the other way
function paintGuitarist(g: Context, bass: boolean): void {
  const lit = bass ? -1 : 1; // the side the lamp is on
  const m = bass ? -1 : 1;
  const neck = bass ? 52 : 44;
  const body = bass ? '#2a8f84' : '#c8452c';
  oval(g, 0, -100, 8.5, 10, TONE);
  if (bass) oval(g, 1, -96, 11, 14, TONE);
  else {
    oval(g, 0, -108, 13, 3.5, TONE);
    oval(g, 0, -109, 8, 6, TONE);
  }
  limb(g, 22, [[0, -80], [1, -54]]);
  limb(g, 9, [[-4, -50], [-13, -26], [-14, -2]]);
  limb(g, 9, [[6, -50], [12, -26], [15, -2]]);
  limb(g, bass ? 4 : 3.4, [[m * 4, -58], [m * neck, -80]], '#a5713c');
  limb(g, 5, [[m * neck, -80], [m * (neck + 6), -83]], BLACK);
  oval(g, -m * 4, -54, 16, 11.5, body, -0.35 * m);
  oval(g, -m * 12, -49, 11, 10, body);
  oval(g, -m * 4, -54, 4, 4, BLACK);
  limb(g, 6, [[-m * 11, -80], [-m * 22, -62], [-m * 5, -55]]);
  limb(g, 6, [[m * 11, -80], [m * 24, -64], [m * 28, -71]]);
  rimLight(g, [[lit * 8, -106], [lit * 9, -98], [lit * 7, -91]]);
  rimLight(g, [[lit * 11, -84], [lit * 12.5, -66]]);
}

const PLAYERS: ReadonlyArray<(g: Context) => void> = [
  (g) => paintGuitarist(g, false),
  paintDrummer,
  (g) => paintGuitarist(g, true),
  paintKeyboardist,
];

// scale is pixels per unit
export function paintBand(scale: number): HTMLCanvasElement[] {
  return PLAYERS.map((paint) => {
    const canvas = makeCanvas(WIDTH * scale, HEIGHT * scale);
    const g = context2d(canvas);
    g.scale(scale, scale);
    g.translate(WIDTH / 2, HEIGHT - 4);
    g.lineCap = g.lineJoin = 'round';
    paint(g);
    return canvas;
  });
}

// They lean in on the beat and stop when you do
function drawPlayers(g: Context, s: Scene, band: readonly HTMLCanvasElement[], alpha: number): void {
  const { U, cx } = s.G;
  const y = floorY(s.G, 1 / 2.66) + 6 * U;
  const drive = 0.35 + 0.65 * Math.min(1, s.energy * 2);
  for (let k = 0; k < band.length; k++) {
    const nod = k % 2 ? s.bump * 2.6 : -Math.abs(Math.sin((s.beat + k * 0.2) * Math.PI)) * 3.4;
    g.save();
    g.translate(cx + STANDS_AT[k] * U, y);
    if (!s.still) g.rotate(Math.sin(s.now * 1.7 + k * 2) * 0.012);
    g.globalAlpha = alpha;
    g.drawImage(
      band[k],
      (-WIDTH / 2) * U * SIZE,
      -(HEIGHT - 4) * U * SIZE + (s.still ? 0 : nod * U * drive),
      WIDTH * U * SIZE,
      HEIGHT * U * SIZE,
    );
    g.restore();
  }
}

function drawWorkLamp(g: Context, s: Scene, alpha: number): void {
  const { U, cx } = s.G;
  const swing = s.still ? 0 : Math.sin(s.now * 1.1) * 0.05 + s.bump * 0.01;
  const x = cx + Math.sin(swing) * 110 * U;
  const y = 58 * U;
  g.globalAlpha = alpha;
  strokeLine(g, [cx, 0], [x, y], '#0b0706', 3 * U);
  polygon(g, [[x - 20 * U, y + 8 * U], [x + 20 * U, y + 8 * U], [x + 7 * U, y - 7 * U], [x - 7 * U, y - 7 * U]], '#17100c');
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = alpha * (0.75 + 0.25 * s.energy);
  g.drawImage(SPR.bulb, x - 80 * U, y - 68 * U, 160 * U, 160 * U);
  drawBeam(g, x, y, 0, 560 * U, 400 * U, PAL.tung, alpha * 0.42);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}

// Only the rehearsal room has them, so they come and go with it
export function drawBand(g: Context, s: Scene, band: readonly HTMLCanvasElement[]): void {
  const changing = s.change > 0;
  if (s.tier !== 0 && !(changing && s.previous === 0)) return;
  const alpha = s.tier !== 0 ? 1 - s.arrived : changing ? s.arrived : 1;
  drawPlayers(g, s, band, alpha);
  drawWorkLamp(g, s, alpha);
}
