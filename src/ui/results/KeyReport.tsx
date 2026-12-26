import { useEffect, useImperativeHandle, useRef, type JSX, type Ref } from 'react';
import { drawKeybed } from '../parts/keybed';
import { fontsReady } from '../theme/fonts';
import type { LitKeys } from './replay';
import { FEWEST_NOTES, type ResultRun } from './run';

export interface KeyReportHandle {
  light(lit: LitKeys): void;
}

function paint(canvas: HTMLCanvasElement, run: ResultRun, lit: LitKeys): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const g = canvas.getContext('2d');
  if (!w || !h || !g) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.floor(w * dpr);
  const height = Math.floor(h * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const rows = run.keyRows;
  const four = rows.length > 3; // the number row hangs out to the left
  const unit = w / (four ? 11.3 : 10.8);
  drawKeybed(g, {
    x: four ? 0.5 * unit : 0,
    y: 1,
    unit,
    rowHeight: h / rows.length / unit,
    rows,
    rate: run.keys,
    weak: run.weakest?.key,
    lit,
  });
}

// Your instrument, with how often each key landed
export function KeyReport({ run, shown, ref }: { run: ResultRun; shown: boolean; ref: Ref<KeyReportHandle> }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lit = useRef<LitKeys>({});
  const { weakest } = run;
  const enough = Object.values(run.keys).some((rate) => rate.n >= FEWEST_NOTES);

  useImperativeHandle(ref, () => ({
    light(next) {
      lit.current = next;
      if (canvas.current) paint(canvas.current, run, next);
    },
  }));

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const redraw = () => paint(el, run, lit.current);
    void fontsReady().then(redraw);
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [run]);

  return (
    <div className={`keysOut${shown ? ' in' : ''}`} aria-hidden={!shown}>
      <canvas ref={canvas} aria-hidden="true" />
      <p>
        {weakest ? (
          <>
            Weakest key: <b>{weakest.key.toUpperCase()}</b> landed {weakest.h} of {weakest.n}
          </>
        ) : enough ? (
          'Every key pulled its weight'
        ) : (
          'Too few notes to rate your keys'
        )}
      </p>
    </div>
  );
}
