import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { context2d } from '../parts/sprites';
import { fontsLoaded } from '../theme/fonts';
import type { Preview } from './preview';

type Draw = (g: CanvasRenderingContext2D, width: number, height: number) => void;

// A canvas that repaints when its drawing, its size or the preview changes. Sizes are in CSS pixels.
export function useCanvas(draw: Draw, preview: Preview): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);

  const paint = useRef(() => {
    const canvas = ref.current;
    if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const g = context2d(canvas);
    g.scale(ratio, ratio);
    latest.current(g, w, h);
  });

  useLayoutEffect(() => {
    latest.current = draw;
    paint.current();
  }, [draw]);

  useEffect(() => {
    const repaint = paint.current;
    const sizes = new ResizeObserver(repaint);
    if (ref.current) sizes.observe(ref.current);
    const unsubscribe = preview.subscribe(repaint);
    void fontsLoaded().then(repaint);
    return () => {
      sizes.disconnect();
      unsubscribe();
    };
  }, [preview]);

  return ref;
}
