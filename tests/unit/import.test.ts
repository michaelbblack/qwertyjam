import { beforeAll, describe, expect, it } from 'vitest';
import { buildSongForTrack } from '../../src/band/autoChart';
import { importTab, type ImportedTab } from '../../src/band/tabImport';
import type { Song } from '../../src/data/songs/types';
import { BASS_NOTES, makeTab, TAB_NAME, VOCAL_BARS, VOCAL_NOTES } from '../support/tab';

describe('importing a Guitar Pro file', () => {
  let bytes: Uint8Array;
  let tab: ImportedTab;
  beforeAll(() => {
    bytes = makeTab();
    tab = importTab(bytes, TAB_NAME);
  });

  it('reads the title, the players and the key', () => {
    expect(tab).toMatchObject({ title: 'Test Tune', artist: 'Nobody', tempo: 120, keyName: 'C major' });
    expect(tab.tracks.map((t) => [t.name, t.noteCount, t.looksVocal])).toEqual([
      ['Lead Vocals', VOCAL_NOTES, true],
      ['Bass', BASS_NOTES, false],
    ]);
  });

  it('puts every note at the time it sounds', () => {
    const times = tab.lines.get(0)!.slice(0, 9).map((n) => n.time);
    [0, 0.5, 1, 1.5, 2, 2.25, 2.5, 3, 4].forEach((t, i) => expect(times[i]).toBeCloseTo(t, 2));
    expect(tab.beatGrid.length).toBe(32);
    expect(tab.beatGrid.filter((b) => b.bar).length).toBe(8);
  });

  it('gives the same file the same id, so saved scores still match', () => {
    expect(importTab(bytes, 'renamed.gp').id).toBe(tab.id);
  });

  it('refuses a file that is not a tab', () => {
    expect(() => importTab(new Uint8Array(200).fill(7), 'junk.gp5')).toThrow();
  });

  describe('the chart made from a part', () => {
    const full = (song: Song) => song.layers[song.layers.length - 1].notes;

    it('keeps every note and its pitch in the hardest layer', () => {
      const notes = full(buildSongForTrack(tab, 0));
      expect(notes.slice(0, VOCAL_BARS.length).map((n) => n.note)).toEqual(VOCAL_BARS);
      expect(notes).toHaveLength(VOCAL_NOTES);
    });

    it('shows a key that really plays the note, with Shift only for notes outside the scale', () => {
      for (const track of [0, 1]) {
        const song = buildSongForTrack(tab, track);
        for (const layer of song.layers) {
          for (const n of layer.notes) {
            expect(song.keymap![n.key!]).toBe(n.note);
            expect(n.key!.startsWith('shift+')).toBe(n.note.includes('#'));
          }
        }
      }
    });

    it('has fewer notes the easier the layer', () => {
      const sizes = buildSongForTrack(tab, 1).layers.map((l) => l.notes.length);
      expect(sizes.length).toBeGreaterThan(1);
      expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
      expect(sizes.at(-1)).toBe(BASS_NOTES);
    });
  });
});
