// The picture behind the sheet: the biggest room you filled, its crowd, the lights, and the grade as a sign of lamps.
import { makeSign, type Lamp, type LampSign } from '../parts/lampSign';
import { SPR, context2d, drawBeam, makeCanvas, strokeLine } from '../parts/sprites';
import { drawCrowdRow, drawRoom } from '../stage/house/House';
import { fontsLoaded, fontsReady } from '../theme/fonts';
import { PAL, unit } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { Effects } from './effects';
import { GRADES, percentPlayed, type ResultRun } from './run';

const MAX_PIXELS = 8.4e6;
const MAX_STEP_SEC = 0.05;
const RESIZE_MS = 120;
const BLACKOUT = '#080504';
const CABLE = '#0a0706';
const OVERSCAN = 0.01; // the room is drawn a little too big, so the shake never shows an edge

const GRADE_C = 2;
const GRADE_B = 3;
const GRADE_A = 4;
const GRADE_S = 5;

type Phase = 'dark' | 'flick' | 'grade' | 'partial';

interface SignBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function bakeFlare(): HTMLCanvasElement {
  const c = makeCanvas(4, 256);
  const g = context2d(c);
  const gradient = g.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, PAL.tung);
  gradient.addColorStop(1, `${PAL.amber}00`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 4, 256);
  return c;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve));

export class ResultScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly run: ResultRun;
  private readonly effects = new Effects();
  private readonly flare = bakeFlare();
  private readonly signs = new Map<string, LampSign>();
  private room: HTMLCanvasElement | null = null;
  private w = 1;
  private h = 1;
  private U = 1;
  private dpr = 1;
  private frameId = 0;
  private last = 0;
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  private phase: Phase = 'dark';
  private letter = '';
  private level = 0; // lamp brightness, warming towards its target
  private zoom = 1;
  private shake = 0;
  private flash = 0; // decays after the grade lands
  private burst = 0; // lamps shedding sparks on an S
  private dimmed = 0; // the extra dark just before the grade

  constructor(canvas: HTMLCanvasElement, run: ResultRun) {
    this.canvas = canvas;
    this.g = context2d(canvas, { alpha: false });
    this.run = run;
    this.fit();
    window.addEventListener('resize', this.onResize);
    this.frameId = requestAnimationFrame(this.frame);
    void this.prepare();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.resizeTimer);
    window.removeEventListener('resize', this.onResize);
    this.signs.clear();
    this.effects.clear();
    this.room = null;
  }

  // Bakes the signs while the picture is still black, one per task
  private async prepare(): Promise<void> {
    await fontsReady(); // the room has lettering too
    this.paintRoom();
    let late = true;
    void fontsLoaded().then(() => {
      if (late || this.disposed) return;
      this.signs.clear(); // baked in a fallback face
      this.paintRoom();
    });
    const { early, grade } = this.run;
    const words = early ? [this.partialText()] : [GRADES[grade], ...GRADES.slice(0, grade)];
    for (const word of words) {
      if (this.disposed) return;
      this.sign(word);
      await nextTask();
    }
    late = false;
  }

  // ── what the reveal asks for ──

  flick(grade: number): void {
    this.phase = 'flick';
    this.letter = GRADES[grade];
    this.level = 0.5;
  }

  dark(): void {
    this.phase = 'dark';
    this.dimmed = 1;
  }

  slam(): void {
    const { grade } = this.run;
    const good = grade >= GRADE_C;
    this.phase = 'grade';
    this.letter = GRADES[grade];
    this.dimmed = 0;
    this.level = grade === GRADE_S ? 2.4 : good ? 2 : 0.9;
    this.flash = good ? 1 : 0;
    if (motionFlag.reduced) return;
    this.zoom = 1.55;
    this.shake = grade >= GRADE_B ? 1 : 0.4;
    if (grade >= GRADE_A) this.effects.party(grade === GRADE_S);
    if (grade === GRADE_S) this.burst = 1;
  }

  partial(): void {
    this.phase = 'partial';
    this.letter = this.partialText();
    this.level = 1.2;
  }

  // ── set-up ──

  private partialText(): string {
    return `${percentPlayed(this.run.judged, this.run.total)}%`;
  }

  private onResize = (): void => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.fit(), RESIZE_MS);
  };

  private fit(): void {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.U = unit(this.w, this.h);
    const wanted = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = Math.min(wanted, Math.sqrt(MAX_PIXELS / (this.w * this.h)));
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.signs.clear();
    if (this.room) this.paintRoom();
  }

  private paintRoom(): void {
    if (this.disposed) return;
    this.room = makeCanvas(this.canvas.width, this.canvas.height);
    const g = context2d(this.room, { alpha: false });
    g.scale(this.dpr, this.dpr);
    drawRoom(g, this.run.room, this.w, this.h);
  }

  private box(text: string): SignBox {
    const w = Math.floor(this.w * 0.36);
    const h = Math.floor(this.h * 0.47);
    const box = { x: this.w * 0.07, y: this.h * 0.095, w, h };
    return text.length > 1 ? { ...box, y: box.y + h * 0.16, h: Math.floor(h * 0.62) } : { ...box, w: Math.floor(w * 0.82) };
  }

  private sign(text: string): LampSign {
    let sign = this.signs.get(text);
    if (!sign) {
      const { w, h } = this.box(text);
      sign = makeSign(text, w, h, 14 * this.U);
      this.signs.set(text, sign);
    }
    return sign;
  }

  // ── the frame ──

  private get dead(): boolean {
    return this.phase === 'grade' && this.run.grade < GRADE_C;
  }

  private get superb(): boolean {
    return this.phase === 'grade' && this.run.grade === GRADE_S;
  }

  private get hot(): boolean {
    return this.phase === 'grade' && this.run.grade >= GRADE_A;
  }

  private targetLevel(): number {
    switch (this.phase) {
      case 'dark':
        return 0;
      case 'flick':
        return 0.34;
      case 'partial':
        return 0.6;
      case 'grade':
        return this.dead ? 0.1 : this.superb ? 1.08 : this.hot ? 0.95 : 0.74;
    }
  }

  private frame = (ms: number): void => {
    this.frameId = requestAnimationFrame(this.frame);
    const dt = Math.min(MAX_STEP_SEC, this.last ? (ms - this.last) / 1000 : 0);
    this.last = ms;
    const now = ms / 1000;
    this.shake *= Math.exp(-dt * 6);
    this.flash *= Math.exp(-dt * 1.3);
    this.burst *= Math.exp(-dt * 0.5);
    this.level += (this.targetLevel() - this.level) * (1 - Math.exp(-dt * 4));
    this.zoom += (1 - this.zoom) * (1 - Math.exp(-dt * 13));
    this.effects.step(dt, this.U);

    this.drawBackdrop(now);
    this.drawLights(now);
    this.drawCrowd(now);
    if (this.phase !== 'dark') this.drawSign(now);
    this.effects.drawEmbers(this.g, this.U);
    this.effects.drawFire(this.g, this.w, this.h, this.U);
    this.effects.drawPaper(this.g, this.w, this.h, this.U);
  };

  private drawBackdrop(now: number): void {
    const { g, w, h, dpr, dead } = this;
    const shift = this.shake * 9 * this.U * dpr;
    g.setTransform(dpr, 0, 0, dpr, Math.sin(now * 61) * shift, Math.cos(now * 53) * shift);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (this.room) g.drawImage(this.room, -w * OVERSCAN, -h * OVERSCAN, w * (1 + 2 * OVERSCAN), h * (1 + 2 * OVERSCAN));
    g.globalAlpha = dead ? 0.8 : (this.hot ? 0.5 : 0.6) + 0.3 * this.dimmed;
    g.fillStyle = BLACKOUT;
    g.fillRect(-20, -20, w + 40, h + 40);
    g.globalAlpha = 1;
  }

  private drawLights(now: number): void {
    const { g, w, h, U } = this;
    const still = motionFlag.reduced;
    g.globalCompositeOperation = 'lighter';
    if (this.dead) {
      // One work light
      const x = w * 0.07 + Math.floor(w * 0.36) * 0.46;
      drawBeam(g, x, 10 * U, still ? 0 : Math.sin(now * 0.9) * 0.05, h * 0.86, 150 * U, PAL.cream, 0.34);
      g.drawImage(SPR.bulb, x - 26 * U, -14 * U, 52 * U, 52 * U);
    } else {
      this.drawBeams(now, still);
    }
    g.drawImage(SPR.haze, -w * 0.1, h * 0.1, w * 0.8, h * 0.9);
    if (this.flash > 0.02) {
      g.globalAlpha = Math.min(0.75, this.flash * (this.superb ? 0.8 : 0.45)) * (still ? 0.2 : 1);
      g.drawImage(this.flare, 0, 0, w, h);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawBeams(now: number, still: boolean): void {
    const { g, w, h, U, superb } = this;
    const waiting = this.phase === 'dark' || this.phase === 'flick';
    const alpha = waiting ? 0.12 : 0.2 + 0.4 * this.level + 0.4 * this.flash;
    const count = superb ? 9 : 5;
    for (let i = 0; i < count; i++) {
      const x = superb ? (w * (i + 0.5)) / count : w * 0.07 + Math.floor(w * 0.36) * (i / 4);
      const fan = superb ? (x / w - 0.5) * 0.5 : (i - 2) * 0.12;
      const sway = still ? 0 : Math.sin(now * (superb ? 1.1 : 0.5) + i * (superb ? 0.7 : 1)) * (superb ? 0.3 : 0.1);
      const color = superb && i % 3 === 0 ? PAL.cream : i % 2 ? PAL.amber : PAL.red;
      drawBeam(g, x, 14 * U, sway - fan, h * 0.98, (superb ? 95 : 70) * U, color, alpha);
    }
  }

  private drawCrowd(now: number): void {
    const { run, U, hot, superb } = this;
    if (!run.room || run.early || this.dead) return;
    for (let row = run.grade === GRADE_C ? 1 : 4; row >= 0; row--) {
      const size = 0.62 + (4 - row) * 0.13;
      const jump =
        motionFlag.reduced || !hot
          ? 0
          : Math.abs(Math.sin(now * (superb ? 6 : 4) + row * 0.7)) * (superb ? 17 : 7) * U;
      const raised = (superb ? 26 : hot ? 8 : 0) * U;
      const x = this.w / 2 - 850 * U * size + (((row * 337) % 200) - 100) * U;
      drawCrowdRow(this.g, row % 4, x, this.h - (row * 26 + 58) * U - jump - raised, U * size);
    }
  }

  private drawSign(now: number): void {
    const { g, U } = this;
    const sign = this.sign(this.letter);
    const { x, y } = this.box(this.letter);
    const full = Math.floor(this.w * 0.36);
    for (const at of [0.25, 0.6]) strokeLine(g, [x + full * at, -20], [x + full * at, y + 10], CABLE, 4 * U);
    g.save();
    if (this.zoom > 1.004) {
      const midX = x + full * 0.4;
      const midY = this.h * 0.095 + Math.floor(this.h * 0.47) * 0.5;
      g.translate(midX, midY);
      g.scale(this.zoom, this.zoom);
      g.translate(-midX, -midY);
    }
    sign.draw(g, x, y, this.lampRule(sign, now));
    g.restore();
    if (this.superb && this.burst > 0.12 && !motionFlag.reduced) {
      for (let i = 0; i < 3; i++) {
        const lamp = sign.lamps[Math.floor(Math.random() * sign.lamps.length)];
        this.effects.ember(x + lamp.x, y + lamp.y, U);
      }
    }
  }

  // How bright each lamp is right now
  private lampRule(sign: LampSign, now: number): (lamp: Lamp) => number {
    const { level, burst, superb, U } = this;
    const still = motionFlag.reduced;
    if (this.phase === 'partial') {
      const lit = (this.run.total ? this.run.judged / this.run.total : 0) * sign.width;
      return (lamp) => (lamp.x <= lit ? level * (0.85 + 0.15 * lamp.jitter) * 1.2 : 0.13);
    }
    if (this.dead) {
      return ({ jitter }) => {
        if (jitter <= 0.93) return level * jitter;
        return still || Math.sin(now * (3 + jitter * 4) + jitter * 999) > -0.2 ? 0.62 : 0.1;
      };
    }
    return ({ x, y, jitter }) => {
      let a = level * (0.85 + 0.15 * jitter);
      if (still) return a;
      a += 0.14 * Math.sin(now * 2.4 - y * 0.02 + x * 0.01);
      if (!superb) return a;
      const sweep = ((x + y) / (90 * U) - now * 3) % 4;
      if ((sweep < 0 ? sweep + 4 : sweep) < 0.7) a += 0.5;
      return burst > 0.3 && Math.sin(now * 9 + jitter * 999) > 0.5 ? a * 0.5 : a;
    };
  }
}
