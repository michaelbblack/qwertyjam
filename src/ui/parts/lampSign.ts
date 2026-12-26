// The bulb sign: a word becomes a grid of lamps in a painted metal face. Used for the title and the grade.
import { F_NUM } from '../theme/tokens';
import { SPR, context2d, makeCanvas } from './sprites';

export interface Lamp {
  x: number; // centre, from the sign's top left
  y: number;
  letter: number; // index into the word
  jitter: number; // 0-1, fixed per lamp, so no two behave quite alike
}

export interface LampSign {
  width: number;
  height: number;
  pitch: number; // distance between lamps
  lamps: readonly Lamp[];
  letters: ReadonlyArray<readonly [number, number]>; // left and right edge of each letter
  // The unlit sign and its lamps with (x, y) as top left. brightness is asked once per lamp: 0 is dark, 1 is full.
  draw(g: CanvasRenderingContext2D, x: number, y: number, brightness: (lamp: Lamp) => number): void;
}

const FACE_MARGIN = 10;
const MASK_MARGIN = 2; // in lamps

interface Lettering {
  canvas: HTMLCanvasElement;
  letters: Array<[number, number]>;
}

// The word in white, stretched to fill the box
function paintLettering(text: string, w: number, h: number): Lettering {
  const canvas = makeCanvas(w, h);
  const g = context2d(canvas, { willReadFrequently: true });
  g.letterSpacing = `${h * 0.035}px`;
  g.font = `900 ${h * 1.25}px ${F_NUM}`;
  g.textBaseline = 'alphabetic';
  const metrics = g.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent;
  const scaleX = Math.min(1.35, w / metrics.width);
  g.setTransform(scaleX, 0, 0, h / ascent, 0, 0);
  g.fillStyle = '#fff';
  const letters: Array<[number, number]> = [];
  let x = 0;
  for (const ch of text) {
    const advance = g.measureText(ch).width;
    g.fillText(ch, x, ascent);
    letters.push([x * scaleX, (x + advance) * scaleX]);
    x += advance;
  }
  return { canvas, letters };
}

// A lamp wherever the lettering is wide enough to hold one
function placeLamps({ canvas, letters }: Lettering, pitch: number): Lamp[] {
  const { width: w, height: h } = canvas;
  const pixels = context2d(canvas).getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) =>
    pixels[(Math.floor(y) * w + Math.max(0, Math.min(w - 1, Math.floor(x)))) * 4 + 3] > 128;
  const lamps: Lamp[] = [];
  for (let y = pitch * 0.6; y < h; y += pitch) {
    for (let x = pitch * 0.6; x < w; x += pitch) {
      if (!solid(x, y) || !solid(x + pitch * 0.3, y) || !solid(x - pitch * 0.3, y)) continue;
      const letter = letters.findIndex(([, right]) => x < right);
      lamps.push({ x, y, letter: letter < 0 ? letters.length - 1 : letter, jitter: Math.random() });
    }
  }
  return lamps;
}

// The dark metal face: extruded sides, a light top edge, and a socket for every lamp
function paintFace(lettering: HTMLCanvasElement, lamps: readonly Lamp[], pitch: number): HTMLCanvasElement {
  const { width: w, height: h } = lettering;
  const tint = context2d(lettering);
  tint.setTransform(1, 0, 0, 1, 0, 0);
  tint.globalCompositeOperation = 'source-in';
  const gradient = tint.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, '#3a2a20');
  gradient.addColorStop(1, '#1f1511');
  tint.fillStyle = gradient;
  tint.fillRect(0, 0, w, h);

  const face = makeCanvas(w + FACE_MARGIN * 2, h + FACE_MARGIN * 2);
  const g = context2d(face);
  for (let i = 8; i > 0; i--) {
    g.filter = `brightness(${i > 1 ? 0.45 : 0.6})`;
    g.drawImage(lettering, FACE_MARGIN + i * 0.7, FACE_MARGIN + i * 0.7);
  }
  g.filter = 'brightness(2.1)';
  g.drawImage(lettering, FACE_MARGIN - 1.6, FACE_MARGIN - 1.6);
  g.filter = 'none';
  g.drawImage(lettering, FACE_MARGIN, FACE_MARGIN);
  g.fillStyle = '#0b0706';
  for (const lamp of lamps) {
    g.beginPath();
    g.arc(lamp.x + FACE_MARGIN, lamp.y + FACE_MARGIN, pitch * 0.24, 0, Math.PI * 2);
    g.fill();
  }
  return face;
}

function paintLit(w: number, h: number, pad: number, lamps: readonly Lamp[], radius: number): HTMLCanvasElement {
  const lit = makeCanvas(w + pad * 2, h + pad * 2);
  const g = context2d(lit);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.5;
  for (const lamp of lamps) {
    g.drawImage(SPR.bulb, pad + lamp.x - radius, pad + lamp.y - radius, radius * 2, radius * 2);
  }
  return lit;
}

// Wait for fontsReady() before calling this: the letter shapes are read back from the canvas.
export function makeSign(text: string, w: number, h: number, pitch: number): LampSign {
  w = Math.max(1, Math.floor(w));
  h = Math.max(1, Math.floor(h));
  const lettering = paintLettering(text, w, h);
  const lamps = placeLamps(lettering, pitch);
  const face = paintFace(lettering.canvas, lamps, pitch);

  // Every lamp is baked lit once. Brightness is a mask with one pixel per lamp, scaled up, so a
  // sign of a thousand lamps costs four blits.
  const radius = pitch * 1.55;
  const pad = Math.floor(radius);
  const lit = paintLit(w, h, pad, lamps, radius);
  const maskW = Math.ceil(w / pitch) + MASK_MARGIN * 2;
  const maskH = Math.ceil(h / pitch) + MASK_MARGIN * 2;
  const mask = makeCanvas(maskW, maskH);
  const maskContext = context2d(mask);
  const maskData = maskContext.createImageData(maskW, maskH);
  const alpha = maskData.data;
  const cell = (v: number) => Math.round((v - pitch * 0.6) / pitch) + MASK_MARGIN;
  const pixelOf = lamps.map((lamp) => (cell(lamp.y) * maskW + cell(lamp.x)) * 4 + 3);
  const neighbours = [-4, 4, -maskW * 4, maskW * 4];
  const maskAt = pad + pitch * 0.6 - pitch * (MASK_MARGIN + 0.5);
  const glow = makeCanvas(lit.width, lit.height);
  const glowContext = context2d(glow);

  return {
    width: w,
    height: h,
    pitch,
    lamps,
    letters: lettering.letters,
    draw(g, x, y, brightness) {
      g.drawImage(face, x - FACE_MARGIN, y - FACE_MARGIN);
      alpha.fill(0);
      for (let i = 0; i < lamps.length; i++) {
        const a = Math.max(0, Math.min(1, brightness(lamps[i]))) * 255;
        const p = pixelOf[i];
        // A lit neighbour may already have spilled a little light here
        alpha[p] = a;
        for (const n of neighbours) if (alpha[p + n] < a * 0.8) alpha[p + n] = a * 0.8;
      }
      maskContext.putImageData(maskData, 0, 0);
      glowContext.globalCompositeOperation = 'copy';
      glowContext.drawImage(lit, 0, 0);
      glowContext.globalCompositeOperation = 'destination-in';
      glowContext.drawImage(mask, maskAt, maskAt, maskW * pitch, maskH * pitch);
      const before = g.globalCompositeOperation;
      g.globalCompositeOperation = 'lighter';
      g.drawImage(glow, x - pad, y - pad);
      g.drawImage(glow, x - pad, y - pad); // twice: the lamps are meant to clip to white
      g.globalCompositeOperation = before;
    },
  };
}
