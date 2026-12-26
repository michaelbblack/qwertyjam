// From the lip down: light falling on the keys, sparks, and the judgement rail. The rail lies below the late zone, so
// no call can ever cover a note. Also the venue sign, which hangs clear above the catwalk.
import { F_BODY, F_STENCIL, GEL, LOOKS, PAL } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { SPR } from '../parts/sprites';
import { fadeStrip } from './catwalk';
import { laneOfKey, SHIFT_CAP_WIDTH } from './geometry';
import type { Judgement, Stamp, StageState } from './stageState';

type G2D = CanvasRenderingContext2D;

const HALF_RAIL = 14; // half the height of a call, in U
const ON_RED = '#170b06';

export function drawRail(g: G2D, s: StageState): void {
  drawLight(g, s);
  drawSparks(g, s);
  for (const stamp of s.stamps) if (stamp.width === 0) measureStamp(g, stamp);
  if (s.judgement && s.judgement.life > 0) drawJudgement(g, s, s.judgement);
  for (const stamp of s.stamps) drawStamp(g, s, stamp);
}

// Light lands DOWN, from the lip to the key you pressed. Clipped, so it can never wash over a note.
function drawLight(g: G2D, s: StageState): void {
  const G = s.geo;
  const { U, u, edge } = G;
  g.save();
  g.beginPath();
  g.rect(0, edge, G.W, G.H - edge);
  g.clip();
  g.globalCompositeOperation = 'lighter';
  // The house spills onto your instrument
  g.globalAlpha = (0.1 + 0.16 * s.energy) * (1 - s.dip);
  const left = laneOfKey('z') - 0.5 - SHIFT_CAP_WIDTH;
  g.drawImage(fadeStrip(LOOKS[s.look][s.tier ? 0 : 3], 'down'), G.keyX(left) - 8 * U, edge + 34 * U, 11.42 * u, 60 * U);
  for (const k of s.activeKeys) {
    if (k.ring <= 0.03 || !k.good) continue;
    const x = G.keyX(k.lane);
    g.globalAlpha = k.ring * 0.7;
    g.drawImage(fadeStrip(GEL[k.row], 'down'), x - 0.42 * u, edge, 0.84 * u, G.keyY(k.row) - edge + 20 * U);
    const r = (1.5 - k.ring * 0.5) * u * 0.8;
    g.globalAlpha = k.ring;
    g.drawImage(SPR.bulb, x - r, edge - r * 0.55, r * 2, r * 1.1);
  }
  g.restore();
}

function drawSparks(g: G2D, s: StageState): void {
  const { U, edge } = s.geo;
  for (const p of s.sparks) {
    g.globalAlpha = p.life;
    g.fillStyle = GEL[p.row];
    g.fillRect(s.geo.keyX(p.lane) - 2 * U, edge + p.y * 30 * U, 4 * U, 4 * U);
  }
  g.globalAlpha = 1;
}

const GRADE_COLOR: Record<Judgement['grade'], string> = { perfect: PAL.amber, great: PAL.cream, good: PAL.teal };
const TEXT_SIZE = 21;
const DETAIL_SIZE = 15;

// Word, colour and shape all say the grade
function drawJudgement(g: G2D, s: StageState, j: Judgement): void {
  const G = s.geo;
  const { U, u, cx } = G;
  if (j.width === 0) measureJudgement(g, j);
  const pop = motionFlag.reduced ? 1 : 1 + Math.max(0, j.life - 0.86) * 1.4;
  const textW = j.width * pop * U;
  const detailW = j.detail ? (j.detailWidth + 10) * U : 0;
  const total = textW + detailW + 44 * U;

  // Hits and errors never share a slot: stamps stay in their lane, this one slides aside
  let x = Math.max(cx - 4.4 * u, Math.min(cx + 4.4 * u, G.keyX(j.lane)));
  for (let pass = 0; pass < 3; pass++) {
    for (const stamp of s.stamps) {
      const at = stampX(s, stamp);
      const need = total / 2 + stamp.width * U + 4 * U;
      if (Math.abs(at - x) >= need) continue;
      const right = (x >= at && at + need < cx + 5.6 * u) || at - need < cx - 5.6 * u;
      x = right ? at + need : at - need;
    }
  }

  g.save();
  g.translate(x, G.edge + 16 * U);
  g.globalAlpha = Math.min(1, j.life * 2.2);
  g.fillStyle = '#0c0908';
  g.fillRect(-total / 2, -HALF_RAIL * U, total, HALF_RAIL * 2 * U);
  g.fillStyle = GRADE_COLOR[j.grade];
  for (let side = -1; side < 2; side += 2) {
    const mx = side * (total / 2 - 10 * U);
    if (j.grade === 'perfect') {
      g.beginPath();
      g.moveTo(mx, -7 * U);
      g.lineTo(mx + 7 * U, 0);
      g.lineTo(mx, 7 * U);
      g.lineTo(mx - 7 * U, 0);
      g.fill();
    } else {
      const thick = j.grade === 'great' ? 10 : 3;
      g.fillRect(mx - 6 * U, (-thick / 2) * U, 12 * U, thick * U);
    }
  }
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `800 ${TEXT_SIZE * U * pop}px ${F_BODY}`;
  g.fillText(j.text, -(textW + detailW) / 2, 1 * U);
  if (j.detail) {
    g.font = `600 ${DETAIL_SIZE * U}px ${F_BODY}`;
    g.fillStyle = PAL.text;
    g.fillText(j.detail, (textW - detailW) / 2 + 10 * U, 1 * U);
  }
  g.restore();
}

function measureJudgement(g: G2D, j: Judgement): void {
  g.font = `800 ${TEXT_SIZE}px ${F_BODY}`;
  j.width = g.measureText(j.text).width;
  g.font = `600 ${DETAIL_SIZE}px ${F_BODY}`;
  j.detailWidth = j.detail ? g.measureText(j.detail).width : 0;
}

const STAMP_TEXT: Record<Stamp['kind'], string> = {
  miss: 'MISS', early: 'TOO EARLY', late: 'TOO LATE', addShift: 'ADD SHIFT', noShift: 'NO SHIFT', wanted: 'WANTED',
};

function stampText(stamp: Stamp): string {
  return stamp.ms > 0 ? `${STAMP_TEXT[stamp.kind]} ${stamp.ms} ms` : STAMP_TEXT[stamp.kind];
}

const stampSize = (stamp: Stamp) => (stamp.kind === 'miss' ? 19 : 15);
// Red with a cross: a note was lost. The rest only say which key was wanted.
const isError = (stamp: Stamp) => stamp.kind === 'miss' || stamp.kind === 'early' || stamp.kind === 'late';

function measureStamp(g: G2D, stamp: Stamp): void {
  g.font = `800 ${stampSize(stamp)}px ${F_BODY}`;
  stamp.width = (g.measureText(stampText(stamp)).width + (stamp.kind === 'wanted' ? 42 : isError(stamp) ? 34 : 20)) / 2;
}

function stampX(s: StageState, stamp: Stamp): number {
  const { cx, u, U } = s.geo;
  const room = 5.5 * u - stamp.width * U;
  return Math.max(cx - room, Math.min(cx + room, s.geo.keyX(stamp.key.lane)));
}

function drawStamp(g: G2D, s: StageState, stamp: Stamp): void {
  const { U } = s.geo;
  const half = stamp.width;
  const error = isError(stamp);
  const age = stamp.full - stamp.life;
  const scale = motionFlag.reduced ? 1 : 1 + Math.max(0, 0.09 - age) * 6;
  g.save();
  g.translate(stampX(s, stamp), s.geo.edge + 16 * U);
  g.rotate(error ? -0.035 : 0);
  g.scale(scale, scale);
  g.globalAlpha = Math.min(1, stamp.life * 6);
  g.fillStyle = error ? PAL.red : '#17110d';
  g.fillRect(-half * U, -HALF_RAIL * U, half * 2 * U, HALF_RAIL * 2 * U);
  if (!error) {
    g.strokeStyle = '#d8c8aa';
    g.lineWidth = 2 * U;
    g.strokeRect((1 - half) * U, -13 * U, (half * 2 - 2) * U, 26 * U);
  }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = g.strokeStyle = error ? ON_RED : PAL.text;
  g.font = `800 ${stampSize(stamp) * U}px ${F_BODY}`;
  const text = stampText(stamp);
  if (error) {
    const x = (13 - half) * U;
    g.lineWidth = 4 * U;
    g.beginPath();
    g.moveTo(x - 6 * U, -6 * U);
    g.lineTo(x + 6 * U, 6 * U);
    g.moveTo(x + 6 * U, -6 * U);
    g.lineTo(x - 6 * U, 6 * U);
    g.stroke();
    g.fillText(text, (25 - half) * U, 1 * U);
  } else if (stamp.kind === 'wanted' && stamp.due) {
    g.fillText(text, (8 - half) * U, 1 * U);
    g.fillStyle = GEL[stamp.due.key.row];
    g.fillRect((half - 29) * U, -10 * U, 24 * U, 20 * U);
    g.fillStyle = PAL.onGel;
    g.textAlign = 'center';
    g.font = `800 ${19 * U}px ${F_BODY}`;
    g.fillText(stamp.due.key.label, (half - 17) * U, 1.5 * U);
  } else {
    g.fillText(text, (10 - half) * U, 1 * U);
  }
  g.restore();
}

const SIGN_WIDTH = 330;
export const SIGN_SEC = 1.05;
const SIGN_SHRINK_SEC = 0.72;
const TORN_PAPER = [[-165, -25], [160, -28], [165, -9], [161, 7], [165, 26], [-161, 28], [-168, 10], [-161, -7]];

// The venue sign slams in, holds, then shrinks into the slot the room plate hangs in. The plate stays away until it
// has gone. One second, painted under the notes.
export function drawSign(g: G2D, s: StageState): void {
  if (!s.sign) return;
  const { U, cx } = s.geo;
  const { text, age } = s.sign;
  const leave = Math.max(0, (age - SIGN_SHRINK_SEC) / (SIGN_SEC - SIGN_SHRINK_SEC));
  const scale = (motionFlag.reduced ? 1 : 1.3 - 0.3 * Math.min(1, age * 8)) * (1 - 0.57 * leave);
  g.save();
  g.globalAlpha = Math.min(1, age * 14) * Math.max(0, Math.min(1, (1 - leave) * 3.5));
  g.translate(cx, (62 - 23 * leave) * U);
  g.scale(scale, scale);
  g.fillStyle = '#f0e2c0';
  g.beginPath();
  for (const [x, y] of TORN_PAPER) g.lineTo(x * U, y * U);
  g.fill();
  g.fillStyle = '#17100c';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  let size = 50 * U;
  g.font = `900 ${size}px ${F_STENCIL}`;
  const width = g.measureText(text).width;
  const room = (SIGN_WIDTH - 30) * U;
  if (width > room) {
    size *= room / width;
    g.font = `900 ${size}px ${F_STENCIL}`;
  }
  g.fillText(text, 0, size * 0.36);
  g.restore();
}
