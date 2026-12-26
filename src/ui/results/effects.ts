// Flame jets, confetti and falling sparks for a good grade. Positions are shares of the window unless they say px.
import { SPR, seededRandom } from '../parts/sprites';
import { PAL } from '../theme/tokens';

const MAX_PUFFS = 320;
const CONFETTI = [PAL.amber, PAL.cream, PAL.red, PAL.teal];
const S_JETS = [[0.03, 0], [0.47, 0.1], [0.545, 0.2], [0.985, 0.3]] as const; // [x, delay]
const A_JETS = [[0.03, 0], [0.5, 0.12]] as const;
const JET_Y = 0.93;

interface Jet {
  x: number;
  wait: number;
  left: number; // seconds of flame to go
  owed: number; // puffs due but not yet let out
}

interface Puff {
  x: number;
  height: number;
  rise: number;
  drift: number;
  life: number;
  size: number;
  spark: boolean;
}

interface Paper {
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  color: string;
}

interface Ember {
  x: number; // px
  y: number;
  vx: number;
  vy: number;
  life: number;
}

const random = seededRandom(Math.floor(Math.random() * 1e6) + 1);
const around = (spread: number) => (random() - 0.5) * spread;

function removeDead<T>(list: T[], keep: (item: T) => boolean): void {
  for (let i = list.length - 1; i >= 0; i--) {
    if (keep(list[i])) continue;
    list[i] = list[list.length - 1];
    list.pop();
  }
}

export class Effects {
  private readonly jets: Jet[] = [];
  private readonly puffs: Puff[] = [];
  private readonly paper: Paper[] = [];
  private readonly embers: Ember[] = [];

  party(superb: boolean): void {
    for (const [x, wait] of superb ? S_JETS : A_JETS) this.jets.push({ x, wait, left: superb ? 1.2 : 0.6, owed: 0 });
    for (let i = 0; i < (superb ? 190 : 90); i++) {
      this.paper.push({
        x: random(),
        y: -random() * 0.9,
        vx: around(0.05),
        vy: 0.12 + random() * 0.16,
        turn: random() * 6,
        spin: around(9),
        color: CONFETTI[i % 4],
      });
    }
  }

  clear(): void {
    this.jets.length = this.puffs.length = this.paper.length = this.embers.length = 0;
  }

  // A spark falling from a lamp, in px
  ember(x: number, y: number, U: number): void {
    this.embers.push({ x, y, vx: around(120 * U), vy: -random() * 60 * U, life: 1 });
  }

  step(dt: number, U: number): void {
    const decay = (rate: number) => Math.exp(-dt * rate);
    for (const jet of this.jets) this.stepJet(jet, dt);
    removeDead(this.jets, (jet) => jet.left > 0);
    for (const p of this.puffs) {
      p.life -= dt * (p.spark ? 0.9 : 1.7);
      p.height += p.rise * dt;
      p.rise *= decay(p.spark ? 1 : 2.3);
      if (p.spark) p.rise -= 9 * dt;
      p.x += p.drift * dt * (p.spark ? 2.5 : 1);
    }
    removeDead(this.puffs, (p) => p.life > 0);
    for (const e of this.embers) {
      e.life -= dt * 0.85;
      e.vy += 420 * U * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
    }
    removeDead(this.embers, (e) => e.life > 0);
    for (const c of this.paper) {
      c.y += c.vy * dt;
      c.x += c.vx * dt + Math.sin(c.turn) * 0.0006;
      c.turn += c.spin * dt;
      if (c.y > 1.05) c.y = -0.05; // it keeps falling as long as you stay
    }
  }

  private stepJet(jet: Jet, dt: number): void {
    jet.wait -= dt;
    if (jet.wait > 0) return;
    jet.left -= dt;
    jet.owed += dt * 85;
    while (jet.owed > 1 && this.puffs.length < MAX_PUFFS) {
      jet.owed--;
      this.puffs.push({
        x: jet.x + around(0.008),
        height: 0,
        rise: 10 + random() * 4,
        drift: around(0.02),
        life: 1,
        size: 1 + random() * 0.4,
        spark: random() < 0.25,
      });
    }
  }

  drawEmbers(g: CanvasRenderingContext2D, U: number): void {
    if (!this.embers.length) return;
    g.globalCompositeOperation = 'lighter';
    for (const e of this.embers) {
      g.globalAlpha = Math.max(0, e.life);
      g.fillStyle = e.life > 0.6 ? '#fff0c4' : '#ff9a3a';
      g.fillRect(e.x, e.y, 2.2 * U, Math.max(3, e.vy * 0.028));
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  drawFire(g: CanvasRenderingContext2D, w: number, h: number, U: number): void {
    if (!this.puffs.length) return;
    const near = 1.15; // the jets stand a little in front of the stage
    const size = 84 * U * near;
    g.globalCompositeOperation = 'lighter';
    for (const p of this.puffs) {
      const x = p.x * w;
      const y = JET_Y * h - p.height * size * 0.62;
      if (p.spark) {
        g.globalAlpha = Math.min(1, p.life * 1.6);
        g.fillStyle = p.life > 0.5 ? '#ffe9c2' : '#ff8a2a';
        g.fillRect(x, y, 2.4 * U * near + 1, (3 + Math.abs(p.rise) * 0.9) * U * near);
        continue;
      }
      const age = 1 - p.life;
      const width = size * (0.15 + 0.55 * age) * p.size;
      const height = Math.max(1, size * (0.5 + p.rise * 0.075) * p.size);
      const sway = Math.sin(p.height * 1.9 + p.size * 40 + p.life * 7) * size * 0.16 * age;
      g.globalAlpha = Math.min(0.42, p.life * 0.7);
      g.drawImage(SPR.flame, x + sway - width / 2, y - height, width, height * 1.3);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  drawPaper(g: CanvasRenderingContext2D, w: number, h: number, U: number): void {
    for (const c of this.paper) {
      g.fillStyle = c.color;
      g.fillRect(c.x * w, c.y * h, 7 * U, (1.5 + Math.abs(Math.cos(c.turn)) * 5) * U);
    }
  }
}
