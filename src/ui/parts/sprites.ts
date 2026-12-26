// Small canvas helpers and the lamp sprites everything glows with. Bake once, then blit: never build a gradient in a frame.

export type Point = readonly [number, number];

// An offscreen canvas of at least 1x1
export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(w));
  c.height = Math.max(1, Math.floor(h));
  return c;
}

export function context2d(c: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const g = c.getContext('2d', options);
  if (!g) throw new Error('This browser could not create a drawing surface');
  return g;
}

// Repeatable pseudo-random numbers, so painted scenery looks the same every time
export function seededRandom(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// Closed path through the points, filled when a colour is given
export function polygon(g: CanvasRenderingContext2D, points: readonly Point[], fill?: string | CanvasGradient): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
}

export function strokeLine(g: CanvasRenderingContext2D, a: Point, b: Point, color: string, width = 1): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
}

// A square sprite of side 2r with a radial falloff
export function radialSprite(r: number, stops: ReadonlyArray<readonly [number, string]>): HTMLCanvasElement {
  const c = makeCanvas(r * 2, r * 2);
  const g = context2d(c);
  const gradient = g.createRadialGradient(r, r, 0, r, r, r);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  g.fillStyle = gradient;
  g.fillRect(0, 0, r * 2, r * 2);
  return c;
}

export const SPR = {
  bulb: radialSprite(32, [[0, '#fffbe8'], [0.13, '#fff0c4'], [0.2, '#ffc25ccc'], [0.42, '#ff8a2a40'], [1, '#ff7a1a00']]),
  haze: radialSprite(128, [[0, '#ffe2b828'], [0.5, '#ffe2b812'], [1, '#ffe2b800']]),
  dot: radialSprite(16, [[0, '#ffffff'], [0.3, '#fff0d0'], [1, '#ffd79a00']]),
  smoke: radialSprite(48, [[0, '#d8b48a55'], [0.6, '#a5713c22'], [1, '#a5713c00']]),
  flame: radialSprite(32, [[0, '#fff8dc'], [0.22, '#ffe08a'], [0.45, '#ffa52ecc'], [0.72, '#ff5a1e55'], [1, '#ff3a1000']]),
};

const shafts = new Map<string, HTMLCanvasElement>();

// One soft shaft of light per gel (#rrggbb), baked on first use
function bakeShaft(color: string): HTMLCanvasElement {
  const c = makeCanvas(128, 256);
  const g = context2d(c);
  for (let y = 0; y < 256; y++) {
    const k = y / 255;
    const half = 5 + 58 * k;
    const gradient = g.createLinearGradient(64 - half, 0, 64 + half, 0);
    gradient.addColorStop(0, `${color}00`);
    gradient.addColorStop(0.22, `${color}99`);
    gradient.addColorStop(0.5, color);
    gradient.addColorStop(0.78, `${color}99`);
    gradient.addColorStop(1, `${color}00`);
    g.globalAlpha = ((1 - k) ** 1.5 * 0.85 + 0.15 * (1 - k)) * (0.55 + 0.35 * (1 - k));
    g.fillStyle = gradient;
    g.fillRect(64 - half, y, half * 2, 1);
  }
  return c;
}

// A beam from (x, y), pointing down at angle 0 and turning anticlockwise. One rotated blit.
// Draw beams with globalCompositeOperation 'lighter'.
export function drawBeam(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  halfWidth: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.004) return;
  let shaft = shafts.get(color);
  if (!shaft) shafts.set(color, (shaft = bakeShaft(color)));
  g.save();
  g.translate(x, y);
  g.rotate(-angle);
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(shaft, -halfWidth * 1.12, 0, halfWidth * 2.24, length);
  g.restore();
  g.globalAlpha = 1;
}
