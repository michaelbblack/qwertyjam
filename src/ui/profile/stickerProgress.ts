// What a sticker still needs, for the ones whose numbers are kept
import { SONG_LIBRARY } from '../../data/songs';
import { GENRE_VOICE_MAP } from '../../engine/AudioEngine';
import type { ProgressState } from '../../game/progression';

const VOICES = 4;

export function songsPlayed(progress: ProgressState): number {
  return SONG_LIBRARY.filter((song) => progress.stats.songsPlayed.includes(song.id)).length;
}

const of = (done: number, total: number) => `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;

export function stickerProgress(id: string, progress: ProgressState, level: number): string | null {
  const { stats } = progress;
  switch (id) {
    case 'combo-50':
      return of(stats.bestCombo, 50);
    case 'combo-100':
      return of(stats.bestCombo, 100);
    case 'notes-1000':
      return of(stats.notesHit, 1000);
    case 'notes-10000':
      return of(stats.notesHit, 10000);
    case 'plays-25':
      return of(stats.plays, 25);
    case 'plays-100':
      return of(stats.plays, 100);
    case 'explorer':
      return of(songsPlayed(progress), SONG_LIBRARY.length);
    case 'all-voices':
      return of(new Set(stats.genresPlayed.map((g) => GENRE_VOICE_MAP[g] ?? 'piano')).size, VOICES);
    case 'level-5':
    case 'level-10':
      return `you are level ${level}`;
    default:
      return null;
  }
}
