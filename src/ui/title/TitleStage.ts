// The title: a bulb sign hung from a truss in front of the curtain, reflected in the deck
import { cues } from '../sound/cues';
import { drawBeam, context2d, makeCanvas, SPR, strokeLine } from '../parts/sprites';
import { makeSign, type LampSign } from '../parts/lampSign';
import { PAL, unit } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';

export const WORD = 'keytar';

const LETTERS = WORD.length;
const FLOOR = 0.63; // of the height
const BOOT_DELAY = 0.25; // seconds before the first letter comes on
const BOOT_STEP = 0.13;
const IDLE = 0.6; // brightness a letter settles at
const RING_SPEED = 1500; // U per second
const RING_WIDTH = 70; // U
const SIGN_MARGIN = 10;
const SHADOW_ROOM = 20;

interface Ring {
  x: number;
  y: number;
  r: number;
}

function paintCurtain(g: CanvasRenderingContext2D, w: number, floor: number): void {
  const FOLDS = 64;
  const fold = w / FOLDS;
  for (let i = 0; i < FOLDS; i++) {
    const k = 0.5 + 0.5 * Math.sin(i * 1.7);
    const shade = g.createLinearGradient(i * fold, 0, (i + 1) * fold, 0);
    shade.addColorStop(0, '#160907');
    shade.addColorStop(0.35 + k * 0.2, k > 0.5 ? '#4a1810' : '#38130d');
    shade.addColorStop(1, '#120705');
    g.fillStyle = shade;
    g.fillRect(i * fold, 0, fold + 1, floor);
  }
  const dark = g.createLinearGradient(0, 0, 0, floor);
  dark.addColorStop(0, '#0a0605d0');
  dark.addColorStop(0.5, '#0a060500');
  dark.addColorStop(1, '#0a0605c0');
  g.fillStyle = dark;
  g.fillRect(0, 0, w, floor);
}

function paintDeck(g: CanvasRenderingContext2D, w: number, h: number, floor: number, U: number): void {
  const deck = g.createLinearGradient(0, floor, 0, h);
  deck.addColorStop(0, '#2c1f17');
  deck.addColorStop(1, '#0c0908');
  g.fillStyle = deck;
  g.fillRect(0, floor, w, h - floor);
  g.globalAlpha = 0.5;
  for (let i = -14; i < 15; i++) {
    strokeLine(g, [w / 2 + i * 95 * U, floor], [w / 2 + i * 250 * U, h], '#070504', 2 * U);
  }
  g.globalAlpha = 1;
}

function paintTruss(g: CanvasRenderingContext2D, w: number, U: number): void {
  const y = 16 * U;
  const depth = 34 * U;
  for (const rail of [y, y + depth]) strokeLine(g, [0, rail], [w, rail], '#6b5d4c', 5 * U);
  for (let x = 0; x < w; x += depth * 1.3) {
    strokeLine(g, [x, y], [x + depth * 0.65, y + depth], '#4a3f33', 3 * U);
    strokeLine(g, [x + depth * 0.65, y + depth], [x + depth * 1.3, y], '#4a3f33', 3 * U);
  }
}

export class TitleStage {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private U = 1;
  private scenery: HTMLCanvasElement | null = null;
  private sign: LampSign | null = null;
  private lit: HTMLCanvasElement | null = null; // the sign as last drawn, for the deck to reflect
  private signX = 0;
  private signY = 0;

  private readonly level = new Array<number>(LETTERS).fill(0); // brightness per letter, over 1 while it flares
  private rings: Ring[] = [];
  private booted = 0; // letters that have come on
  private bootIn = BOOT_DELAY;
  private full = 0; // the whole name was played: everything to full, then slowly back
  private frameId = 0;
  private frameCount = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = context2d(canvas);
  }

  // Bakes everything for the window size. Fonts have to be ready.
  resize(): void {
    this.w = innerWidth;
    this.h = innerHeight;
    this.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8.4e6 / (this.w * this.h)));
    this.U = unit(this.w, this.h);
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    const { w, h, U, dpr } = this;

    this.scenery = makeCanvas(w * dpr, h * dpr);
    const g = context2d(this.scenery);
    g.scale(dpr, dpr);
    paintCurtain(g, w, h * FLOOR);
    paintDeck(g, w, h, h * FLOOR, U);
    paintTruss(g, w, U);

    this.signX = Math.floor(w * 0.06);
    this.signY = Math.floor(h * 0.17);
    this.sign = makeSign('KEYTAR', Math.min(w * 0.88, 1130 * U), h * 0.4, Math.max(10, 14.6 * U));
    this.lit = makeCanvas(this.sign.width + SHADOW_ROOM, this.sign.height + SHADOW_ROOM + 10);
    this.drawSign(performance.now() / 1000);
    this.frame(0, performance.now() / 1000);
  }

  start(): void {
    if (this.frameId) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.frameId = requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.frame(dt, now / 1000);
    };
    this.frameId = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  dispose(): void {
    this.stop();
    this.canvas.width = this.canvas.height = 1;
    this.scenery = this.lit = this.sign = null;
  }

  // A key was played: a ring runs through the lamps from where it sits, and its letters flare
  play(key: string, lane: number, row: number): void {
    this.rings.push({ x: this.w * (0.1 + ((lane + 5.4) / 10.8) * 0.8), y: this.h * (0.25 + row * 0.12), r: 0 });
    for (let i = 0; i < LETTERS; i++) if (WORD[i] === key) this.level[i] = 1.7;
  }

  finale(): void {
    this.full = 1;
    this.level.fill(2);
  }

  private frame(dt: number, now: number): void {
    const { g, w, h, U, sign, lit, scenery } = this;
    if (!sign || !lit || !scenery) return;
    const still = motionFlag.reduced;
    this.warmUp(dt);

    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(scenery, 0, 0, w, h);

    // One lamp behind each letter, shining up and down
    g.globalCompositeOperation = 'lighter';
    const signMiddle = this.signY + sign.height * 0.5;
    sign.letters.forEach(([left, right], i) => {
      const x = this.signX + (left + right) / 2;
      const alpha = Math.min(1, Math.max(0, this.level[i] - 0.35) * 0.75);
      const sway = still ? 0 : Math.sin(now * 0.6 + i) * 0.1;
      const color = i % 2 ? PAL.amber : PAL.red;
      const lean = (i - 2.5) * 0.09;
      drawBeam(g, x, signMiddle, Math.PI + sway + lean, h * 0.4, 110 * U, color, alpha);
      drawBeam(g, x, signMiddle, sway - lean, h * 0.62, 110 * U, color, alpha);
    });
    g.globalAlpha = 0.7;
    for (let i = 0; i < 4; i++) {
      const drift = ((i * 0.31 + (still ? 0 : now * 0.014)) % 1.4) - 0.25;
      g.drawImage(SPR.haze, drift * w, h * (0.2 + i * 0.1), w * 0.6, h * 0.5);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;

    for (const [left, right] of sign.letters) {
      const x = this.signX + (left + right) / 2;
      for (const cable of [x - 14 * U, x + 14 * U]) {
        strokeLine(g, [cable, 48 * U], [cable, this.signY + 6 * U], '#0a0706', 3 * U);
      }
    }

    this.rings = this.rings.filter((ring) => (ring.r += dt * RING_SPEED * U) < w * 1.3);
    if (this.frameCount++ % 2 === 0) this.drawSign(now); // lamps are slow: every other frame is enough

    const x = this.signX - SIGN_MARGIN;
    const y = this.signY - SIGN_MARGIN;
    const floor = h * FLOOR;
    g.drawImage(lit, x, y);
    g.save();
    g.beginPath();
    g.rect(0, floor, w, h - floor);
    g.clip();
    g.globalAlpha = 0.16;
    g.translate(0, floor * 2 - 4 * U);
    g.scale(1, -1);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(lit, x, y);
    g.restore();
  }

  // Letters come on one by one, then every one drifts back to its resting brightness
  private warmUp(dt: number): void {
    if (this.booted < LETTERS && (this.bootIn -= dt) < 0) {
      this.level[this.booted] = 1.5;
      cues.lamp(this.booted);
      this.booted++;
      this.bootIn = BOOT_STEP;
    }
    const settle = 1 - Math.exp(-dt * 3.2);
    for (let i = 0; i < LETTERS; i++) {
      const rest = i < this.booted ? (this.full > 0 ? 1 : IDLE) : 0;
      this.level[i] += (rest - this.level[i]) * settle;
    }
    this.full = Math.max(0, this.full - dt * 0.35);
  }

  private drawSign(now: number): void {
    const { sign, lit, U, rings, level, signX, signY } = this;
    if (!sign || !lit) return;
    const g = context2d(lit);
    const still = motionFlag.reduced;
    const width = RING_WIDTH * U;
    g.clearRect(0, 0, lit.width, lit.height);
    sign.draw(g, SIGN_MARGIN, SIGN_MARGIN, (lamp) => {
      const base = level[lamp.letter];
      if (base < 0.03) return 0;
      let a = base * (0.86 + 0.14 * lamp.jitter);
      if (!still) {
        a += 0.16 * Math.sin(now * 2.1 - (lamp.x * 0.012) / U + lamp.y * 0.01);
        if (lamp.jitter > 0.985 && Math.sin(now * 17 + lamp.jitter * 999) > 0.2) a *= 0.25; // a loose bulb or two
      }
      for (const ring of rings) {
        const distance = Math.hypot(lamp.x + signX - ring.x, (lamp.y + signY - ring.y) * 1.2);
        const d = Math.abs(distance - ring.r);
        if (d < width) a += (1 - d / width) * 0.75;
      }
      return a;
    });
  }
}
