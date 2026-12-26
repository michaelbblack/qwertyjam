// Flame jets on both sides of the catwalk, their sparks, and confetti. None of it with reduced motion.
import { PAL } from '../../theme/tokens';
import { SPR } from '../../parts/sprites';
import { motionFlag } from '../../theme/useReducedMotion';
import { floorY, type HouseGeometry } from './venues';

type Context = CanvasRenderingContext2D;

interface Jet {
  x: number; // lanes from the centre
  near: number; // 1 at the lip, smaller further back
  life: number; // seconds of fuel
  wait: number;
  lean: number;
  owed: number; // puffs due, carried between frames
}

interface Puff {
  x: number;
  near: number;
  height: number;
  rise: number;
  drift: number;
  life: number; // 1 to 0
  size: number;
  spark: boolean;
}

interface Scrap {
  x: number; // fraction of the window
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  color: string;
}

const MAX_PUFFS = 320;
const MAX_RAIN = 46;
const BURST_SCRAPS = 110;
const PUFFS_PER_SECOND = 85;
const JETS_AT = [0.46, 0.6, 0.82];
const SCRAP_COLORS = [PAL.amber, PAL.cream, PAL.red, PAL.teal];

function removeAt<T>(list: T[], i: number): void {
  list[i] = list[list.length - 1];
  list.pop();
}

export class Pyro {
  private readonly jets: Jet[] = [];
  private readonly puffs: Puff[] = [];
  private readonly scraps: Scrap[] = [];

  // Three jets a side, front to back, and a drop of confetti. Power 1 burns for about half a second.
  fire(power: number): void {
    if (motionFlag.reduced) return;
    for (let side = -1; side < 2; side += 2)
      JETS_AT.forEach((near, i) =>
        this.jets.push({
          x: side * (6.7 + (1 - near) * 1.6),
          near,
          life: 0.55 * power,
          wait: i * 0.07,
          lean: -side * 0.06,
          owed: 0,
        }),
      );
    for (let i = 0; i < BURST_SCRAPS; i++)
      this.scraps.push({
        x: Math.random(),
        y: -Math.random() * 0.6,
        vx: (Math.random() - 0.5) * 0.05,
        vy: 0.12 + Math.random() * 0.16,
        turn: Math.random() * 6,
        spin: (Math.random() - 0.5) * 9,
        color: SCRAP_COLORS[i % 4],
      });
  }

  clear(): void {
    this.jets.length = this.puffs.length = this.scraps.length = 0;
  }

  // rain: the encore's light confetti, over the outer fifths of the picture only
  step(dt: number, rain: boolean): void {
    if (motionFlag.reduced) {
      this.clear();
      return;
    }
    this.stepJets(dt);
    this.stepPuffs(dt);
    this.stepScraps(dt);
    if (rain && this.scraps.length < MAX_RAIN && Math.random() < dt * 12) this.dropScrap();
  }

  private stepJets(dt: number): void {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const jet = this.jets[i];
      if ((jet.wait -= dt) > 0) continue;
      jet.life -= dt;
      jet.owed += dt * PUFFS_PER_SECOND;
      while (jet.owed > 1 && this.puffs.length < MAX_PUFFS) {
        jet.owed--;
        this.puffs.push({
          x: jet.x + (Math.random() - 0.5) * 0.14,
          near: jet.near,
          height: Math.random() * 0.3,
          rise: 9.5 + Math.random() * 4.5,
          drift: jet.lean * 8 + (Math.random() - 0.5) * 0.9,
          life: 1,
          size: 0.9 + Math.random() * 0.5,
          spark: Math.random() < 0.34,
        });
      }
      if (jet.life <= 0) removeAt(this.jets, i);
    }
  }

  private stepPuffs(dt: number): void {
    const flameDrag = Math.exp(-dt * 2.6);
    const sparkDrag = Math.exp(-dt * 1.1);
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life -= dt * (p.spark ? 0.95 : 1.9);
      p.height += p.rise * dt;
      p.rise *= p.spark ? sparkDrag : flameDrag;
      if (p.spark) p.rise -= 9 * dt;
      p.x += p.drift * dt * (p.spark ? 2.4 : 1);
      if (p.life <= 0) removeAt(this.puffs, i);
    }
  }

  private stepScraps(dt: number): void {
    for (let i = this.scraps.length - 1; i >= 0; i--) {
      const c = this.scraps[i];
      c.y += c.vy * dt;
      c.x += c.vx * dt + Math.sin(c.turn) * 0.0006;
      c.turn += c.spin * dt;
      if (c.y >= 1.05) removeAt(this.scraps, i);
    }
  }

  private dropScrap(): void {
    this.scraps.push({
      x: Math.random() < 0.5 ? Math.random() * 0.2 : 0.8 + Math.random() * 0.2,
      y: -0.03,
      vx: (Math.random() - 0.5) * 0.05,
      vy: 0.09 + Math.random() * 0.1,
      turn: 0,
      spin: (Math.random() - 0.5) * 8,
      color: SCRAP_COLORS[Math.floor(Math.random() * 3)],
    });
  }

  draw(g: Context, G: HouseGeometry): void {
    if (this.jets.length || this.puffs.length) this.drawFire(g, G);
    if (!this.scraps.length) return;
    g.globalAlpha = 0.95;
    for (const c of this.scraps) {
      g.fillStyle = c.color;
      g.fillRect(c.x * G.W, c.y * G.H, 7 * G.U, (1.5 + Math.abs(Math.cos(c.turn)) * 4) * G.U);
    }
    g.globalAlpha = 1;
  }

  // Narrow jets. Flame licks stretch along their speed; sparks arc out of the top and fall.
  private drawFire(g: Context, G: HouseGeometry): void {
    g.globalCompositeOperation = 'lighter';
    for (const p of this.puffs) {
      const lane = G.lane * p.near;
      const x = G.cx + p.x * lane;
      const y = floorY(G, p.near) - p.height * lane * 0.62;
      if (p.spark) {
        g.globalAlpha = Math.min(1, p.life * 1.6);
        g.fillStyle = p.life > 0.5 ? '#ffe9c2' : '#ff8a2a';
        g.fillRect(x, y, 2.4 * G.U * p.near + 1, (3 + Math.abs(p.rise) * 0.9) * G.U * p.near);
        continue;
      }
      const age = 1 - p.life;
      const w = lane * (0.15 + 0.55 * age) * p.size;
      const h = lane * (0.5 + p.rise * 0.075) * p.size;
      const lick = Math.sin(p.height * 1.9 + p.size * 40 + p.life * 7) * lane * 0.16 * age;
      g.globalAlpha = Math.min(0.42, p.life * 0.7);
      g.drawImage(SPR.flame, x + lick - w / 2, y - h, w, h * 1.3);
    }
    g.globalAlpha = 0.7;
    for (const jet of this.jets) {
      if (jet.wait > 0) continue;
      const lane = G.lane * jet.near;
      const r = lane * 2.2;
      g.drawImage(SPR.bulb, G.cx + jet.x * lane - r, floorY(G, jet.near) - r * 1.2, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}
