import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { useGameStore } from '../../game/store';
import { PAL } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';

const BARS = 16;
const SEGMENTS = 12;
const UNLIT = '#0a0807';

function segmentColor(s: number): string {
  if (s > 9) return PAL.red;
  return s > 7 ? PAL.amber : PAL.teal;
}

// Height of one bar, 0 to 1: it idles with the volume and jumps when something is heard
function barLevel(i: number, now: number, volume: number, kick: number): number {
  const idle = motionFlag.reduced ? 0.3 : 0.28 + 0.16 * Math.sin(now / 330 + i * 0.9) + 0.1 * Math.sin(now / 170 + i * 2.1);
  return (idle * volume) / 0.8 + kick * (0.35 + 0.3 * Math.sin(i * 1.7));
}

// The desk's level meter. Set kick.current to 1 for a hit.
export function LevelMeter({ kick }: { kick: RefObject<number> }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    let count = 0;
    let frame = requestAnimationFrame(draw);
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      kick.current *= 0.9;
      if (!c || !g || count++ % 2) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = c.clientWidth * dpr;
      const h = c.clientHeight * dpr;
      if (c.width !== Math.floor(w) || c.height !== Math.floor(h)) {
        c.width = w;
        c.height = h;
      }
      const { volume } = useGameStore.getState().settings;
      const pitch = w / BARS;
      const step = h / SEGMENTS;
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < BARS; i++) {
        const level = barLevel(i, now, volume, kick.current);
        for (let s = 0; s < SEGMENTS; s++) {
          g.fillStyle = s / SEGMENTS < level ? segmentColor(s) : UNLIT;
          g.fillRect(i * pitch, h - (s + 1) * step, pitch - 4 * dpr, step - 2 * dpr);
        }
      }
    }
    return () => cancelAnimationFrame(frame);
  }, [kick]);

  return <canvas className="desk-meter" ref={canvas} aria-hidden="true" />;
}
