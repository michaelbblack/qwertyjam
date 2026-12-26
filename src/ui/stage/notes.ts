// The notes. Painted after everything but the HUD, far to near. A pending note stays whole, opaque and lettered until
// its hit window closes.
import { F_BODY, F_NUM, GEL, GELD, PAL, type RowIndex } from '../theme/tokens';
import { GOOD_SEC, TIMEOUT_SEC, type Geometry } from './geometry';
import { depth, isHold, isJudged, NO_NEIGHBOUR, type StageNote, type StageState } from './stageState';

type G2D = CanvasRenderingContext2D;

const INK = PAL.onGel;
const SHIFT_BAND = '#120d0a';
const NO_DASH: number[] = [];
const PUNCT_WORD: Record<string, string> = { ';': 'semi', ',': 'comma', '.': 'dot', '/': 'slash' };
// Height of a capital in the body face, as a share of the font size
const CAP = 0.7;
const SCORE_LINE = 1.6; // between two strikes of a run, in U
const LETTER_CLEAR = 1.2; // space between a letter and a score line, in U...
const LETTER_LEAST = 16; // ...unless that would make the letter smaller than this
const OUTLINE = 3;

export function drawNotes(g: G2D, s: StageState): void {
  drawHolds(g, s);
  drawPlumbLines(g, s);
  drawCable(g, s);
  drawRunCounts(g, s);
  for (let i = s.to - 1; i >= s.from; i--) {
    const n = s.notes[i];
    if (isJudged(n)) {
      if (s.resumeAt !== null && n.time >= s.t) drawGhost(g, s, n);
    } else if (n.run) {
      drawStrike(g, s, n, n.run);
    } else {
      drawTile(g, s, n);
    }
  }
  g.globalAlpha = 1;
}

/* Sizes */

const widthAt = (G: Geometry, q: number) => 0.88 * G.u * G.scale(q);
const nearness = (q: number) => 1 - Math.max(0, q);
const heightAt = (G: Geometry, q: number) => (28 + 16 * nearness(q)) * G.U;
const letterAt = (G: Geometry, q: number) => (28 + 12 * nearness(q)) * G.U;

// How far above this note something `gap` seconds later is
function roomBehind(s: StageState, n: StageNote, q: number, gap: number): number {
  if (gap >= NO_NEIGHBOUR) return Infinity;
  return s.geo.y(q) - s.geo.y(s.geo.q((n.time + gap - s.t) / s.windowSec));
}

// Fades in over the last 5% of the view, solid until the hit window closes, then 40% until the miss is called.
// This belongs to one strike: tile and letter together, and nothing else ever takes its opacity from it.
function strikeAlpha(s: StageState, n: StageNote, q: number): number {
  return Math.min(1, Math.max(0, (1 - q) / 0.05)) * (n.time - s.t < -GOOD_SEC ? 0.4 : 1);
}

/* Shapes */

// The silhouette says which row: peak for up, slab for home, point for down, hexagon for sharps
function tracePlate(g: G2D, U: number, x: number, y: number, w: number, h: number, row: RowIndex, flat = false): void {
  const slope = h * 0.16 + 2.6 * U;
  const tip = flat ? 0 : slope * 0.7;
  const l = x - w / 2;
  const r = x + w / 2;
  const a = y - h / 2;
  const b = y + h / 2;
  g.beginPath();
  if (row === 0) {
    g.moveTo(l, a + slope - tip * 0.3);
    g.lineTo(x, a - tip);
    g.lineTo(r, a + slope - tip * 0.3);
    g.lineTo(r, b);
    g.lineTo(l, b);
  } else if (row === 2) {
    g.moveTo(l, a);
    g.lineTo(r, a);
    g.lineTo(r, b - slope + tip * 0.3);
    g.lineTo(x, b + tip);
    g.lineTo(l, b - slope + tip * 0.3);
  } else if (row === 3) {
    const cut = Math.min(h * 0.5, w * 0.2);
    g.moveTo(l, y);
    g.lineTo(l + cut, a);
    g.lineTo(r - cut, a);
    g.lineTo(r, y);
    g.lineTo(r - cut, b);
    g.lineTo(l + cut, b);
  } else {
    g.rect(l, a, w, h);
  }
  g.closePath();
}

// Text widths per pixel of font size, measured once
const widths = new Map<string, number>();
function widthOf(g: G2D, weight: number, text: string, size: number): number {
  let perPx = widths.get(text);
  if (perPx === undefined) {
    g.font = `${weight} 100px ${F_BODY}`;
    perPx = g.measureText(text).width / 100;
    if (document.fonts.check(g.font)) widths.set(text, perPx);
  }
  return perPx * size;
}

// The letter, centred on its capital height. Punctuation also gets its name when it fits: ';' is the hardest shape on
// the board to recognise at speed.
function drawGlyph(g: G2D, U: number, n: StageNote, x: number, y: number, size: number, w: number, ink: string): void {
  const { id, label, punct } = n.key;
  g.fillStyle = ink;
  if (!punct) {
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `800 ${size}px ${F_BODY}`;
    g.fillText(label, x, y + (size * CAP) / 2);
    return;
  }
  const word = PUNCT_WORD[id];
  const mark = size * 1.3;
  const small = Math.max(12.5 * U, size * 0.44);
  const rise = id === ';' ? -0.08 : id === ',' || id === '.' ? -0.2 : 0.06;
  const markW = widthOf(g, 800, label, mark);
  const total = markW + 3 * U + widthOf(g, 700, word, small);
  g.textBaseline = 'middle';
  g.font = `800 ${mark}px ${F_BODY}`;
  if (total > w - 4 * U) {
    g.textAlign = 'center';
    g.fillText(label, x, y + mark * rise);
    return;
  }
  g.textAlign = 'left';
  g.fillText(label, x - total / 2, y + mark * rise);
  g.font = `700 ${small}px ${F_BODY}`;
  g.fillText(word, x - total / 2 + markW + 3 * U, y + small * 0.06);
}

function drawShiftArrow(g: G2D, x: number, y: number, size: number, width: number): void {
  g.strokeStyle = PAL.text;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x - size, y + size * 0.1);
  g.lineTo(x, y - size);
  g.lineTo(x + size, y + size * 0.1);
  g.moveTo(x, y - size);
  g.lineTo(x, y + size * 1.2);
  g.stroke();
}

/* Under the notes */

// Feedback only: the score does not know about holds
function drawHolds(g: G2D, s: StageState): void {
  for (const n of s.holds) drawTail(g, s, n);
  for (let i = s.from; i < s.to; i++) {
    const n = s.notes[i];
    if (isHold(n) && !isJudged(n)) drawTail(g, s, n);
  }
  const { U, line } = s.geo;
  for (const { key, row, life } of s.cuts) {
    const x = s.geo.x(key.lane, 0);
    const k = 1 - life;
    g.globalAlpha = life;
    g.fillStyle = '#fff';
    g.fillRect(x - (20 + 30 * k) * U, line - 1.5 * U, (40 + 60 * k) * U, 3 * U);
    g.fillStyle = GEL[row];
    g.fillRect(x - (20 + 30 * k) * U, line - (5 + 16 * k) * U, 7 * U, 3 * U);
    g.fillRect(x + (13 + 30 * k) * U, line - (5 + 16 * k) * U, 7 * U, 3 * U);
  }
}

function drawTail(g: G2D, s: StageState, n: StageNote): void {
  const G = s.geo;
  const start = n.time - s.t;
  const end = n.holdEnd - s.t;
  if (end <= 0 || start > s.windowSec) return;
  const torn = n.hold === 'torn';
  const q0 = Math.max(G.lip, torn ? G.q((n.tornAt - s.t) / s.windowSec) : G.q(Math.max(0, start) / s.windowSec));
  const q1 = G.q(Math.min(s.windowSec, end) / s.windowSec);
  if (q1 <= q0) return;
  const half = 0.2;
  const { lane, row } = n.key;
  g.globalAlpha = n.hold === 'held' ? 0.85 : torn ? 0.5 : 0.42;
  g.fillStyle = torn ? '#6b5d4c' : GEL[row];
  g.beginPath();
  g.moveTo(G.x(lane - half, q0), G.y(q0));
  g.lineTo(G.x(lane + half, q0), G.y(q0));
  g.lineTo(G.x(lane + half, q1), G.y(q1));
  g.lineTo(G.x(lane - half, q1), G.y(q1));
  g.fill();
  if (!torn || q0 <= G.lip) return;
  // Let go early: a ragged end
  const x = G.x(lane, q0);
  const y = G.y(q0);
  const w = half * G.u * G.scale(q0);
  g.fillStyle = '#0e0b0a';
  g.beginPath();
  g.moveTo(x - w, y + 3 * G.U);
  for (let i = 0; i <= 6; i++) g.lineTo(x - w + (w * i) / 3, y - (i % 2 ? 11 : 2) * G.U);
  g.lineTo(x + w, y + 3 * G.U);
  g.fill();
}

// The next two notes hang a line to their key, so sideways position reads before the note arrives
function drawPlumbLines(g: G2D, s: StageState): void {
  if (s.lead < 0) return;
  const G = s.geo;
  g.lineWidth = 2 * G.U;
  g.setLineDash(G.dash);
  for (let i = s.lead, drawn = 0; drawn < 2 && i < s.to; i++) {
    const n = s.notes[i];
    if (isJudged(n) || n.time < s.t) continue;
    const q = depth(s, n);
    g.globalAlpha = drawn ? 0.22 : 0.5;
    g.strokeStyle = GEL[n.key.row];
    g.beginPath();
    g.moveTo(G.x(n.key.lane, q), G.y(q));
    g.lineTo(G.x(n.key.lane, 0), G.line);
    g.stroke();
    drawn++;
  }
  g.setLineDash(NO_DASH);
}

// The cable threads the notes in the order you play them
function drawCable(g: G2D, s: StageState): void {
  const G = s.geo;
  g.globalAlpha = 0.55;
  g.strokeStyle = PAL.cream;
  g.lineWidth = 2.2 * G.U;
  g.lineJoin = 'round';
  g.beginPath();
  let first = true;
  for (let i = Math.max(s.from, s.next); i < s.to; i++) {
    const n = s.notes[i];
    if (isJudged(n)) continue;
    const q = depth(s, n);
    if (first) g.moveTo(G.x(n.key.lane, q), G.y(q));
    else g.lineTo(G.x(n.key.lane, q), G.y(q));
    first = false;
  }
  g.stroke();
  g.lineJoin = 'miter';
}

// How many strikes a run has left, beside its front one. Drawn before any tile so it can never cover one.
function drawRunCounts(g: G2D, s: StageState): void {
  const { U } = s.geo;
  for (let i = s.from; i < s.to; i++) {
    const n = s.notes[i];
    if (!n.run || n.run.last - i < 2 || isJudged(n) || !isFront(s, n, n.run)) continue;
    const q = depth(s, n);
    const count = n.run.last - i + 1;
    const size = 20 * U;
    const x = s.geo.x(n.key.lane, q) + widthAt(s.geo, q) / 2 + 8 * U;
    const y = s.geo.y(q);
    g.globalAlpha = strikeAlpha(s, n, q);
    g.fillStyle = '#0c0908';
    g.fillRect(x - 3 * U, y - size * 0.6, size * (count > 9 ? 1.6 : 1.2), size * 1.16);
    g.font = `800 ${size}px ${F_NUM}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = PAL.amber;
    g.fillText(`×${count}`, x + 1 * U, y + size * 0.06);
  }
}

/* The notes themselves */

// You have already played it. Lettered, grey and flat: nothing asks you to press it.
function drawGhost(g: G2D, s: StageState, n: StageNote): void {
  const G = s.geo;
  const { U } = G;
  const q = depth(s, n);
  const x = G.x(n.key.lane, q);
  const y = G.y(q);
  const w = widthAt(G, q);
  const h = Math.min(heightAt(G, q) * 0.86, Math.max(17 * U, roomBehind(s, n, q, n.gap) - 3 * U));
  g.globalAlpha = 0.8 * strikeAlpha(s, n, q);
  tracePlate(g, U, x, y, w * 0.92, h, n.key.row, n.run !== null);
  g.fillStyle = '#2f2822';
  g.fill();
  g.strokeStyle = '#75675a';
  g.lineWidth = 1.6 * U;
  g.stroke();
  drawGlyph(g, U, n, x, y, Math.min(letterAt(G, q) * 0.86, (h - 2 * U) / 0.74), w, '#a3937d');
}

function drawTile(g: G2D, s: StageState, n: StageNote): void {
  const G = s.geo;
  const { U } = G;
  const { row, lane } = n.key;
  const q = depth(s, n);
  const z = G.scale(q);
  const x = G.x(lane, q);
  const y = G.y(q);
  const w = widthAt(G, q);
  const room = roomBehind(s, n, q, n.gap);
  const wall = Math.min(5 * U * z, room * 0.14);
  const h = Math.max(20 * U, Math.min(heightAt(G, q), room - wall - 3 * U));

  g.globalAlpha = strikeAlpha(s, n, q);
  tracePlate(g, U, x, y + wall, w, h, row);
  g.fillStyle = GELD[row];
  g.fill();
  tracePlate(g, U, x, y, w, h, row);
  g.fillStyle = GEL[row];
  g.fill();
  if (n.shift) {
    g.save();
    g.clip();
    g.fillStyle = SHIFT_BAND;
    g.fillRect(x - w / 2, y - h, w * 0.29, h * 2);
    g.restore();
    drawShiftArrow(g, x - w * 0.355, y, Math.min(7 * U * z, h * 0.3), 2.6 * U);
  }
  if (n.index === s.lead) {
    tracePlate(g, U, x, y, w + 5 * U, h + 5 * U, row);
    g.strokeStyle = n.time < s.t ? PAL.amber : '#fff';
    g.lineWidth = OUTLINE * U;
    g.stroke();
  }
  const nudge = row === 0 ? U : row === 2 ? -U : 0;
  const size = Math.min(letterAt(G, q), (h + U) / 0.72);
  drawGlyph(g, U, n, x + (n.shift ? w * 0.13 : 0), y + nudge, size, w * (n.shift ? 0.7 : 1), INK);
}

// The strike before it is done with, so this one carries the front end of the block
function isFront(s: StageState, n: StageNote, run: Run): boolean {
  if (n.index === run.first) return true;
  const before = s.notes[n.index - 1];
  return isJudged(before) || before.time - s.t < -TIMEOUT_SEC;
}

type Run = NonNullable<StageNote['run']>;

// One strike of a repeated key. The block is only the sum of its strikes: each owns the piece between its two score
// lines and paints piece, line and letter together, at its own opacity. So one still fading in at the far end can
// never dim the ones already here.
function drawStrike(g: G2D, s: StageState, n: StageNote, run: Run): void {
  const G = s.geo;
  const { U } = G;
  const { row, lane } = n.key;
  const i = n.index;
  const q = depth(s, n);
  const z = G.scale(q);
  const x = G.x(lane, q);
  const y = G.y(q);
  const w = widthAt(G, q);
  const tall = heightAt(G, q);
  const front = isFront(s, n, run);
  const back = i === run.last || isJudged(s.notes[i + 1]);
  const yOf = (j: number) => G.y(depth(s, s.notes[j]));
  const between = (j: number) => Math.max(G.top - 14 * U, (yOf(j) + yOf(j + 1)) / 2);

  const headroom = n.after < NO_NEIGHBOUR
    ? Math.max(9 * U, Math.min(tall / 2, roomBehind(s, n, q, n.after) / 2))
    : tall / 2;
  const top = back ? y - headroom : between(i);
  const bottom = front ? y + tall / 2 : between(i - 1);
  // The sides follow the lane, so the pieces of a block line up
  const qTop = (G.line - top) / G.length;
  const qBottom = (G.line - bottom) / G.length;
  const piece: Piece = {
    row, front, back, top, bottom,
    xTop: G.x(lane, qTop), xBottom: G.x(lane, qBottom), wTop: widthAt(G, qTop) / 2, wBottom: widthAt(G, qBottom) / 2,
  };

  g.globalAlpha = strikeAlpha(s, n, q);
  if (front) {
    tracePiece(g, U, piece, 5 * U * G.scale(qBottom));
    g.fillStyle = GELD[row];
    g.fill();
  }
  tracePiece(g, U, piece, 0);
  g.fillStyle = GEL[row];
  g.fill();
  if (n.shift) {
    g.save();
    g.clip();
    g.fillStyle = SHIFT_BAND;
    g.beginPath();
    g.moveTo(piece.xTop - piece.wTop - 2, top - 9);
    g.lineTo(piece.xTop - piece.wTop * 0.42, top - 9);
    g.lineTo(piece.xBottom - piece.wBottom * 0.42, bottom + 9);
    g.lineTo(piece.xBottom - piece.wBottom - 2, bottom + 9);
    g.fill();
    g.restore();
  }
  if (!back) {
    g.fillStyle = INK;
    g.fillRect(piece.xTop - piece.wTop, top - (SCORE_LINE / 2) * U, piece.wTop * 2, SCORE_LINE * U);
  }

  // The letter sits at the strike's true position, clear of the score line on either side
  const above = y - top;
  const below = bottom - y;
  const room = (space: number, open: boolean) => space - (open ? LETTER_CLEAR : SCORE_LINE / 2 + LETTER_CLEAR) * U;
  const clear = Math.min(room(above, back), room(below, front));
  const size = Math.min(letterAt(G, q), Math.max(LETTER_LEAST * U, (clear * 2) / CAP));
  if (n.shift) drawShiftArrow(g, x - w * 0.355, y, Math.min(7 * U * z, Math.min(above, below) * 0.56), 2.4 * U);
  if (i === s.lead) outlinePiece(g, U, piece, n.time < s.t ? PAL.amber : '#fff');
  const slant = Math.abs(piece.xTop - piece.xBottom); // leaves less room for a word
  drawGlyph(g, U, n, x + (n.shift ? w * 0.13 : 0), y, size, w * (n.shift ? 0.7 : 1) - slant * 0.6, INK);
}

interface Piece {
  row: RowIndex;
  front: boolean;
  back: boolean;
  top: number;
  bottom: number;
  xTop: number;
  xBottom: number;
  wTop: number; // half widths
  wBottom: number;
}

// The top and bottom edges of a piece, as points added to the current path
function topEdge(g: G2D, U: number, p: Piece, y: number, half: number): void {
  const tip = 7 * U;
  const { xTop: x } = p;
  if (p.back && p.row === 0) {
    g.lineTo(x - half, y + 2 * U);
    g.lineTo(x, y - tip);
    g.lineTo(x + half, y + 2 * U);
  } else if (p.back && p.row === 3) {
    g.lineTo(x - half, y + tip);
    g.lineTo(x - half + tip, y);
    g.lineTo(x + half - tip, y);
    g.lineTo(x + half, y + tip);
  } else {
    g.lineTo(x - half, y);
    g.lineTo(x + half, y);
  }
}

function bottomEdge(g: G2D, U: number, p: Piece, y: number, half: number): void {
  const tip = 7 * U;
  const { xBottom: x } = p;
  if (p.front && p.row === 2) {
    g.lineTo(x + half, y - 2 * U);
    g.lineTo(x, y + tip);
    g.lineTo(x - half, y - 2 * U);
  } else if (p.front && p.row === 3) {
    g.lineTo(x + half, y - tip);
    g.lineTo(x + half - tip, y);
    g.lineTo(x - half + tip, y);
    g.lineTo(x - half, y - tip);
  } else {
    g.lineTo(x + half, y);
    g.lineTo(x - half, y);
  }
}

function tracePiece(g: G2D, U: number, p: Piece, drop: number): void {
  g.beginPath();
  topEdge(g, U, p, p.top + drop, p.wTop);
  bottomEdge(g, U, p, p.bottom + drop, p.wBottom);
  g.closePath();
}

// Around the outside of the tile. Where the next strike begins the outline stops at the score line, which closes it:
// a white edge inside the line would take the room the letter needs.
function outlinePiece(g: G2D, U: number, p: Piece, color: string): void {
  const out = 2.5 * U;
  const wt = p.wTop + out;
  const wb = p.wBottom + out;
  const inset = (SCORE_LINE / 2) * U;
  g.strokeStyle = color;
  g.lineWidth = OUTLINE * U;
  g.beginPath();
  if (p.back && p.front) {
    topEdge(g, U, p, p.top - out, wt);
    bottomEdge(g, U, p, p.bottom + out, wb);
    g.closePath();
  } else if (p.front) {
    g.moveTo(p.xTop + wt, p.top + inset);
    bottomEdge(g, U, p, p.bottom + out, wb);
    g.lineTo(p.xTop - wt, p.top + inset);
  } else if (p.back) {
    g.moveTo(p.xBottom - wb, p.bottom - inset);
    topEdge(g, U, p, p.top - out, wt);
    g.lineTo(p.xBottom + wb, p.bottom - inset);
  } else {
    for (const side of [-1, 1]) {
      g.moveTo(p.xTop + side * wt, p.top + inset);
      g.lineTo(p.xBottom + side * wb, p.bottom - inset);
    }
  }
  g.stroke();
}
