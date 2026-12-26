// Runs the show: one animation loop that reads the timing engine's clock, listens to the controller's events and
// paints two canvases. The house (room, crowd, beams) is underneath; everything you read is on the front one, so
// nothing decorative can ever be painted over a note. It adds no rule of its own: grades, score and misses all come
// from the controller. It outlives a run, so it resets itself on the controller's events.
import { useGameStore } from '../../game/store';
import {
  BAND_LEAD_IN_SEC, bandEntryPoint, type GameController, type GameEvent, type GameState, type NoteHitEvent,
} from '../../game/GameController';
import type { GameSettings } from '../../game/settings';
import type { ScoreState } from '../../engine/ScoreEngine';
import type { ScheduledNote } from '../../engine/TimingEngine';
import { baseKey, codeToKey } from '../../data/keymap';
import { songTimingBpm, type Song } from '../../data/songs/types';
import { cues } from '../sound/cues';
import { fontsLoaded, fontsReady } from '../theme/fonts';
import { lookFor, type RowIndex } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { context2d } from '../parts/sprites';
import { drawCatwalk, paintFloor } from './catwalk';
import { GOOD_SEC, makeGeometry, WINDOW_SEC, type RowCount } from './geometry';
import { House, type Tier } from './house/House';
import { Hud } from './hud';
import { KeyboardView } from './keyboard';
import { drawNotes } from './notes';
import { drawRail, drawSign, SIGN_SEC } from './rail';
import {
  buildNotes, clearKey, createState, emptyRun, ENCORE_COMBO, FEVER_COMBO, isHold, isJudged, ROOMS, SOLD_OUT_COMBO, sweep,
  tierOf, type GridLine, type StageKey, type StageNote, type StageState, type StampKind,
} from './stageState';

const LEAD_IN_BEATS = 4; // TimingEngine's own lead-in, without a band
const NEAR_SEC = 0.5; // a wrong key only matters when a note is this close
const EMPTYING_SEC = 2.4; // at most one room is lost in this time
const NOTICE_SEC = 2.6;
const MAX_TICKS = 14;
const MAX_STEP_SEC = 0.05; // animation never jumps further than this, however late a frame is
const MAX_FRONT_PIXELS = 8.4e6;
const RESIZE_MS = 120;
const DIM = '#070505'; // over everything while on hold

// A key press waiting to hear whether the controller matched it to a note
interface PendingPress {
  key: StageKey;
  shift: boolean;
  time: number;
}

export interface StageHost {
  house: HTMLCanvasElement;
  front: HTMLCanvasElement;
  controller: GameController;
  partName: (song: Song) => string | undefined;
  settings: () => GameSettings; // read every frame, so changes made on hold show at once
}

export class StageEngine {
  private readonly controller: GameController;
  private readonly settings: () => GameSettings;
  private readonly partName: StageHost['partName'];
  private readonly front: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly house: House;
  private readonly keyboard = new KeyboardView();
  private readonly hud = new Hud();
  private readonly state: StageState;
  private floor: HTMLCanvasElement | null = null;

  private schedule: ScheduledNote[] | null = null; // the array the notes were built from
  private presses: PendingPress[] = [];
  private beatAt: number | null = null; // time of the last beat line crossed
  private roomLostAt = 0;
  private lastRow: RowIndex = 0; // of the last hit

  private raf = 0;
  private lastFrame = 0;

  private resizeTimer = 0;
  private disposed = false;
  private readonly unsubscribe: () => void;

  constructor(host: StageHost) {
    this.controller = host.controller;
    this.settings = host.settings;
    this.partName = host.partName;
    this.front = host.front;
    this.g = context2d(host.front);
    this.house = new House(host.house);
    this.state = createState(makeGeometry(window.innerWidth, window.innerHeight, 3));

    this.unsubscribe = this.controller.on(this.onEvent);
    window.addEventListener('resize', this.onResize);
    void this.open();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.resizeTimer);
    this.unsubscribe();
    window.removeEventListener('resize', this.onResize);
    this.house.dispose();
    this.front.width = this.front.height = 1;
    this.floor = null;
  }

  // Canvas text needs its faces, so nothing is baked before they are there (or two seconds have passed)
  private async open(): Promise<void> {
    void fontsLoaded().then(() => {
      if (this.floor && !this.disposed) this.bake(); // they came late: paint again with the right faces
    });
    await fontsReady();
    if (this.disposed) return;
    this.state.windowSec = WINDOW_SEC / this.settings().scrollSpeed;
    this.layout(this.state.geo.rows);
    // The countdown has usually started before this screen was mounted
    const now = this.controller.getState();
    if (now === 'countdown' || now === 'playing' || now === 'paused') {
      this.begin();
      // The "3" was called before this stage was mounted
      if (now === 'countdown') this.state.digit = useGameStore.getState().countdownValue ?? 0;
      this.state.running = now === 'playing';
      this.state.paused = now === 'paused';
    }
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* Size and baked pictures */

  private readonly onResize = (): void => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.layout(this.state.geo.rows), RESIZE_MS);
  };

  private layout(rows: RowCount): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const s = this.state;
    s.geo = makeGeometry(w, h, rows);
    s.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_FRONT_PIXELS / (w * h)));
    this.front.width = w * s.dpr;
    this.front.height = h * s.dpr;
    this.house.resize(w, h, s.dpr); // it caps its own size
    s.activeKeys = [...s.keys.values()].filter((k) => rows === 4 || k.row < 3);
    this.bake();
  }

  private bake(): void {
    this.floor = paintFloor(this.state.geo, this.state.dpr, this.state.windowSec);
    this.keyboard.bake(this.state);
    this.hud.reset();
  }

  /* Runs */

  // Forget the old run. The picture is covered whenever this happens.
  private reset(): void {
    this.schedule = null;
    this.presses = [];
    this.beatAt = null;
    this.roomLostAt = 0;
    Object.assign(this.state, emptyRun());
    for (const k of this.state.keys.values()) clearKey(k);
    this.house.reset();
    this.hud.reset();
  }

  // Take up the run the controller has loaded. Calling it again for the same run does nothing.
  private begin(): void {
    const song = this.controller.getCurrentSong();
    const { timingEngine } = this.controller;
    if (!song || this.schedule === timingEngine.noteSchedule) return;
    this.reset();
    const s = this.state;
    const layer = this.controller.getCurrentLayer();
    const speed = timingEngine.speedMultiplier;
    s.song = song;
    s.partName = this.partName(song) ?? song.layers[layer].name;
    s.keymap = this.controller.getKeymap();
    s.secPerBeat = 60 / (song.bpm * speed);
    this.takeSchedule(song);
    s.t = song.band ? bandEntryPoint(song, layer) / speed - BAND_LEAD_IN_SEC : -timingEngine.beatToTime(LEAD_IN_BEATS);
    s.gridIndex = this.nextGridLine(s.t);
    s.look = lookFor(song);
    const rows = song.keymap ? 3 : 4;
    this.house.setSong(s.look, rows).catch((e) => console.error('Could not paint the rooms:', e));
    if (rows !== s.geo.rows) this.layout(rows);
    else this.keyboard.bake(s);
    this.adoptScore(this.controller.scoreEngine.getState());
  }

  // Read the notes and beat lines. setSpeed makes a new schedule array, so this can happen more than once per run.
  private takeSchedule(song: Song): void {
    const s = this.state;
    const { timingEngine } = this.controller;
    this.schedule = timingEngine.noteSchedule;
    s.notes = buildNotes(this.schedule, s.keys, (note) => this.controller.getKeyForNote(note));
    s.grid = buildGrid(song, timingEngine.speedMultiplier, timingEngine.getSongDuration());
    s.next = 0;
    s.holds = [];
  }

  // Joining a run already under way: show its score without celebrating it
  private adoptScore(score: ScoreState): void {
    const s = this.state;
    this.showScore(score);
    s.rolled = score.score;
    s.tier = tierOf(score.combo);
    if (s.tier > 0) this.house.setTier(s.tier, true);
  }

  private showScore(score: ScoreState): void {
    const s = this.state;
    s.score = score.score;
    s.combo = score.combo;
    s.multiplier = this.controller.scoreEngine.getComboMultiplierValue();
    s.judged = score.totalNotes;
    s.accuracy = score.accuracy;
  }

  private nextGridLine(t: number): number {
    const i = this.state.grid.findIndex((line) => line.time >= t);
    return i < 0 ? this.state.grid.length : i;
  }

  /* Events from the controller */

  private readonly onEvent = (event: GameEvent): void => {
    switch (event.type) {
      case 'stateChange':
        this.onState(event.data as GameState | `countdown:${number}`);
        break;
      case 'noteHit':
        this.onHit(event.data as NoteHitEvent);
        break;
      case 'noteMiss':
        this.onTimeout((event.data as { noteIndex: number }).noteIndex);
        break;
      case 'scoreUpdate':
        this.onScore(event.data as ScoreState);
        break;
    }
  };

  private onState(next: GameState | `countdown:${number}`): void {
    const s = this.state;
    if (next.startsWith('countdown')) {
      this.begin();
      const digit = Number(next.split(':')[1] ?? 0);
      if (digit) {
        s.digit = digit;
        s.countPulse = 1;
      }
      return;
    }
    switch (next) {
      case 'loading':
        this.reset();
        break;
      case 'playing':
        s.digit = 0;
        s.running = true;
        if (s.paused) this.comeBack();
        break;
      case 'paused':
        s.paused = true;
        s.running = false;
        this.releaseAll();
        cues.slam();
        break;
      case 'results':
        s.over = true;
        s.running = false;
        this.releaseAll();
        break;
      case 'idle': // abandoned. The last frame stays up until the picture is covered.
        s.running = false;
        s.digit = 0;
        break;
    }
  }

  private comeBack(): void {
    const s = this.state;
    s.paused = false;
    if (this.controller.runUpUntil === null) return;
    s.runUpBeat = 0;
    s.stamps = [];
    s.holds = [];
    s.judgement = null;
    s.lead = -1;
  }

  private onHit(hit: NoteHitEvent): void {
    const s = this.state;
    const note = s.notes[hit.noteIndex];
    if (!note) return;
    const id = baseKey(hit.key);
    const key = s.keys.get(id) ?? note.key;
    // The controller has answered for this press
    sweep(this.presses, (p) => p.key.id !== id);

    if (hit.grade === 'miss') {
      this.stamp(key, hit.deltaMs < 0 ? 'early' : 'late', null, Math.round(Math.abs(hit.deltaMs)));
      this.markWrong(key, 0.85);
      return;
    }

    key.hit = key.ring = 1;
    key.good = true;
    key.bad = false;
    key.cross = 0;
    key.hold = Math.max(0.09, Math.min(note.source.duration * 0.8, 6));
    if (key !== note.key) {
      // Matching is by pitch, so another key can play the note: light both
      note.key.ring = 0.6;
      note.key.hit = Math.max(note.key.hit, 0.6);
      note.key.good = true;
      note.key.bad = false;
    }
    if (isHold(note)) {
      note.hold = 'held';
      note.heldBy = key;
      s.holds.push(note);
    }
    s.energy = Math.min(1, s.energy + 0.3);
    this.lastRow = key.row;
    const late = hit.deltaMs >= 0;
    s.judgement = {
      grade: hit.grade,
      text: hit.grade.toUpperCase(),
      detail: hit.grade === 'perfect' ? '' : `${late ? 'LATE' : 'EARLY'} ${Math.round(Math.abs(hit.deltaMs))} ms`,
      lane: key.lane, life: 1, width: 0, detailWidth: 0,
    };
    s.ticks.push(hit.deltaMs / 1000);
    if (s.ticks.length > MAX_TICKS) s.ticks.shift();
    if (motionFlag.reduced) return;
    for (let i = hit.grade === 'perfect' ? 9 : 5; i > 0; i--) {
      s.sparks.push({
        lane: key.lane + (Math.random() - 0.5) * 0.7, y: 0,
        vx: (Math.random() - 0.5) * 2.4, vy: 0.5 + Math.random() * 2, life: 1, row: key.row,
      });
    }
  }

  private onTimeout(index: number): void {
    const note = this.state.notes[index];
    if (!note) return;
    this.stamp(note.key, 'miss', null, 0);
    this.markWrong(note.key, 0.85);
  }

  private onScore(score: ScoreState): void {
    const s = this.state;
    const before = s.combo;
    this.showScore(score);
    if (score.combo === 0) {
      this.loseCombo(before);
      return;
    }
    s.comboPop = 1;
    const tier = tierOf(score.combo);
    if (tier > s.tier) {
      s.tier = tier;
      this.house.setTier(tier, true);
      s.sign = { text: ROOMS[tier].sign, age: 0 };
      cues.cheer(Math.min(1, 0.4 + tier * 0.25));
      if (tier === 3) this.house.pyro(1);
    }
    const { combo } = score;
    if (combo === SOLD_OUT_COMBO || combo === ENCORE_COMBO || combo % 200 === 0) {
      s.sign = { text: combo === SOLD_OUT_COMBO ? 'SOLD OUT' : combo === ENCORE_COMBO ? 'ENCORE' : `${combo} STRAIGHT`, age: 0 };
      this.house.pyro(1.3);
      cues.cheer(1);
    }
  }

  private loseCombo(combo: number): void {
    const s = this.state;
    s.dip = 1;
    s.sign = null;
    if (combo < ROOMS[1].at) return;
    s.lost = { combo, life: 1 };
    this.roomLostAt = s.t;
    cues.drop();
    if (combo >= FEVER_COMBO) s.feverLost = 1.3;
  }

  /* The player's hands, passed on by GameScreen's key scope */

  press(e: KeyboardEvent): void {
    const s = this.state;
    if (e.key === 'Shift') {
      s.shiftDown = true;
      return;
    }
    const id = codeToKey(e.code);
    const key = id === null ? undefined : s.keys.get(id);
    if (!key || (key.row === 3 && s.geo.rows === 3) || key.down || s.paused || s.over) return;
    key.down = true;
    key.hit = 1;
    key.good = false;
    if (!s.running) return;
    const { timingEngine, inputOffsetMs } = this.controller;
    this.presses.push({ key, shift: e.shiftKey, time: timingEngine.getCurrentTime() - inputOffsetMs / 1000 });
  }

  release(e: KeyboardEvent): void {
    const s = this.state;
    if (e.key === 'Shift') {
      s.shiftDown = false;
      return;
    }
    const id = codeToKey(e.code);
    const key = id === null ? undefined : s.keys.get(id);
    if (!key) return;
    key.down = false;
    key.hold = 0;
    for (const n of s.holds) {
      if (n.heldBy !== key || n.hold !== 'held' || n.holdEnd - s.t <= 0.14) continue;
      n.hold = 'torn';
      n.tornAt = s.t;
      cues.rip();
    }
  }

  private releaseAll(): void {
    this.presses = [];
    this.state.shiftDown = false;
    for (const k of this.state.keys.values()) {
      k.down = false;
      k.hold = 0;
    }
  }

  // One line under the truss. Toast cards never appear while the catwalk is live.
  notice(text: string): void {
    this.state.notice = { text, life: NOTICE_SEC };
  }

  // A press no note answered to. If something was due, say which key it was; otherwise it is just playing along.
  private judgeStray({ key, shift, time }: PendingPress): void {
    const s = this.state;
    const { runUpUntil } = this.controller;
    if (runUpUntil !== null && time < runUpUntil + GOOD_SEC) return;
    const due = s.notes[s.next];
    if (!due || Math.abs(due.time - time) > NEAR_SEC) return;
    const kind: StampKind = due.key !== key || due.shift === shift ? 'wanted' : due.shift ? 'addShift' : 'noShift';
    this.stamp(key, kind, due, 0);
    this.markWrong(key, 0.6);
  }

  private stamp(key: StageKey, kind: StampKind, due: StageNote | null, ms: number): void {
    const full = due ? 0.8 : 0.85;
    const { stamps } = this.state;
    const old = stamps.findIndex((x) => x.key === key);
    const stamp = { key, kind, due, ms, life: full, full, width: 0 };
    if (old >= 0) stamps[old] = stamp;
    else stamps.push(stamp);
  }

  private markWrong(key: StageKey, seconds: number): void {
    key.cross = seconds;
    key.bad = true;
    key.good = false;
  }

  /* Frames */

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const real = Math.max(0, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const dt = Math.min(real, MAX_STEP_SEC);
    this.readClock();
    if (!this.state.paused) this.step(dt);
    this.scan();
    this.drawHouse(dt, now / 1000);
    this.drawFront();
  };

  // The timing engine owns the time. While it is stopped it says 0, so the last frame's time stands.
  private readClock(): void {
    const s = this.state;
    const { timingEngine, runUpUntil } = this.controller;
    const { scrollSpeed, keyHints } = this.settings();
    if (s.windowSec !== WINDOW_SEC / scrollSpeed) {
      s.windowSec = WINDOW_SEC / scrollSpeed;
      this.bake();
    }
    s.keyHints = keyHints;
    if (!s.song || !s.running || !timingEngine.isRunning()) return;
    if (this.schedule !== timingEngine.noteSchedule) this.takeSchedule(s.song);

    const t = timingEngine.getCurrentTime();
    if (t < s.t - 0.05) {
      s.gridIndex = this.nextGridLine(t); // went back for a run-up
      this.beatAt = null;
    }
    s.t = t;
    s.resumeAt = runUpUntil !== null && t < runUpUntil ? runUpUntil : null;
    if (s.resumeAt !== null) {
      const beat = Math.ceil((s.resumeAt - t) / s.secPerBeat);
      if (beat !== s.runUpBeat && beat > 0) {
        s.runUpBeat = beat;
        s.countPulse = 1;
        cues.stick(beat === 1);
      }
    } else {
      s.runUpBeat = 0;
    }

    while (s.gridIndex < s.grid.length && t >= s.grid[s.gridIndex].time) {
      this.beatAt = s.grid[s.gridIndex].time;
      s.bump = 1;
      s.gridIndex++;
    }
    while (s.next < s.notes.length && isJudged(s.notes[s.next])) s.next++;
    for (const p of this.presses) this.judgeStray(p);
    this.presses.length = 0;

    // The crowd drains one room at a time; it never vanishes on a single mistake
    if (s.tier > tierOf(s.combo) && t - this.roomLostAt > EMPTYING_SEC) {
      this.roomLostAt = t;
      s.tier = (s.tier - 1) as Tier;
      this.house.setTier(s.tier, false);
    }
  }

  private step(dt: number): void {
    const s = this.state;
    const decay = (rate: number) => Math.exp(-dt * rate);
    const hot = s.combo >= FEVER_COMBO;
    s.energy *= decay(1.6);
    s.bump *= decay(6);
    s.dip *= decay(3);
    s.countPulse *= decay(2.6);
    s.comboPop = s.comboPop > 0.02 ? s.comboPop * decay(9) : 0;
    s.fever += ((hot ? 1 : 0) - s.fever) * (1 - decay(hot ? 2.4 : 5));
    s.feverLost = Math.max(0, s.feverLost - dt);
    s.rolled += (s.score - s.rolled) * (1 - decay(14));

    if (s.judgement && (s.judgement.life -= dt * 1.7) <= 0) s.judgement = null;
    if (s.lost && (s.lost.life -= dt * 0.7) < 0) s.lost = null;
    if (s.sign && (s.sign.age += dt) > SIGN_SEC) s.sign = null;
    // One thing at a time in the slot: while a sign is up the plate is away, and a message waits its turn
    s.plate = s.sign ? 0 : Math.min(1, s.plate + dt * 8);
    if (s.notice && !s.sign && (s.notice.life -= dt) < 0) s.notice = null;

    const fadeHit = decay(7);
    const fadeRing = decay(6);
    for (const k of s.activeKeys) {
      k.hit *= fadeHit;
      k.ring *= fadeRing;
      k.cross = Math.max(0, k.cross - dt);
      if (k.hold > 0) {
        k.hold -= dt;
        k.hit = Math.max(k.hit, 0.6);
      }
      if (k.bad && k.cross <= 0) k.bad = false;
    }
    sweep(s.stamps, (x) => (x.life -= dt) > 0);
    sweep(s.cuts, (x) => (x.life -= dt * 2.6) > 0);
    sweep(s.sparks, (p) => {
      p.lane += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 3 * dt;
      return (p.life -= dt * 2.6) > 0;
    });
    sweep(s.holds, (n) => {
      if (n.hold === 'held' && s.t >= n.holdEnd) {
        n.hold = 'full'; // held to the end: cut clean at the line
        s.cuts.push({ key: n.heldBy ?? n.key, row: n.key.row, life: 1 });
      }
      return n.hold !== 'full' && s.t < n.holdEnd + 0.6;
    });
  }

  // The visible slice of the chart, and the lead: the first note that can still be hit
  private scan(): void {
    const s = this.state;
    const { notes } = s;
    let from = s.next;
    while (from > 0 && notes[from - 1].time > s.t - 0.35) from--;
    let to = from;
    while (to < notes.length && notes[to].time - s.t < s.windowSec) to++;
    s.from = from;
    s.to = to;
    s.lead = -1;
    for (let i = s.next; i < to; i++) {
      if (isJudged(notes[i]) || notes[i].time <= s.t - GOOD_SEC) continue;
      s.lead = i;
      break;
    }
  }

  private drawHouse(dt: number, now: number): void {
    const s = this.state;
    this.house.frame({
      dt: s.paused ? 0 : dt,
      now,
      combo: s.combo,
      fever: s.fever,
      energy: s.energy,
      bump: s.bump,
      beat: this.beatAt === null ? 0 : Math.max(0, Math.min(1.2, (s.t - this.beatAt) / s.secPerBeat)),
      dip: s.dip,
      loud: s.sign ? 1 - s.sign.age * 0.8 : 0,
      lights: this.settings().houseLights,
      row: this.lastRow,
    });
  }

  // Back to front. Pending notes come after everything except the HUD, whose panels never overlap the lanes.
  private drawFront(): void {
    const { g, state: s, front, floor } = this;
    if (!floor) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, front.width, front.height);
    g.drawImage(floor, 0, 0, front.width, front.height);
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    drawCatwalk(g, s);
    drawRail(g, s);
    this.keyboard.draw(g, s);
    drawSign(g, s);
    drawNotes(g, s);
    this.hud.draw(g, s);
    if (!s.paused) return;
    g.globalAlpha = 0.66;
    g.fillStyle = DIM;
    g.fillRect(0, 0, s.geo.W, s.geo.H);
    g.globalAlpha = 1;
  }
}

function buildGrid(song: Song, speed: number, duration: number): GridLine[] {
  if (song.beatGrid) return song.beatGrid.map((line) => ({ time: line.time / speed, bar: line.bar }));
  const beat = 60 / (songTimingBpm(song) * speed);
  const perBar = song.timeSignature[0];
  const lines: GridLine[] = [];
  for (let k = -LEAD_IN_BEATS; k * beat < duration; k++) lines.push({ time: k * beat, bar: k % perBar === 0 });
  return lines;
}
