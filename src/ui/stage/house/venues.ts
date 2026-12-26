// The four rooms, painted once per size and song, and the perspective they share.
// The house is a true perspective: at depth z things are 1/z as big, and z = 1 is the lip of the stage.
// The catwalk is a ramp with its own projection (../geometry.ts). Do not mix them.
import { F_BODY, F_STENCIL, LOOKS, unit } from '../../theme/tokens';
import { context2d, makeCanvas, polygon, seededRandom, strokeLine, type Point } from '../../parts/sprites';

export type Tier = 0 | 1 | 2 | 3; // rehearsal room, club, hall, arena

export interface Room {
  halfWidth: number; // from the centre to a side wall, in lanes
  depth: number; // z of the back wall
  crowdRows: number;
  beams: number;
}

export const ROOMS: readonly Room[] = [
  { halfWidth: 8.2, depth: 2.75, crowdRows: 0, beams: 0 },
  { halfWidth: 10.5, depth: 3.1, crowdRows: 7, beams: 4 },
  { halfWidth: 15, depth: 3.7, crowdRows: 11, beams: 7 },
  { halfWidth: 40, depth: 4.4, crowdRows: 15, beams: 12 },
];

export interface HouseGeometry {
  W: number;
  H: number;
  U: number; // 1px at 1280x720
  lane: number; // width of one lane at the lip
  edge: number; // y of the stage lip
  horizon: number;
  cx: number;
  half: number; // half the catwalk's width, in lanes
}

export function houseGeometry(W: number, H: number, rows: 3 | 4): HouseGeometry {
  const U = unit(W, H);
  return {
    W,
    H,
    U,
    lane: 84 * U,
    edge: H - (rows === 4 ? 200 : 184) * U,
    horizon: -100 * U - (H / U - 720) * U * 0.18,
    cx: W / 2,
    half: rows === 4 ? 6.1 : 5.6,
  };
}

// y of the floor where things are s times as big as at the lip
export function floorY(G: HouseGeometry, s: number): number {
  return G.horizon + (G.edge - G.horizon) * s;
}

// Everything the layers need to draw one frame. House owns one and refills it, so a frame allocates nothing.
export interface Scene {
  G: HouseGeometry;
  look: readonly string[]; // the song's gels: main, second, accent, wall tint
  tier: Tier;
  previous: Tier;
  up: boolean;
  change: number; // 1 when the room starts to change, 0 when it has
  arrived: number; // the same, eased, from 0 to 1
  still: boolean; // reduced motion
  low: boolean; // frames are slipping: leave out the extras
  now: number; // seconds
  beat: number;
  bump: number;
  energy: number;
  fever: number;
  combo: number;
  dip: number;
  row: number;
}

type Context = CanvasRenderingContext2D;

// ── painting ──

interface Painter {
  g: Context;
  G: HouseGeometry;
  at: (x: number, z: number, h?: number) => Point; // lanes from the centre, depth, height above the floor
  random: () => number;
  X: number; // the side walls
  Z: number; // the back wall
}

const NEAR = 0.62; // depth where the floor and walls leave the picture
const SIDES = [-1, 1] as const;
const MORTAR = '#0b0705';
const IRON = '#0a0807';

const SHELL = [
  { light: '#4a3a2b', dark: '#241a13', back: '#5b4634', floorFar: '#4a3d30', floorNear: '#1d1712' },
  { light: '#3a1714', dark: '#170a09', back: '#2c1110', floorFar: '#241110', floorNear: '#0d0706' },
  { light: '#4b1f17', dark: '#1c0c0a', back: '#5a2a1c', floorFar: '#38190f', floorNear: '#120807' },
] as const;

function verticalGradient(g: Context, top: string, bottom: string, y0: number, y1: number): CanvasGradient {
  const gradient = g.createLinearGradient(0, y0, 0, y1);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  return gradient;
}

function disc(g: Context, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

function glow(g: Context, x: number, y: number, r: number, color: string): void {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = gradient;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalCompositeOperation = 'source-over';
}

// Floor, back wall and side walls of the three indoor rooms
function paintShell({ g, G, at, X, Z }: Painter, tier: 0 | 1 | 2): void {
  const { W, H } = G;
  const shell = SHELL[tier];
  const backY = at(0, Z)[1];
  g.fillStyle = shell.dark;
  g.fillRect(0, 0, W, H);
  polygon(
    g,
    [at(-X, Z), at(X, Z), at(X, NEAR), at(-X, NEAR)],
    verticalGradient(g, shell.floorFar, shell.floorNear, backY, H),
  );
  polygon(g, [at(-X, Z), at(X, Z), at(X, Z, 12), at(-X, Z, 12)], verticalGradient(g, shell.dark, shell.back, 0, backY));
  for (const d of SIDES) {
    const wall = g.createLinearGradient(at(d * X, Z)[0], 0, at(d * X, 0.9)[0], 0);
    wall.addColorStop(0, shell.light);
    wall.addColorStop(1, shell.dark);
    polygon(g, [at(d * X, Z), at(d * X, NEAR), at(d * X, NEAR, 20), at(d * X, Z, 20)], wall);
  }
}

function paintBricks({ g, at, X, Z }: Painter, alpha: number): void {
  const course = 0.42;
  g.globalAlpha = alpha;
  for (const d of SIDES)
    for (let h = 0, k = 0; h < 14; h += course, k++) {
      strokeLine(g, at(d * X, Z, h), at(d * X, NEAR, h), MORTAR);
      for (let z = NEAR + (k % 2) * 0.09; z < Z; z += 0.18)
        strokeLine(g, at(d * X, z, h), at(d * X, z, h + course), MORTAR);
    }
  for (let h = 0, k = 0; h < 12; h += course, k++) {
    strokeLine(g, at(-X, Z, h), at(X, Z, h), MORTAR);
    for (let x = -X + (k % 2) * 0.6; x < X; x += 1.2) strokeLine(g, at(x, Z, h), at(x, Z, h + course), MORTAR);
  }
  g.globalAlpha = 1;
}

interface Face {
  bottomLeft: Point;
  topLeft: Point;
  topRight: Point;
  width: number;
  height: number;
}

// A box standing on the floor. Returns its front face.
function paintBox(
  { g, at }: Painter,
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  front: string,
  side: string,
  top: string,
): Face {
  const l = x - width / 2;
  const r = x + width / 2;
  const seen = x < 0 ? r : l; // the side that faces the middle of the stage
  const bottomLeft = at(l, z);
  const bottomRight = at(r, z);
  const topLeft = at(l, z, height);
  const topRight = at(r, z, height);
  polygon(g, [at(seen, z), at(seen, z, height), at(seen, z + depth, height), at(seen, z + depth)], side);
  polygon(g, [topLeft, topRight, at(r, z + depth, height), at(l, z + depth, height)], top);
  polygon(g, [bottomLeft, bottomRight, topRight, topLeft], front);
  return {
    bottomLeft,
    topLeft,
    topRight,
    width: bottomRight[0] - bottomLeft[0],
    height: bottomLeft[1] - topLeft[1],
  };
}

function paintAmp(p: Painter, x: number, z: number, size: number): void {
  const { g } = p;
  const face = paintBox(p, x, z, 1.5 * size, 1.5 * size, 0.12, '#1a1512', '#0e0b0a', '#3a2e24');
  const { width: w, height: h } = face;
  const [left, top] = face.topLeft;
  const right = face.topRight[0];
  g.fillStyle = '#2b231d';
  g.fillRect(left + w * 0.08, top + h * 0.3, w * 0.84, h * 0.62);
  for (let i = 0; i < 6; i++) {
    const y = top + h * (0.36 + i * 0.1);
    strokeLine(g, [left + w * 0.08, y], [right - w * 0.08, y], '#0c0908', g.lineWidth);
  }
  for (let i = 0; i < 5; i++) disc(g, left + w * (0.25 + i * 0.12), top + h * 0.16, Math.max(1, w * 0.025), '#d9b27a');
  disc(g, right - w * 0.12, top + h * 0.16, w * 0.035, '#ff5a36');
}

// Painted gig art on the side walls: side, depth, height, width
const WALL_POSTERS = [
  [-1, 1.5, 0.9, 0.3],
  [-1, 1.12, 1.05, 0.19],
  [1, 1.55, 0.8, 0.29],
  [1, 1.12, 1.1, 0.19],
] as const;

// Four people practising: a rug, amps, cables, posters and one work lamp
function paintRehearsalRoom(p: Painter): void {
  const { g, G, at, random, X, Z } = p;
  const { W, H, U } = G;
  polygon(g, [at(-7.4, 2.2), at(7.4, 2.2), at(7.4, 0.9), at(-7.4, 0.9)], '#5c2317');
  polygon(g, [at(-7, 2.12), at(7, 2.12), at(7, 0.94), at(-7, 0.94)], '#7a3320');
  polygon(g, [at(-6.7, 2.05), at(6.7, 2.05), at(6.7, 0.97), at(-6.7, 0.97)], '#4a1c13');
  for (let z = 1; z < 2.05; z += 0.09)
    for (const d of SIDES) {
      const [x, y] = at(d * 6.2, z);
      const s = (1 / z) * G.lane * 0.17;
      polygon(g, [[x - s, y], [x, y - s * 0.6], [x + s, y], [x, y + s * 0.6]], '#c98a4a');
    }

  // the door
  polygon(g, [at(4.2, Z), at(6.4, Z), at(6.4, Z, 4.4), at(4.2, Z, 4.4)], '#2d2119');
  g.strokeStyle = '#8a6a48';
  g.lineWidth = 2 * U;
  g.stroke();
  const [knobX, knobY] = at(4.6, Z, 2);
  g.fillStyle = '#d9b27a';
  g.fillRect(knobX, knobY, 5 * U, 3 * U);

  paintAmp(p, -6.6, 2.5, 1.25);
  paintAmp(p, -4.7, 2.55, 1);
  paintAmp(p, 2.7, 2.6, 1);
  paintAmp(p, 7, 2.1, 1);
  paintAmp(p, -7.25, 1.75, 1);

  WALL_POSTERS.forEach(([d, z, h, w], art) => {
    const corner = (a: number, b: number) => at(d * X, d < 0 ? z + w * a : z + w * (1 - a), h + 2.5 * b);
    const origin = corner(0, 1);
    const right = corner(1, 1);
    const below = corner(0, 0);
    g.save();
    g.transform(
      (right[0] - origin[0]) / 100,
      (right[1] - origin[1]) / 100,
      (below[0] - origin[0]) / 150,
      (below[1] - origin[1]) / 150,
      origin[0],
      origin[1],
    );
    g.fillStyle = '#0007';
    g.fillRect(4, 5, 100, 150);
    paintPoster(g, art);
    g.restore();
  });

  for (let i = 0; i < 9; i++) {
    const x = random() * 14 - 7;
    const z = 1 + random() * 1.2;
    g.strokeStyle = '#0c0806';
    g.lineWidth = (2.4 * U) / z;
    g.beginPath();
    g.moveTo(...at(x, z));
    g.bezierCurveTo(...at(x + random() * 3 - 1, z + 0.2), ...at(x - random() * 3, z + 0.35), ...at(x + 1, z + 0.6));
    g.stroke();
  }

  const lamp = at(-3.2, Z, 5);
  glow(g, lamp[0], Math.max(40 * U, lamp[1]), 520 * U, '#ffb45a88');
  glow(g, W * 0.93, H * 0.35, 420 * U, '#ff9b4555');
}

const BOTTLES = ['#ffb23e', '#2fd3c0', '#ff6a45', '#ffe9c2'];

// A bar at the back, low pipes, an exit sign and red wall lamps
function paintClub(p: Painter): void {
  const { g, G, at, random, X, Z } = p;
  const { U } = G;
  const bar = paintBox(p, 6.6, 2.75, 6.4, 1.5, 0.2, '#2a0f0c', '#160807', '#7a3a22');
  glow(g, bar.bottomLeft[0] + bar.width / 2, bar.topLeft[1] - 20 * U, 190 * U, '#ff8a3d99');
  g.globalAlpha = 0.75;
  for (let i = 0; i < 34; i++) {
    const [x, y] = at(3.8 + random() * 5.6, Z, 2.1 + (i % 2));
    g.fillStyle = BOTTLES[i % 4];
    g.fillRect(x, y - 10 * U, 3.2 * U, 10 * U);
  }
  g.globalAlpha = 1;
  for (const h of [7.2, 8])
    for (const d of SIDES) strokeLine(g, at(d * X, Z, h), at(d * X, NEAR, h), '#0a0504', 9 * U);

  const [exitX, exitY] = at(-7.4, Z, 3);
  g.fillStyle = '#2fd3c0';
  g.fillRect(exitX, exitY - 13 * U, 38 * U, 14 * U);
  g.fillStyle = '#08211e';
  g.font = `800 ${11 * U}px ${F_BODY}`;
  g.textAlign = 'center';
  g.fillText('EXIT', exitX + 19 * U, exitY - 2 * U);
  glow(g, exitX + 19 * U, exitY, 120 * U, '#2fd3c066');

  for (const d of SIDES)
    for (let i = 0; i < 5; i++) {
      const [x, y] = at(d * X, 1.05 + i * 0.36, 3.6);
      glow(g, x, y, (110 * U) / (1 + i * 0.3), '#ff5a3666');
    }
}

const PLASTER = '#7d3a22';
const GILT = '#d99a4e';
const TRIM = '#ffce85';
const SEATED = '#120807';

// Two gilded balconies wrap the hall, full of people
function paintHall({ g, G, at, X, Z }: Painter): void {
  const { U, lane } = G;
  const rail = X - 1.4;
  const back = Z - 0.2;
  const front = (a: (h: number) => Point, b: (h: number) => Point, h: number) =>
    polygon(g, [a(h), b(h), b(h + 1), a(h + 1)], PLASTER);
  for (const h of [2.6, 5.2]) {
    for (const d of SIDES) {
      front((q) => at(d * rail, NEAR, q), (q) => at(d * rail, back, q), h);
      for (let z = NEAR; z < back; z += 0.13) {
        const s = lane / z;
        const [ox, oy] = at(d * rail, z, h + 0.5);
        g.fillStyle = GILT;
        g.beginPath();
        g.ellipse(ox, oy, s * 0.07, s * 0.3, 0, 0, 7);
        g.fill();
        const [hx, hy] = at(d * (X - 1.2), z, h + 1.25);
        g.fillStyle = SEATED;
        g.beginPath();
        g.arc(hx, hy, s * 0.2, 0, 7);
        g.arc(hx + s * 0.1, hy + s * 0.3, s * 0.28, 0, 7);
        g.fill();
      }
      strokeLine(g, at(d * rail, NEAR, h + 1), at(d * rail, back, h + 1), TRIM, 2 * U);
    }
    front((q) => at(-rail, back, q), (q) => at(rail, back, q), h);
    strokeLine(g, at(-rail, back, h + 1), at(rail, back, h + 1), TRIM, 2 * U);
    for (let x = -X + 2; x < rail; x += 0.62) {
      const [hx, hy] = at(x, back, h + 1.2);
      disc(g, hx, hy, (lane / Z) * 0.2, SEATED);
      const [ox, oy] = at(x, back, h + 0.5);
      g.fillStyle = GILT;
      g.fillRect(ox - 2 * U, oy - 6 * U, 4 * U, 12 * U);
    }
  }
  for (const d of SIDES)
    for (let i = 0; i < 4; i++) {
      const [x, y] = at(d * (X - 0.2), 1.2 + i * 0.62, 7.6);
      glow(g, x, y, (150 * U) / (1 + i * 0.4), '#ffb45a88');
    }
  glow(g, G.cx, 30 * U, 420 * U, '#ffb45a66');
}

// The bowl: every seat is a dot, with the aisles and the two concourses left dark
function paintArena({ g, G, at, random, Z }: Painter): void {
  const { W, H, U, cx } = G;
  const backY = at(0, Z)[1];
  g.fillStyle = verticalGradient(g, '#050708', '#1a1a18', 0, H * 0.7);
  g.fillRect(0, 0, W, H);
  const rim = (x: number) => backY + 24 * U + ((x - cx) / W) ** 2 * H * 1.02;
  const fromCentre = (x: number) => Math.abs(x - cx) / W;
  const STEPS = 40;
  const bowl: Point[] = [[0, rim(0)]];
  for (let i = 0; i <= STEPS; i++) bowl.push([(W * i) / STEPS, rim((W * i) / STEPS)]);
  bowl.push([W, H], [0, H]);
  polygon(g, bowl, verticalGradient(g, '#2a3431', '#0a0c0b', backY, H * 0.8));

  const pitch = 5.2 * U;
  for (let r = 0; r < 46; r++) {
    const concourse = (r > 13 && r < 17) || (r > 30 && r < 34);
    for (let i = 0; i < W / pitch; i++) {
      const x = i * pitch + (r % 2) * 2.6 * U;
      const e = fromCentre(x);
      const y = rim(x) - (8 + r * (4.4 + e * 7)) * U;
      if (y < -4) continue;
      const angle = Math.atan2(x - cx, backY + 260 * U);
      const aisle = Math.abs(((((angle * 14) % 1) + 1) % 1) - 0.5) > 0.46;
      if (aisle || concourse) {
        if (concourse && r % 4 === 3 && i % 9 < 5) {
          g.fillStyle = '#ffce8566';
          g.fillRect(x, y, 5 * U, 1.5 * U);
        }
        continue;
      }
      const v = random();
      const lit = v > 0.985;
      const seat = (1.5 + e * 1.8) * U;
      g.fillStyle = lit ? '#fff4df' : v > 0.6 ? '#6d5f4d' : v > 0.3 ? '#3a4a47' : '#4a3029';
      g.globalAlpha = lit ? 0.95 : 0.42 + random() * 0.4;
      g.fillRect(x + random() * 1.5, y, seat, seat * (lit ? 0.8 : 1.25));
    }
  }
  g.globalAlpha = 1;

  // ribbon board between the tiers
  g.beginPath();
  for (let i = 0; i <= STEPS; i++) {
    const x = (W * i) / STEPS;
    const y = rim(x) - (8 + 15.5 * (4.4 + fromCentre(x) * 7)) * U;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.lineWidth = 5 * U;
  g.strokeStyle = '#ff6a45';
  g.stroke();
  g.lineWidth = 1.4 * U;
  g.strokeStyle = '#ffe9c2';
  g.setLineDash([22 * U, 9 * U, 5 * U, 9 * U]);
  g.stroke();
  g.setLineDash([]);

  glow(g, cx, backY, 620 * U, '#4db8a855');
  glow(g, cx, backY - 30 * U, 360 * U, '#ffd79a55');
}

function paintTruss(g: Context, { W, U }: HouseGeometry): void {
  const y = 4 * U;
  const h = 20 * U;
  g.globalAlpha = 0.95;
  strokeLine(g, [0, y], [W, y], IRON, 4 * U);
  strokeLine(g, [0, y + h], [W, y + h], IRON, 4 * U);
  for (let x = 0; x < W; x += h * 1.2) {
    strokeLine(g, [x, y], [x + h * 0.6, y + h], IRON, 2.4 * U);
    strokeLine(g, [x + h * 0.6, y + h], [x + h * 1.2, y], IRON, 2.4 * U);
  }
  g.globalAlpha = 1;
}

export function paintRoom(tier: Tier, G: HouseGeometry, scale: number, look: number): HTMLCanvasElement {
  const canvas = makeCanvas(G.W * scale, G.H * scale);
  const g = context2d(canvas);
  g.scale(scale, scale);
  const at = (x: number, z: number, h = 0): Point => {
    const s = 1 / z;
    return [G.cx + x * G.lane * s, floorY(G, s) - h * G.lane * s];
  };
  const { halfWidth, depth } = ROOMS[tier];
  const painter: Painter = { g, G, at, random: seededRandom(77 + tier * 131), X: halfWidth, Z: depth };
  if (tier < 3) paintShell(painter, tier as 0 | 1 | 2);
  if (tier < 2) paintBricks(painter, tier ? 0.22 : 0.3);
  if (tier === 0) paintRehearsalRoom(painter);
  else if (tier === 1) paintClub(painter);
  else if (tier === 2) paintHall(painter);
  else paintArena(painter);
  if (tier) paintTruss(g, G);
  if (look) {
    g.globalCompositeOperation = 'soft-light';
    g.globalAlpha = 0.55;
    g.fillStyle = LOOKS[look][3];
    g.fillRect(0, 0, G.W, G.H);
  }
  return canvas;
}

const BLACK_INK = '#17110d';
const CREAM = '#ffe9c2';

function posterText(g: Context, text: string, y: number, face: string, color: string, size: number): void {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `900 ${size}px ${face}`;
  g.fillText(text, 50, y, 90);
}

function posterLowCeiling(g: Context): void {
  g.fillStyle = '#d8b476';
  g.fillRect(0, 0, 100, 150);
  for (let i = 6; i > 0; i--) {
    g.fillStyle = i % 2 ? '#b03a22' : '#efe3c6';
    g.beginPath();
    g.arc(50, 98, i * 9.5, Math.PI, 0);
    g.fill();
  }
  g.fillStyle = BLACK_INK;
  g.fillRect(0, 98, 100, 52);
  g.fillRect(12, 20, 76, 3);
  posterText(g, 'LOW', 118, F_STENCIL, '#d8b476', 22);
  posterText(g, 'CEILING', 139, F_STENCIL, '#d8b476', 22);
  posterText(g, 'two nights only', 14, F_BODY, BLACK_INK, 10);
}

function posterNightBus(g: Context): void {
  g.fillStyle = '#17302d';
  g.fillRect(0, 0, 100, 150);
  g.fillStyle = '#2a8f84';
  g.fillRect(14, 34, 72, 66);
  g.fillStyle = '#17302d';
  g.fillRect(20, 41, 60, 28);
  for (const x of [29, 71]) {
    disc(g, x, 85, 8, CREAM);
    g.globalAlpha = 0.35;
    polygon(g, [[x, 85], [x - 26, 150], [x + 26, 150]], CREAM);
    g.globalAlpha = 1;
  }
  posterText(g, 'NIGHT BUS', 26, F_STENCIL, CREAM, 19);
  posterText(g, 'last stop: here', 142, F_BODY, CREAM, 11);
}

function posterSpareFuses(g: Context): void {
  g.fillStyle = '#c8452c';
  g.fillRect(0, 0, 100, 150);
  polygon(g, [[62, 8], [22, 78], [48, 78], [34, 132], [82, 56], [54, 56], [74, 8]], CREAM);
  g.fillStyle = BLACK_INK;
  g.fillRect(0, 112, 100, 38);
  posterText(g, 'SPARE', 130, F_STENCIL, CREAM, 18);
  posterText(g, 'FUSES', 146, F_STENCIL, CREAM, 18);
}

function posterLoadingZone(g: Context): void {
  g.fillStyle = '#ffb23e';
  g.fillRect(0, 0, 100, 150);
  for (let i = -3; i < 6; i++)
    polygon(g, [[i * 26, 96], [i * 26 + 13, 96], [i * 26 + 37, 48], [i * 26 + 24, 48]], BLACK_INK);
  posterText(g, 'LOADING', 30, F_STENCIL, BLACK_INK, 22);
  posterText(g, 'ZONE', 124, F_STENCIL, BLACK_INK, 34);
  posterText(g, 'all ages, no stopping', 142, F_BODY, BLACK_INK, 9.5);
}

const POSTERS = [posterLowCeiling, posterNightBus, posterSpareFuses, posterLoadingZone];

// Made-up gig art, 100 by 150, with its folds and a little grime
function paintPoster(g: Context, art: number): void {
  g.save();
  g.beginPath();
  g.rect(0, 0, 100, 150);
  g.clip();
  POSTERS[art](g);
  g.globalAlpha = 0.16;
  g.fillStyle = '#fff';
  g.fillRect(49, 0, 1.4, 150);
  g.fillRect(0, 74, 100, 1.4);
  g.fillStyle = '#120c09';
  g.globalAlpha = 0.22;
  g.fillRect(0, 0, 100, 150);
  g.restore();
}
