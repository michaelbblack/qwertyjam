import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController, type NoteHitEvent } from '../../src/game/GameController';
import type { Song } from '../../src/data/songs/types';
import { FakeBand, makeSong, silentAudio, World } from '../support/harness';

vi.mock('../../src/engine/AudioEngine', async () => {
  const { silentAudio } = await import('../support/harness');
  return {
    GENRE_VOICE_MAP: {},
    AudioEngine: class {
      constructor() {
        return silentAudio();
      }
    },
  };
});

let world: World;
beforeEach(() => {
  world = new World();
});

async function play(song: Song, options: { speed?: number; offsetMs?: number } = {}) {
  const c = new GameController();
  c.bandProvider = async () => new FakeBand(world);
  await c.loadSong(song, 0);
  c.setSpeed(options.speed ?? 1);
  c.inputOffsetMs = options.offsetMs ?? 0;
  await c.startGame();
  const hits: NoteHitEvent[] = [];
  c.on((e) => e.type === 'noteHit' && hits.push(e.data as NoteHitEvent));
  const audio = c.audioEngine as unknown as ReturnType<typeof silentAudio>;
  for (const spy of ['attackNote', 'playOffTimeSound', 'releaseNote', 'releaseAll']) audio[spy].mockClear();
  return { c, hits, audio };
}

// C4 is A on the built-in layout, one note a second
const slow = makeSong(Array.from({ length: 6 }, (_, i) => ({ note: 'C4', beat: i * 2 + 2, duration: 1 })));

describe('pressing a key', () => {
  it('grades by distance from the note, and says early or late', async () => {
    const { c, hits } = await play(slow);
    for (const [i, slip] of [0, -0.06, 0.1].entries()) {
      world.runTo(c, 1 + i + slip);
      world.press('KeyA');
    }
    expect(hits.map((h) => h.grade)).toEqual(['perfect', 'great', 'good']);
    expect(hits[1].deltaMs).toBeLessThan(0);
    expect(hits[2].deltaMs).toBeGreaterThan(0);
  });

  it('always sounds the note, and adds a thud when it was off time', async () => {
    const { c, hits, audio } = await play(slow);
    world.runTo(c, 1 - 0.3);
    world.press('KeyA');
    expect(hits[0].grade).toBe('miss');
    expect(audio.attackNote).toHaveBeenCalledWith('C4', expect.any(Number));
    expect(audio.playOffTimeSound).toHaveBeenCalledOnce();
    world.runTo(c, 2);
    world.press('KeyA');
    expect(audio.attackNote).toHaveBeenCalledTimes(2);
    expect(audio.playOffTimeSound).toHaveBeenCalledOnce();
  });

  it('sounds a wrong key too, without touching the score', async () => {
    const { c, hits, audio } = await play(slow);
    world.runTo(c, 1);
    world.press('KeyG');
    expect(audio.attackNote).toHaveBeenCalledWith('G4', expect.any(Number));
    expect(hits).toEqual([]);
    expect(c.scoreEngine.getState().totalNotes).toBe(0);
  });

  it('releases the right note when Shift comes up before the letter', async () => {
    const song = makeSong([{ note: 'C#4', beat: 2, duration: 1, key: 'shift+a' }, { note: 'C4', beat: 20, duration: 1, key: 'a' }], {
      keymap: { a: 'C4', 'shift+a': 'C#4' },
    });
    const { c, hits, audio } = await play(song);
    world.runTo(c, 1);
    world.key('keydown', 'KeyA', true);
    world.key('keyup', 'KeyA', false);
    expect(hits[0].grade).toBe('perfect');
    expect(audio.releaseNote).toHaveBeenCalledWith('C#4');
  });

  it('allows for the input offset', async () => {
    const { c, hits } = await play(slow, { offsetMs: 80 });
    world.runTo(c, 1.08);
    world.press('KeyA');
    expect(hits[0]).toMatchObject({ grade: 'perfect' });
  });
});

describe('a run', () => {
  it('goes quiet when paused and when left', async () => {
    const { c, audio } = await play(slow);
    world.runTo(c, 1);
    world.key('keydown', 'KeyA');
    c.pause();
    expect(audio.releaseAll).toHaveBeenCalled();
    audio.releaseAll.mockClear();
    c.quit();
    expect(audio.releaseAll).toHaveBeenCalled();
    expect(c.getState()).toBe('idle');
  });

  it('does not let a held key ring on into the next song', async () => {
    const { c, audio } = await play(slow);
    world.runTo(c, 11);
    world.key('keydown', 'KeyA');
    world.run(5);
    expect(c.getState()).toBe('results');
    expect(audio.releaseAll).toHaveBeenCalled();
    audio.releaseAll.mockClear();
    await c.loadSong(slow, 0);
    expect(audio.releaseAll).toHaveBeenCalled();
  });

  it('counts unplayed notes as misses and ends in results', async () => {
    const { c } = await play(slow);
    world.runTo(c, 1);
    world.press('KeyA');
    world.run(20);
    expect(c.getState()).toBe('results');
    expect(c.getResults()!.score).toMatchObject({ perfects: 1, misses: 5, totalNotes: 6 });
  });
});

// A note every 300 ms, mostly the same key: the shape where resuming used to cost the combo
const dense = (inSeconds: boolean) =>
  Array.from({ length: 60 }, (_, i) => {
    const scale = inSeconds ? 0.5 : 1; // at 120 BPM
    return { note: i % 7 === 6 ? 'D4' : 'C4', beat: (i * 0.6 + 4) * scale, duration: 0.3 * scale };
  });
const codeFor = (note: string) => (note === 'C4' ? 'KeyA' : 'KeyS');

describe('resuming from a pause', () => {
  const cases = [false, true].flatMap((band) => [0.5, 1, 1.5].flatMap((speed) => [0, 80].map((offsetMs) => ({ band, speed, offsetMs }))));

  it.each(cases)('rewinds without costing anything (band $band, $speed x, offset $offsetMs ms)', async ({ band, speed, offsetMs }) => {
    const song = makeSong(dense(band), band ? { timeBase: 'seconds', band: { tabId: 't', trackIndex: 0 } } : {});
    const late = offsetMs / 1000;
    for (const last of [8, 14, 20, 29]) {
      for (const slip of [0, -0.05, 0.05]) {
        const { c } = await play(song, { speed, offsetMs });
        const notes = c.timingEngine.noteSchedule;
        for (let k = 0; k <= last; k++) {
          world.runTo(c, notes[k].time + late);
          world.press(codeFor(notes[k].note));
        }
        world.runTo(c, notes[last].time + 0.05 + late);
        const stoppedAt = c.timingEngine.getCurrentTime();
        const { combo } = c.scoreEngine.getState();

        c.pause();
        world.now += 3;
        c.resumeWithRunUp();
        const from = c.timingEngine.getCurrentTime();
        expect(stoppedAt - from).toBeGreaterThan(1.6 - 1e-6);

        // Pausing again during the run-up comes back to the same place
        world.run(0.6);
        c.pause();
        c.resumeWithRunUp();
        expect(c.timingEngine.getCurrentTime()).toBeCloseTo(from, 6);
        expect(c.runUpUntil).toBe(stoppedAt);

        // Playing along with the notes already played is free
        for (let k = 0; k <= last; k++) {
          if (notes[k].time + slip + late <= from + 0.02) continue;
          world.runTo(c, notes[k].time + slip + late);
          world.press(codeFor(notes[k].note));
        }
        expect(c.scoreEngine.getState()).toMatchObject({ combo, misses: 0 });
        expect(notes[last + 1].hit).toBe(false);

        // And the next real one still counts
        world.runTo(c, notes[last + 1].time + late);
        world.press(codeFor(notes[last + 1].note));
        expect(notes[last + 1].grade).toBe('perfect');
        c.quit();
      }
    }
  });
});
