// src/ui/transition/bandReady.ts (builder D). The one signal the Director may open the stage on.
// It belongs to THIS run: `screen === 'game'` is already true when a run is restarted from Hold, and startGame()
// only resolves after the countdown, so neither can be used.
import { useGameStore } from '../../game/store';

export type LaunchResult = 'playing' | 'failed' | 'cancelled';

export function bandReady(start: () => Promise<void>): Promise<'playing' | 'failed'> {
  return new Promise((resolve) => {
    let loading = false;
    const settle = (result: 'playing' | 'failed') => {
      off();
      resolve(result); // only the first call counts
    };
    const off = useGameStore.subscribe((s) => {
      if (s.loadingSong) loading = true;
      else if (loading && s.gameState === 'countdown') settle('playing');
    });
    // Settling without a countdown means the load failed: the store has already pushed its toast
    start().then(
      () => settle('failed'),
      (e) => {
        console.error('Could not start the run:', e);
        settle('failed');
      },
    );
  });
}
