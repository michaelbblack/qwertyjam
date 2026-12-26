import { useGameStore } from '../../game/store';

// Where the run stands, in a line. Read once when the show is held: nothing changes until it goes on.
export function holdSummary(): string {
  const { controller, selectedSong } = useGameStore.getState();
  const { totalNotes, combo } = controller.scoreEngine.getState();
  const notes = controller.timingEngine.noteSchedule.length;
  const through = notes ? Math.min(100, Math.round((totalNotes / notes) * 100)) : 0;
  return `${selectedSong?.title ?? 'Your set'}, ${through}% through. ${combo ? `Your combo of ${combo} is safe.` : 'Take your time.'}`;
}
