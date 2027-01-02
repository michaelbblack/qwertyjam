// The real GameController on a clock the test turns by hand, with no sound and no screen
import { vi } from 'vitest';
import type { BandSession, GameController } from '../../src/game/GameController';
import type { Song, SongNote } from '../../src/data/songs/types';

export class World {
  now = 0;
  private frame: (() => void) | null = null;
  private listeners: Record<string, ((e: unknown) => void)[]> = {};

  constructor() {
    vi.stubGlobal('window', {
      addEventListener: (type: string, f: (e: unknown) => void) => (this.listeners[type] ??= []).push(f),
      removeEventListener: (type: string, f: unknown) => {
        this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== f);
      },
    });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
      this.frame = f;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => (this.frame = null));
    vi.stubGlobal('performance', { now: () => this.now * 1000 });
    // Timeouts only pace the countdown, so let them fire at once
    vi.stubGlobal('setTimeout', (f: () => void) => {
      queueMicrotask(f);
      return 1;
    });
    vi.stubGlobal('clearTimeout', () => {});
  }

  run(seconds: number): void {
    const end = this.now + seconds;
    while (this.now < end - 1e-9) {
      this.now = Math.min(end, this.now + 1 / 120);
      const frame = this.frame;
      this.frame = null;
      frame?.();
    }
  }

  key(type: 'keydown' | 'keyup', code: string, shiftKey = false): void {
    const event = { code, key: code.at(-1)!.toLowerCase(), shiftKey, repeat: false, preventDefault() {} };
    for (const f of [...(this.listeners[type] ?? [])]) f(event);
  }

  press(code: string, shiftKey = false): void {
    this.key('keydown', code, shiftKey);
    this.key('keyup', code, shiftKey);
  }

  // Let the game run until its own clock says `time`
  runTo(c: GameController, time: number): void {
    this.run(time - c.timingEngine.getCurrentTime());
  }
}

// Keeps time the way BandPlayer does, without a synth
export class FakeBand implements BandSession {
  private at = 0;
  private since = 0;
  private speed = 1;
  private on = false;
  private world: World;
  constructor(world: World) {
    this.world = world;
  }
  async prepare(): Promise<void> {}
  setMetronome(): void {}
  setVolume(): void {}
  setSpeed(speed: number): void {
    this.speed = speed;
  }
  start(leadIn: number, from = 0): void {
    this.at = from - leadIn * this.speed;
    this.since = this.world.now;
    this.on = true;
  }
  pause(): void {
    this.at = this.getSongTime();
    this.on = false;
  }
  resume(): void {
    this.since = this.world.now;
    this.on = true;
  }
  stop(): void {
    this.on = false;
  }
  getSongTime(): number {
    return this.on ? this.at + (this.world.now - this.since) * this.speed : this.at;
  }
}

export function makeSong(notes: SongNote[], more: Partial<Song> = {}): Song {
  return {
    id: 'test', title: 'Test', artist: '', bpm: 120, timeSignature: [4, 4], genre: 'Rock', difficulty: 1,
    layers: [{ name: 'Melody', notes }],
    ...more,
  };
}

// Stands in for the synth: every method is a spy
export function silentAudio(): Record<string, ReturnType<typeof vi.fn>> {
  const spies: Record<string, ReturnType<typeof vi.fn>> = {};
  return new Proxy(spies, {
    get(target, name) {
      if (typeof name !== 'string' || name === 'then') return undefined;
      return (target[name] ??= vi.fn());
    },
  });
}
