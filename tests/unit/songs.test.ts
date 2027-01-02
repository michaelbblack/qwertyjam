import { describe, expect, it } from 'vitest';
import { baseKey, buildScaleKeymap, DEFAULT_KEYMAP, getRowKeys, SCALE_ROWS, SHIFT_PREFIX } from '../../src/data/keymap';
import { SONG_LIBRARY } from '../../src/data/songs';
import { GENRE_VOICE_MAP } from '../../src/engine/AudioEngine';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pitch = (note: string) => {
  const [, name, octave] = /^([A-G]#?)(-?\d+)$/.exec(note)!;
  return NAMES.indexOf(name) + 12 * Number(octave);
};

// The idea the whole game rests on: the keyboard is the instrument, so right and up always mean higher
describe('pitch follows the keyboard', () => {
  const layouts = {
    'built-in': DEFAULT_KEYMAP,
    major: buildScaleKeymap(48, [0, 2, 4, 5, 7, 9, 11]),
    minor: buildScaleKeymap(45, [0, 2, 3, 5, 7, 8, 10]),
  };

  it.each(Object.entries(layouts))('%s: every key sounds higher than the one to its left', (_, keymap) => {
    for (const row of SCALE_ROWS) {
      const pitches = getRowKeys(row).map((k) => pitch(keymap[k]));
      for (let i = 1; i < pitches.length; i++) expect(pitches[i]).toBeGreaterThan(pitches[i - 1]);
    }
  });

  it.each(Object.entries(layouts))('%s: each row is an octave above the row below', (_, keymap) => {
    for (let r = 1; r < SCALE_ROWS.length; r++) {
      const below = getRowKeys(SCALE_ROWS[r - 1]);
      getRowKeys(SCALE_ROWS[r]).forEach((k, i) => expect(pitch(keymap[k]) - pitch(keymap[below[i]])).toBe(12));
    }
  });

  it('Shift raises a key by one semitone', () => {
    for (const row of SCALE_ROWS) {
      for (const k of getRowKeys(row)) expect(pitch(layouts.major[SHIFT_PREFIX + k]) - pitch(layouts.major[k])).toBe(1);
    }
  });
});

describe('the built-in songs', () => {
  it('have ids of their own', () => {
    expect(new Set(SONG_LIBRARY.map((s) => s.id)).size).toBe(SONG_LIBRARY.length);
  });

  it.each(SONG_LIBRARY.map((s) => [s.title, s] as const))('%s can be played', (_, song) => {
    const playable = new Set(Object.values(DEFAULT_KEYMAP));
    expect(GENRE_VOICE_MAP).toHaveProperty(song.genre);
    expect(song.layers.length).toBeGreaterThan(0);
    for (const { notes } of song.layers) {
      expect(notes.length).toBeGreaterThan(0);
      notes.forEach((n, i) => {
        expect(playable).toContain(n.note);
        if (n.key) expect(DEFAULT_KEYMAP[baseKey(n.key)]).toBe(n.note);
        expect(n.duration).toBeGreaterThan(0);
        if (i > 0) expect(n.beat).toBeGreaterThanOrEqual(notes[i - 1].beat);
      });
    }
  });
});
