// Score and combo panels, the truss with the song's progress, the slot under it, and the timing strip.
// Panels are redrawn only when what they say changes.
import { F_BODY, F_NUM, F_STENCIL, PAL } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { context2d, makeCanvas } from '../parts/sprites';
import { PANEL } from './catwalk';
import { GOOD_SEC } from './geometry';
import { ENCORE_COMBO, FEVER_COMBO, ROOMS, SOLD_OUT_COMBO, tierOf, type StageState } from './stageState';

type G2D = CanvasRenderingContext2D;

// Combos where something happens, and what the player is told is coming
const STEPS: ReadonlyArray<readonly [number, string]> = [
  [ROOMS[1].at, 'the club'],
  [ROOMS[2].at, 'the hall'],
  [ROOMS[3].at, 'the arena + fever'],
  [SOLD_OUT_COMBO, 'sold out'],
  [ENCORE_COMBO, 'encore'],
];

const UNLIT = '#3a2e24';

class Panel {
  readonly canvas: HTMLCanvasElement;
  private readonly g: G2D;
  private shown: string | null = null;
  private readonly scale: number;

  constructor(scale: number) {
    this.scale = scale;
    this.canvas = makeCanvas(PANEL.w * scale, PANEL.h * scale);
    this.g = context2d(this.canvas);
  }

  // paint works in U: the panel is always 252 by 128
  update(key: string, paint: (g: G2D) => void): void {
    if (key === this.shown) return;
    this.shown = key;
    const { g } = this;
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = PAL.well;
    g.fillRect(0, 0, PANEL.w, PANEL.h);
    g.fillStyle = '#ffe9c209';
    for (let y = 0; y < PANEL.h; y += 4) g.fillRect(0, y, PANEL.w, 1.4);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    paint(g);
  }
}

export class Hud {
  private score: Panel | null = null;
  private combo: Panel | null = null;

  // Call after the size, the song or the fonts change
  reset(): void {
    this.score = this.combo = null;
  }

  draw(g: G2D, s: StageState): void {
    const { U, W } = s.geo;
    this.score ??= new Panel(U * s.dpr);
    this.combo ??= new Panel(U * s.dpr);
    this.updateScore(this.score, s);
    this.updateCombo(this.combo, s);
    const w = PANEL.w * U;
    g.drawImage(this.score.canvas, PANEL.x * U, PANEL.y * U, w, PANEL.h * U);
    g.drawImage(this.combo.canvas, W - w - PANEL.x * U, PANEL.y * U, w, PANEL.h * U);
    drawProgress(g, s);
    drawSlot(g, s);
    drawTimingStrip(g, s);
    drawKeyHint(g, s);
  }

  private updateScore(panel: Panel, s: StageState): void {
    const { song } = s;
    if (!song) return;
    const score = Math.round(s.rolled);
    const accuracy = s.judged ? `${s.accuracy.toFixed(1)}%` : '–';
    panel.update(`${score}|${accuracy}`, (g) => {
      g.fillStyle = PAL.text;
      g.font = `800 17px ${F_BODY}`;
      g.fillText(song.title, 14, 24, 226);
      g.fillStyle = PAL.dim;
      g.font = `600 13px ${F_BODY}`;
      g.fillText(`${s.partName} · ${song.keymap ? song.keyName : 'sharps on 1 to 0'}`, 14, 41, 226);
      g.fillStyle = PAL.amber;
      g.font = `900 50px ${F_NUM}`;
      g.fillText(score.toLocaleString('en-US'), 13, 88);
      g.fillStyle = PAL.text;
      g.font = `800 20px ${F_BODY}`;
      g.fillText(accuracy, 14, 115);
      const w = g.measureText(accuracy).width;
      g.fillStyle = PAL.dim;
      g.font = `600 13px ${F_BODY}`;
      g.fillText('accuracy', 22 + w, 115);
    });
  }

  private updateCombo(panel: Panel, s: StageState): void {
    const { combo, multiplier, lost } = s;
    const pop = motionFlag.reduced ? 0 : s.comboPop;
    const emptying = s.tier > tierOf(combo);
    // `lost` flashes the whole panel red for about 1.4 s
    panel.update(`${combo}|${pop}|${multiplier}|${emptying}|${lost?.combo ?? ''}`, (g) => {
      if (lost) {
        g.fillStyle = PAL.red;
        g.fillRect(0, 0, PANEL.w, 86);
        g.fillStyle = PAL.onGo;
        g.font = `900 40px ${F_STENCIL}`;
        g.fillText(`Lost ${lost.combo}`, 13, 46);
        g.font = `700 15px ${F_BODY}`;
        g.fillText(lost.combo >= FEVER_COMBO ? 'Fever is over. Build it back.' : 'Combo starts again', 14, 70);
      } else {
        g.fillStyle = combo >= FEVER_COMBO ? PAL.amber : PAL.text;
        g.font = `900 ${82 + pop * 8}px ${F_NUM}`;
        g.fillText(String(combo), 13, 82);
        const w = g.measureText(String(combo)).width;
        g.fillStyle = PAL.dim;
        g.font = `600 14px ${F_BODY}`;
        g.fillText('combo', 20 + w, 80);
        g.textAlign = 'right';
        g.fillStyle = multiplier > 1 ? PAL.red : PAL.aluLo;
        g.font = `900 46px ${F_NUM}`;
        g.fillText(`×${multiplier}`, PANEL.w - 14, 50);
        g.textAlign = 'left';
      }
      paintNextStep(g, combo, emptying);
    });
  }
}

// Lamps filling up toward the next room, and one line about it
function paintNextStep(g: G2D, combo: number, emptying: boolean): void {
  const index = STEPS.findIndex(([at]) => at > combo);
  const next = index < 0 ? null : STEPS[index];
  const from = index > 0 ? STEPS[index - 1][0] : 0;
  g.fillStyle = PAL.text;
  g.font = `600 13.5px ${F_BODY}`;
  const line = emptying ? 'The room is emptying. Hit to hold it.' : next ? `${next[0] - combo} to ${next[1]}` : 'Encore. Nobody is leaving.';
  g.fillText(line, 14, 118);
  const lamps = next ? Math.min(25, next[0] - from) : 25;
  const filled = next ? (combo - from) / (next[0] - from) : 1;
  for (let i = 0; i < lamps; i++) {
    const on = i < filled * lamps;
    g.fillStyle = on ? PAL.amber : UNLIT;
    g.beginPath();
    g.arc(18 + (i * (PANEL.w - 36)) / (lamps - 1), 97, on ? 3.8 : 3, 0, 7);
    g.fill();
  }
}

const PROGRESS_LAMPS = 48;

// The song as a lit running order on the truss, with the time left
function drawProgress(g: G2D, s: StageState): void {
  const { U, cx } = s.geo;
  const first = s.notes[0];
  if (!first) return;
  const end = s.notes[s.notes.length - 1].time;
  const done = end > first.time ? Math.max(0, Math.min(1, (s.t - first.time) / (end - first.time))) : 0;
  const x = cx - 196 * U;
  const w = 336 * U;
  g.fillStyle = '#0c0908';
  g.fillRect(cx - 206 * U, 3 * U, 412 * U, 20 * U);
  for (let i = 0; i < PROGRESS_LAMPS; i++) {
    const on = i / PROGRESS_LAMPS < done;
    g.fillStyle = on ? PAL.amber : '#5b4a38';
    g.fillRect(x + (i * w) / (PROGRESS_LAMPS - 1), (on ? 7 : 10) * U, 4.6 * U, (on ? 12 : 6) * U);
  }
  g.fillStyle = PAL.text;
  g.fillRect(x + done * w, 5 * U, 3 * U, 16 * U);
  const left = Math.max(0, Math.ceil(end - Math.max(first.time, s.t)));
  g.textBaseline = 'alphabetic';
  g.textAlign = 'right';
  g.font = `700 ${14 * U}px ${F_BODY}`;
  g.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, cx + 198 * U, 18 * U);
}

// One thing at a time hangs here: the venue sign (drawn under the notes), else a message, else fever, else the room
function drawSlot(g: G2D, s: StageState): void {
  if (s.sign || s.plate <= 0) return;
  const { combo } = s;
  if (s.resumeAt !== null && s.runUpBeat > 0) {
    drawPlate(g, s, 'COUNTING YOU BACK IN', PAL.paper, '#17110d', 15, 1);
  } else if (s.notice) {
    drawPlate(g, s, s.notice.text, PAL.paper, '#17110d', 15, 1);
  } else if (combo >= FEVER_COMBO) {
    const word = combo >= ENCORE_COMBO ? 'ENCORE' : combo >= SOLD_OUT_COMBO ? 'SOLD OUT' : 'FEVER';
    drawPlate(g, s, `${word} ×${s.multiplier}`, combo >= ENCORE_COMBO ? PAL.cream : PAL.amber, PAL.onGel, 17, 1);
  } else if (s.feverLost > 0) {
    drawPlate(g, s, 'FEVER LOST', '#3a1a10', PAL.red, 17, Math.min(1, s.feverLost * 4));
  } else {
    drawPlate(g, s, ROOMS[s.tier].name, '#0c0908', PAL.text, 14, 1);
  }
}

function drawPlate(g: G2D, s: StageState, text: string, back: string, ink: string, size: number, alpha: number): void {
  const { U, cx } = s.geo;
  g.globalAlpha = alpha * s.plate;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `800 ${size * U}px ${F_BODY}`;
  const w = g.measureText(text).width + 22 * U;
  g.fillStyle = back;
  g.fillRect(cx - w / 2, 27 * U, w, 24 * U);
  g.fillStyle = ink;
  g.fillText(text, cx, 45 * U);
  g.globalAlpha = 1;
}

// Your last hits, early to late, on a strip taped to the deck
function drawTimingStrip(g: G2D, s: StageState): void {
  const { U, W, H } = s.geo;
  const w = 104 * U;
  const right = W - 20 * U;
  const left = right - w;
  const mid = left + w / 2;
  const y = H - 52 * U;
  const perfect = 0.154; // half of the strip's perfect zone, as a share of its width (40 of 130 ms)
  g.textBaseline = 'alphabetic';
  g.font = `600 ${12.5 * U}px ${F_BODY}`;
  g.fillStyle = PAL.dim;
  g.textAlign = 'left';
  g.fillText('early', left, y + 30 * U);
  g.textAlign = 'right';
  g.fillText('late', right, y + 30 * U);
  g.fillStyle = UNLIT;
  g.fillRect(left, y + 3 * U, w, 8 * U);
  g.fillStyle = '#8d6a2c';
  g.fillRect(mid - w * perfect, y + 3 * U, w * perfect * 2, 8 * U);
  g.fillStyle = PAL.text;
  g.fillRect(mid - 1 * U, y - 3 * U, 2 * U, 20 * U);
  s.ticks.forEach((delta, i) => {
    g.globalAlpha = 0.3 + (0.7 * i) / s.ticks.length;
    g.fillRect(mid + ((delta / GOOD_SEC) * w) / 2 - 1.5 * U, y, 3 * U, 14 * U);
  });
  g.globalAlpha = 1;
}

function drawKeyHint(g: G2D, s: StageState): void {
  const { U, H } = s.geo;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = PAL.dim;
  g.font = `600 ${13 * U}px ${F_BODY}`;
  g.fillText('Esc  hold', 22 * U, H - 22 * U);
}
