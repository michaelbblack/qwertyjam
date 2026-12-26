// The record as it stood before the run. By the time the results are up it has been overwritten, so it is
// noted whenever a countdown starts.
import { useGameStore } from '../../game/store';
import { getRecord } from '../../game/records';

let noted: { songId: string; layer: number; accuracy: number | null } | null = null;

useGameStore.subscribe((s, prev) => {
  if (s.gameState !== 'countdown' || prev.gameState === 'countdown' || !s.selectedSong) return;
  const { id } = s.selectedSong;
  noted = { songId: id, layer: s.selectedLayer, accuracy: getRecord(id, s.selectedLayer)?.accuracy ?? null };
});

// Best accuracy before the run that just ended, or null if there was none
export function previousBestAccuracy(songId: string, layer: number): number | null {
  return noted?.songId === songId && noted.layer === layer ? noted.accuracy : null;
}
