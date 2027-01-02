import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SONG_LIBRARY } from '../../src/data/songs';
import type { Song } from '../../src/data/songs/types';
import type { GameResults } from '../../src/game/GameController';
import { loadProgress, recordGameResult, voicesHeard } from '../../src/game/progression';
import { getBestGradeForSong, getRecord, saveResult } from '../../src/game/records';
import { loadSettings } from '../../src/game/settings';

let saved: Record<string, string>;
beforeEach(() => {
  saved = {};
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => (saved[k] = v),
  });
});

function finish(song: Song, more: Partial<GameResults> = {}): string[] {
  const score = { score: 1000, combo: 4, maxCombo: 4, perfects: 2, greats: 2, goods: 0, misses: 1, totalNotes: 5, accuracy: 70 };
  return recordGameResult({ song, layerIndex: 0, score, grade: 'C', speed: 1, timeline: [], duration: 10, ...more }).newAchievements.map((a) => a.id);
}
const imported = (voice: Song['voice']): Song => ({ ...SONG_LIBRARY[0], id: `tab:x:${voice}`, genre: 'Imported', voice });

describe('achievements', () => {
  it('gives each one once', () => {
    expect(finish(SONG_LIBRARY[0])).toEqual(['first-song']);
    expect(finish(SONG_LIBRARY[0])).toEqual([]);
  });

  it('can complete Crate Digger with the songs that ship', () => {
    expect(SONG_LIBRARY.flatMap((s) => finish(s))).toContain('explorer');
  });

  it('counts the voice an imported part is played with', () => {
    const earned = (['piano', 'pluck', 'organ', 'pad'] as const).map((v) => finish(imported(v)).includes('all-voices'));
    expect(earned).toEqual([false, false, false, true]);
  });
});

describe('saves from older versions', () => {
  it('load without the newer fields', () => {
    saved['keytar-progress-v1'] = JSON.stringify({ xp: 3000, stats: { plays: 9, genresPlayed: ['Rock', 'Folk'] }, achievements: { 'first-song': 1 } });
    const progress = loadProgress();
    expect(progress).toMatchObject({ xp: 3000, stats: { plays: 9, voicesPlayed: [] } });
    expect(voicesHeard(progress.stats)).toBe(2);
    saved['keytar-settings-v1'] = JSON.stringify({ volume: 0.3, scrollSpeed: 1.2 });
    expect(loadSettings()).toMatchObject({ volume: 0.3, scrollSpeed: 1.2, houseLights: 0.85, reduceMotion: 'system' });
  });

  it('do not stop the game when they are damaged', () => {
    for (const key of ['keytar-progress-v1', 'keytar-settings-v1', 'keytar-records-v1']) saved[key] = '{oops';
    expect(loadProgress().xp).toBe(0);
    expect(loadSettings().volume).toBe(0.8);
    expect(getRecord('a', 0)).toBeNull();
  });
});

describe('records', () => {
  const run = (score: number, accuracy: number, grade: 'S' | 'B') => ({ score, accuracy, grade, maxCombo: 5, fullCombo: false });

  it('keep the best of each run and say what is new', () => {
    expect(saveResult('a', 0, run(100, 80, 'B'))).toMatchObject({ firstPlay: true });
    expect(saveResult('a', 0, run(90, 96, 'S'))).toMatchObject({ firstPlay: false, newBestScore: false, newBestAccuracy: true });
    expect(getRecord('a', 0)).toMatchObject({ score: 100, accuracy: 96, grade: 'S', plays: 2 });
    expect(getBestGradeForSong('a', 2)).toBe('S');
    expect(getRecord('a', 1)).toBeNull();
  });
});
