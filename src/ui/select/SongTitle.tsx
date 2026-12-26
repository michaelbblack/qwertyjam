import { useLayoutEffect, useRef, type JSX } from 'react';
import { fontsLoaded } from '../theme/fonts';

const TIGHTEST = 0.55; // squeeze a long title this far, then cut it short
const SHORTEST = 0.8;

// The name on the lid. Long titles are set narrower, never on a second line.
export function SongTitle({ children }: { children: string }): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const el = heading.current;
    const room = el?.parentElement;
    if (!el || !room) return;
    const fit = () => {
      el.style.maxWidth = '';
      const free = room.clientWidth;
      // offsetWidth is rounded: one pixel over, or the last letters would turn into dots
      const k = Math.max(TIGHTEST, Math.min(1, free / (el.offsetWidth + 1)));
      el.style.maxWidth = `${free / k}px`;
      el.style.transform = `scale(${k}, ${Math.max(k, SHORTEST)})`;
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(room);
    let here = true;
    void fontsLoaded().then(() => here && fit());
    return () => {
      here = false;
      sizes.disconnect();
    };
  }, [children]);

  return (
    <div className="ss-title" key={children}>
      <h2 ref={heading} title={children}>{children}</h2>
    </div>
  );
}
