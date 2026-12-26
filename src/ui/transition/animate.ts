// Timing helpers for the transitions. They keep going in a hidden tab, where the browser stops drawing frames:
// a cover that never lifts would lock the player out.
import { motionFlag } from '../theme/useReducedMotion';

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// A dramatic pause. Skipped with reduced motion.
export const beat = (ms: number) => wait(motionFlag.reduced ? 0 : ms);

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const frame = requestAnimationFrame(finish);
    const timer = setTimeout(finish, 200);
    function finish() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resolve();
    }
  });
}

// Two frames: whatever React mounted has now been laid out and painted under the cover
export async function painted(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

interface PlayOptions {
  delay?: number;
  easing?: string;
}

// Show an element and run one animation on it, which then holds its last frame
export async function play(el: Element | null, frames: Keyframe[], ms: number, options: PlayOptions = {}): Promise<void> {
  if (!(el instanceof HTMLElement)) return;
  const { delay = 0, easing = 'linear' } = options;
  const still = motionFlag.reduced;
  el.style.visibility = 'visible';
  const animation = el.animate(frames, { duration: still ? 1 : ms, delay: still ? 0 : delay, easing, fill: 'both' });
  await Promise.race([animation.finished.catch(() => undefined), wait(delay + ms + 300)]);
}

// Hide elements and put them back where their stylesheet has them
export function strike(...els: Array<Element | null>): void {
  for (const el of els) {
    if (!(el instanceof HTMLElement)) continue;
    el.style.visibility = 'hidden';
    el.getAnimations().forEach((a) => a.cancel());
  }
}

// Something heavy just landed
export function shake(el: HTMLElement | null, px: number): void {
  if (!el || motionFlag.reduced) return;
  el.animate(
    [
      { transform: 'none' },
      { transform: `translate(${px}px, ${-px * 0.6}px)` },
      { transform: `translate(${-px * 0.6}px, ${px * 0.5}px)` },
      { transform: `translate(${px * 0.3}px, 0)` },
      { transform: 'none' },
    ],
    { duration: 190 },
  );
}
