// The room behind the catwalk, on its own canvas underneath, so nothing in it can ever cover a note.
// Your combo is the room: this draws it, moves between rooms and fires the pyro. StageEngine decides when.
import { LOOKS } from '../../theme/tokens';
import { fontsLoaded, fontsReady } from '../../theme/fonts';
import { motionFlag } from '../../theme/useReducedMotion';
import { context2d, makeCanvas } from '../../parts/sprites';
import { drawBand, paintBand } from './band';
import { drawBeams, warmLights } from './beams';
import { drawCrowd, drawPhones, paintCrowdStrip, STRIP_COUNT, STRIP_HEIGHT, STRIP_WIDTH } from './crowd';
import { Pyro } from './pyro';
import { floorY, houseGeometry, paintRoom, ROOMS, type HouseGeometry, type Scene, type Tier } from './venues';

export type { Tier } from './venues';

export interface HouseFrame {
  dt: number; // seconds since the last call. Call every frame: the house skips its own drawing when frames slip.
  now: number; // seconds, any clock that keeps going. Sways and sweeps only.
  combo: number;
  fever: number; // 0 to 1
  energy: number; // 0 to 1, how much is being played
  bump: number; // 1 on the beat, dying away
  beat: number; // how far through the current beat, 0 to about 1
  dip: number; // 1 when a combo is lost, dying away
  loud: number; // 0 to 1. Lifts the calm cover, for a venue sign. A change of room lifts it by itself.
  lights: number; // settings.houseLights
  row?: number; // keyboard row of the last hit. Moves the accent gel along the roof.
}

const BLACK = '#0a0605';
const MAX_PIXELS = 1.5e6;
const MAX_STRIP = 1900; // px
const TIERS: readonly Tier[] = [0, 1, 2, 3];
const CHANGE_SECONDS = 1.15;
const CHANGE_SECONDS_STILL = 0.4;
const CALM = [0.05, 0.18, 0.34, 0.34]; // the cover over the room while you play, by tier

// Frames over this long count as slipped. The average of that turns the savings on and off.
const SLIPPED = 0.024;
const LOW_ON = 0.7;
const LOW_OFF = 0.25;

function easeInOut(k: number): number {
  return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
}

const flareSprite = (() => {
  const canvas = makeCanvas(4, 256);
  const g = context2d(canvas);
  const gradient = g.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#ffd79a');
  gradient.addColorStop(1, '#ffb23e00');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 4, 256);
  return canvas;
})();

// ── what has been painted ──
// The last set of each is kept when the stage closes, so Encore and the results screen do not paint it again.

interface RoomSet {
  G: HouseGeometry;
  rows: 3 | 4;
  scale: number;
  look: number;
  lettered: boolean; // painted with the real fonts
  rooms: Array<HTMLCanvasElement | undefined>;
}

interface Sprites {
  scale: number; // pixels per unit
  canvases: HTMLCanvasElement[];
}

let lastRooms: RoomSet | null = null;
let lastCrowd: Sprites | null = null;
let lastBand: (Sprites & { lettered: boolean }) | null = null;
let lettered = false;
void fontsLoaded().then(() => (lettered = true));

function roomSet(w: number, h: number, rows: 3 | 4, scale: number, look: number): RoomSet {
  const l = lastRooms;
  if (
    l &&
    l.G.W === w &&
    l.G.H === h &&
    l.rows === rows &&
    l.scale === scale &&
    l.look === look &&
    l.lettered === lettered
  )
    return l;
  return (lastRooms = { G: houseGeometry(w, h, rows), rows, scale, look, lettered, rooms: [] });
}

function room(set: RoomSet, tier: Tier): HTMLCanvasElement {
  return (set.rooms[tier] ??= paintRoom(tier, set.G, set.scale, set.look));
}

function crowdSet(scale: number): Sprites {
  if (lastCrowd?.scale !== scale) lastCrowd = { scale, canvases: [] };
  return lastCrowd;
}

function strip(set: Sprites, row: number): HTMLCanvasElement {
  return (set.canvases[row] ??= paintCrowdStrip(row, set.scale));
}

function bandSet(scale: number): Sprites {
  if (lastBand?.scale !== scale || lastBand.lettered !== lettered)
    lastBand = { scale, lettered, canvases: paintBand(scale) };
  return lastBand;
}

function houseScale(w: number, h: number, dpr: number): number {
  return Math.min(dpr, Math.sqrt(MAX_PIXELS / (w * h)));
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export class House {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly pyrotechnics = new Pyro();

  private w = 0;
  private h = 0;
  private scale = 1;
  private rows: 3 | 4 = 3;
  private look: number | null = null;

  // New pictures replace the old ones only when they are ready
  private rooms: RoomSet | null = null;
  private oldRooms: RoomSet | null = null;
  private crowd: Sprites | null = null;
  private band: Sprites | null = null;
  private job = 0;
  private painting: Promise<void> = Promise.resolve();

  private flare = 0;
  private lights = -1;
  private slipping = 0;
  private skipped = false;
  private readonly scene: Scene = {
    G: houseGeometry(1280, 720, 3),
    look: LOOKS[0],
    tier: 0,
    previous: 0,
    up: true,
    change: 0,
    arrived: 1,
    still: false,
    low: false,
    now: 0,
    beat: 0,
    bump: 0,
    energy: 0,
    fever: 0,
    combo: 0,
    dip: 0,
    row: 0,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = context2d(canvas, { alpha: false });
  }

  // Window size in CSS pixels. The house keeps to about 1.5 megapixels whatever the dpr.
  resize(w: number, h: number, dpr: number): void {
    if (w < 1 || h < 1) return;
    this.w = w;
    this.h = h;
    this.scale = houseScale(w, h, dpr);
    this.canvas.width = Math.max(1, Math.floor(w * this.scale));
    this.canvas.height = Math.max(1, Math.floor(h * this.scale));
    this.scene.G = houseGeometry(w, h, this.rows);
    this.skipped = true; // the canvas is blank now, so the next frame must draw
    void this.paint();
  }

  // Paints the rooms in this song's colours, one per task, the current one first. Resolves when all is ready to play.
  // rows is 4 for built-in songs, whose number row raises the stage lip.
  setSong(look: number, rows: 3 | 4 = 3): Promise<void> {
    this.look = look;
    this.rows = rows;
    this.scene.look = LOOKS[look];
    if (this.w) this.scene.G = houseGeometry(this.w, this.h, rows);
    return this.paint();
  }

  // A new run: back in the rehearsal room at once, with nothing in the air
  reset(): void {
    this.scene.tier = this.scene.previous = 0;
    this.scene.change = this.flare = 0;
    this.pyrotechnics.clear();
  }

  // Start moving to another room. The pyro for the arena is the caller's, like the other two.
  setTier(tier: Tier, up: boolean): void {
    const { scene } = this;
    if (tier === scene.tier) return;
    scene.previous = scene.tier;
    scene.tier = tier;
    scene.up = up;
    scene.change = 1;
    if (up) this.flare = 1;
  }

  pyro(power: number): void {
    this.pyrotechnics.fire(power);
  }

  frame(s: HouseFrame): void {
    this.step(s);
    if (s.lights !== this.lights) {
      this.lights = s.lights;
      this.canvas.style.opacity = String(s.lights);
    }
    this.skipped = this.scene.low && !this.skipped;
    if (!this.skipped && this.rooms) this.draw(s.loud);
  }

  dispose(): void {
    this.job++;
    this.painting = Promise.resolve();
    this.rooms = this.oldRooms = this.crowd = this.band = null;
    this.look = null;
    this.pyrotechnics.clear();
    this.canvas.width = this.canvas.height = 1;
  }

  // ── painting ahead ──

  private paint(): Promise<void> {
    const job = ++this.job;
    this.painting = this.w && this.look !== null ? this.paintAll(job, this.look) : Promise.resolve();
    return this.painting;
  }

  private async paintAll(job: number, look: number): Promise<void> {
    await fontsReady();
    if (job !== this.job) return this.painting; // a newer job has taken over: wait for that
    // The posters, the exit sign and the kick drum carry words. If the fonts are late, paint again when they come.
    if (!lettered) void fontsLoaded().then(() => (job === this.job ? this.paint() : undefined));

    const { U } = this.scene.G;
    const next = roomSet(this.w, this.h, this.rows, this.scale, look);
    if (next !== this.rooms) {
      if (this.rooms && TIERS.every((t) => this.rooms?.rooms[t])) this.oldRooms = this.rooms;
      this.rooms = next;
    }
    const crowd = crowdSet(Math.min(this.scale * U, MAX_STRIP / STRIP_WIDTH));
    this.crowd ??= crowd;

    // Browsers put off painting a canvas until it is first used. Use each one now, while the picture is covered.
    const scratch = context2d(makeCanvas(256, 256));
    const settle = (sprite: HTMLCanvasElement) => scratch.drawImage(sprite, 0, 0, 1, 1);

    const { tier } = this.scene;
    const work: Array<() => void> = [
      ...[tier, ...TIERS.filter((t) => t !== tier)].filter((t) => !next.rooms[t]).map((t) => () => settle(room(next, t))),
      ...Array.from({ length: STRIP_COUNT }, (_, row) => row)
        .filter((row) => !crowd.canvases[row])
        .map((row) => () => settle(strip(crowd, row))),
      () => {
        this.band = bandSet(this.scale * U);
        this.band.canvases.forEach(settle);
      },
      () => {
        warmLights(look);
        settle(flareSprite);
      },
    ];
    for (const paintOne of work) {
      paintOne();
      await nextTask();
      if (job !== this.job) return this.painting;
    }
    this.crowd = crowd;
    this.oldRooms = null;
  }

  private roomPicture(tier: Tier): HTMLCanvasElement | undefined {
    return this.rooms?.rooms[tier] ?? this.oldRooms?.rooms[tier];
  }

  // ── one frame ──

  private step(s: HouseFrame): void {
    const { scene } = this;
    const { dt } = s;
    const still = motionFlag.reduced;
    this.slipping += ((dt > SLIPPED ? 1 : 0) - this.slipping) * 0.03;
    scene.low = this.slipping > (scene.low ? LOW_OFF : LOW_ON);
    this.flare *= Math.exp(-dt * 1.5);
    scene.change = Math.max(0, scene.change - dt / (still ? CHANGE_SECONDS_STILL : CHANGE_SECONDS));
    scene.arrived = easeInOut(1 - scene.change);
    scene.still = still;
    scene.now = s.now;
    scene.beat = s.beat;
    scene.bump = s.bump;
    scene.energy = s.energy;
    scene.fever = s.fever;
    scene.combo = s.combo;
    scene.dip = s.dip;
    scene.row = s.row ?? 0;
    this.pyrotechnics.step(dt, s.combo >= 100);
  }

  private draw(loud: number): void {
    const { g, scene } = this;
    const { G } = scene;
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    this.drawRooms();
    if (this.band) drawBand(g, scene, this.band.canvases);
    drawBeams(g, scene);
    if (this.crowd) drawCrowd(g, scene, this.crowd.canvases);
    if (scene.tier || scene.change > 0) drawPhones(g, scene);

    // It arrives loud and then settles: the cover lifts only for the moment itself
    const calm = CALM[scene.tier] * (1 - Math.min(1, Math.max(scene.change, this.flare, loud)));
    if (calm > 0.01) this.veil(BLACK, calm);
    this.pyrotechnics.draw(g, G);
    if (this.flare > 0.02) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = this.flare * (scene.still ? 0.2 : 0.55);
      g.drawImage(flareSprite, 0, 0, G.W, G.edge);
      g.globalCompositeOperation = 'source-over';
    }
    if (scene.dip > 0.05) this.veil('#060404', scene.dip * 0.5);
    g.globalAlpha = 1;
  }

  // Going up, the old walls fly out past you. Coming down, the smaller room closes in.
  private drawRooms(): void {
    const { scene } = this;
    const { arrived: k, still } = scene;
    if (scene.change <= 0) {
      this.drawPicture(scene.tier, still ? 1 : 1 + scene.bump * 0.006 * scene.tier, 1);
    } else if (scene.up) {
      this.drawPicture(scene.tier, 1, 1);
      if (k < 1) this.drawPicture(scene.previous, still ? 1 : 1 + k * 1.5, 1 - k);
    } else {
      this.drawPicture(scene.previous, 1, 1);
      this.drawPicture(scene.tier, still ? 1 : 1.5 - 0.5 * k, k);
    }
    this.g.globalAlpha = 1;
  }

  // Scaled about the middle of the current room's back wall
  private drawPicture(tier: Tier, size: number, alpha: number): void {
    const { g, scene } = this;
    const { W, H, cx } = scene.G;
    const picture = this.roomPicture(tier);
    g.globalAlpha = alpha;
    if (!picture) {
      g.fillStyle = BLACK;
      g.fillRect(0, 0, W, H);
      return;
    }
    const y = floorY(scene.G, 1 / ROOMS[scene.tier].depth);
    g.drawImage(picture, cx - cx * size, y - y * size, W * size, H * size);
  }

  private veil(color: string, alpha: number): void {
    const { g } = this;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(0, 0, this.scene.G.W, this.scene.G.edge);
  }
}

// ── for the screen behind the grade ──

// The room as an empty house, in the colours of the last song played. Painted on first use if the stage has not.
export function drawRoom(g: CanvasRenderingContext2D, tier: number, w: number, h: number): void {
  let set = lastRooms;
  if (!set || set.G.W !== w || set.G.H !== h || set.lettered !== lettered)
    set = roomSet(w, h, set?.rows ?? 3, houseScale(w, h, g.canvas.width / w), set?.look ?? 0);
  g.drawImage(room(set, Math.max(0, Math.min(3, Math.floor(tier))) as Tier), 0, 0, w, h);
}

// One strip of crowd, 1700 by 230 units, 42 people. (x, y) is its top left corner and scale is pixels per unit (U times a size).
// row 0 to 7: 0 and 1 are the dark heads nearest the stage, 6 and 7 the hazy ones at the back.
export function drawCrowdRow(g: CanvasRenderingContext2D, row: number, x: number, y: number, scale: number): void {
  const picture = strip(lastCrowd ?? crowdSet(MAX_STRIP / STRIP_WIDTH), row % STRIP_COUNT);
  g.drawImage(picture, x, y, STRIP_WIDTH * scale, STRIP_HEIGHT * scale);
}
