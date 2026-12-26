// Everything the lighting desk runs: beams from the roof and the floor, haze, and the wash over the crowd.
import { LOOKS, PAL } from '../../theme/tokens';
import { context2d, drawBeam, makeCanvas, radialSprite, SPR } from '../../parts/sprites';
import { floorY, ROOMS, type Scene } from './venues';

type Context = CanvasRenderingContext2D;

const washes = new Map<string, HTMLCanvasElement>();

function wash(gel: string): HTMLCanvasElement {
  let sprite = washes.get(gel);
  if (!sprite) washes.set(gel, (sprite = radialSprite(128, [[0, `${gel}70`], [1, `${gel}00`]])));
  return sprite;
}

// Where lamp i of n hangs, as a fraction of the roof
function lampAt(i: number, n: number): number {
  return n > 1 ? i / (n - 1) : 0.5;
}

function sweep(s: Scene, f: number, i: number): number {
  const drift = s.still ? 0 : Math.sin(s.now * (0.5 + s.fever * 0.5) + i * 1.9) * 0.24;
  return -(f - 0.5) * 0.5 + drift + (f < 0.5 ? -0.12 : 0.12);
}

function brightness(s: Scene): number {
  return (0.42 + 0.42 * s.energy + 0.25 * s.fever) * (1 - 0.75 * s.dip) * (s.change > 0 ? s.arrived : 1);
}

// The song's own gels, going over to its main one in fever and to cream and amber for the encore.
// The accent gel moves along the roof with the row you last played.
function roofGel(s: Scene, i: number): string {
  if (s.combo >= 100) return i % 2 ? PAL.cream : PAL.amber;
  if (s.fever > 0.5) return i % 3 === 0 ? PAL.cream : s.look[0];
  return s.look[(i + s.row) % 3 === 0 ? 2 : i % 2];
}

function drawRoofBeams(g: Context, s: Scene, alpha: number): void {
  const { W, U } = s.G;
  const n = ROOMS[s.tier].beams;
  for (let i = 0; i < n; i++) {
    const f = lampAt(i, n);
    const x = W * (0.03 + 0.94 * f);
    drawBeam(g, x, 14 * U, sweep(s, f, i), (520 + s.tier * 40) * U, (52 + s.tier * 6) * U, roofGel(s, i), alpha);
    g.globalAlpha = Math.min(1, 0.5 + alpha);
    g.drawImage(SPR.bulb, x - 18 * U, -4 * U, 36 * U, 36 * U);
  }
}

// Six more point up from the back of the arena floor
function drawFloorBeams(g: Context, s: Scene, alpha: number): void {
  const { U, cx } = s.G;
  const y = floorY(s.G, 0.37);
  for (let d = -1; d < 2; d += 2)
    for (let i = 0; i < 3; i++) {
      const drift = s.still ? 0 : Math.sin(s.now * 0.8 + i) * 0.12;
      const angle = Math.PI - d * (0.35 + i * 0.3 + drift);
      drawBeam(g, cx + d * (210 + i * 52) * U, y, angle, 330 * U, 30 * U, s.look[i % 2 ? 2 : 0], alpha * 0.7);
    }
}

function drawHaze(g: Context, s: Scene): void {
  const { W, U } = s.G;
  const drift = s.still ? 0 : s.now * 0.012;
  g.globalAlpha = 0.55;
  for (let i = 0; i < 5; i++) {
    const x = ((((i * 0.27 + drift * (i % 2 ? 1 : -1)) % 1.3) + 1.3) % 1.3) - 0.15;
    g.drawImage(SPR.haze, x * W - 330 * U, (60 + i * 50) * U, 660 * U, 300 * U);
  }
}

export function drawBeams(g: Context, s: Scene): void {
  if (!s.tier) return;
  const alpha = brightness(s);
  g.globalCompositeOperation = 'lighter';
  drawRoofBeams(g, s, alpha);
  if (s.tier === 3 && !s.low) drawFloorBeams(g, s, alpha);
  if (!s.low) drawHaze(g, s);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

const SPILL_GEL = [1, 0, 2, 2]; // which of the song's gels each pool of light uses

// Light falling on the crowd. drawCrowd calls this just behind the nearest two rows.
export function drawSpill(g: Context, s: Scene): void {
  const { W, U, cx, edge } = s.G;
  const fever = s.fever > 0.5;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = (0.2 + 0.3 * s.energy + 0.32 * s.fever) * (1 - 0.8 * s.dip) * (s.change > 0 ? s.arrived : 1);
  for (let i = 0; i < 4; i++) {
    const near = i < 2;
    const drift = s.still ? 0 : Math.sin(s.now * 0.7 + i * 2) * 60 * U;
    const x = cx + (i % 2 ? 1 : -1) * (near ? 470 : 330) * U + drift;
    const y = edge * (near ? 0.72 : 0.4);
    const r = (near ? 330 : 240) * U;
    g.drawImage(wash(s.look[fever ? (near ? 0 : 1) : SPILL_GEL[i]]), x - r, y - r, r * 2, r * 2);
  }
  if (!s.low) {
    const n = ROOMS[s.tier].beams;
    const alpha = brightness(s) * 0.35;
    for (let i = 0; i < n; i++) {
      const f = lampAt(i, n);
      if (Math.abs(f - 0.5) < 0.2) continue; // keep the middle clear
      const gel = s.look[fever ? 0 : i % 2];
      drawBeam(g, W * (0.03 + 0.94 * f), 14 * U, sweep(s, f, i), (560 + s.tier * 40) * U, (56 + s.tier * 6) * U, gel, alpha);
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

// Bake every shaft and pool of light this song can use, so none is built during play
export function warmLights(look: number): void {
  const g = context2d(makeCanvas(1, 1));
  for (const gel of [...LOOKS[look].slice(0, 3), PAL.cream, PAL.amber, PAL.tung]) drawBeam(g, 0, 0, 0, 1, 1, gel, 1);
  for (const gel of LOOKS[look].slice(0, 3)) g.drawImage(wash(gel), 0, 0, 1, 1);
}
