// The follow-spot. The cover is always the full screen; only the hole in it moves.
import { context2d } from '../parts/sprites';
import { motionFlag } from '../theme/useReducedMotion';
import { nextFrame } from './animate';

const SCALE = 0.5; // the cover is flat black with one soft edge, so half resolution is plenty
const BLACK = '#050302';

type Ease = (p: number) => number;
export const easeInOut: Ease = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
export const easeOut: Ease = (p) => 1 - (1 - p) ** 3;
export const easeIn: Ease = (p) => p ** 3;

// Radius at which a hole at (x, y) uncovers the whole window
export function fullRadius(x: number, y: number): number {
  return Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.12;
}

export class Iris {
  private readonly canvas: HTMLCanvasElement;
  private x = 0;
  private y = 0;
  private r = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  // Where the hole is, without moving it on screen. Radius defaults to what it was.
  aim(x: number, y: number, r = this.r): void {
    this.x = x;
    this.y = y;
    this.r = r;
  }

  // Move and resize the hole
  async go(r: number, ms: number, ease: Ease, x = this.x, y = this.y): Promise<void> {
    const from = { x: this.x, y: this.y, r: this.r };
    const start = performance.now();
    const duration = motionFlag.reduced ? 1 : ms;
    this.canvas.style.visibility = 'visible';
    for (;;) {
      const p = Math.min(1, (performance.now() - start) / duration);
      const k = ease(p);
      this.aim(from.x + (x - from.x) * k, from.y + (y - from.y) * k, from.r + (r - from.r) * k);
      this.paint();
      if (p >= 1) return;
      await nextFrame();
    }
  }

  // Uncover everything and take the cover away
  async open(ms: number, ease: Ease, x = this.x, y = this.y): Promise<void> {
    await this.go(fullRadius(x, y), ms, ease, x, y);
    this.hide();
  }

  hide(): void {
    this.canvas.style.visibility = 'hidden';
  }

  private paint(): void {
    const w = innerWidth;
    const h = innerHeight;
    const width = Math.floor(w * SCALE);
    const height = Math.floor(h * SCALE);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const g = context2d(this.canvas);
    const { x, y, r } = this;
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = BLACK;
    g.fillRect(0, 0, w, h);
    if (r < 1) return;

    g.globalCompositeOperation = 'destination-out';
    const hole = g.createRadialGradient(x, y, r * 0.9, x, y, r);
    hole.addColorStop(0, '#000');
    hole.addColorStop(1, '#0000');
    g.fillStyle = hole;
    g.fillRect(0, 0, w, h);

    // The warm rim of the lamp. It fades as the hole outgrows the window.
    g.globalCompositeOperation = 'source-over';
    const rim = g.createRadialGradient(x, y, r * 0.72, x, y, r * 1.12);
    rim.addColorStop(0, '#ffd79a00');
    rim.addColorStop(0.6, '#ffd79a55');
    rim.addColorStop(0.72, '#fff0c4aa');
    rim.addColorStop(0.78, '#ff9a3a44');
    rim.addColorStop(1, '#ff7a1a00');
    g.fillStyle = rim;
    g.globalAlpha = Math.min(1, (w * 0.6) / r);
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
}
