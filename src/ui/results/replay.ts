// Plays a stretch of the run back as it was played: hits sound, misses thud, and the key report lights along.
import { baseKey } from '../../data/keymap';
import type { AudioEngine } from '../../engine/AudioEngine';
import type { ResultRun } from './run';

export type LitKeys = Record<string, 1 | 2>; // 1 hit, 2 missed

const HIT_LIGHT_MS = 150;
const MISS_LIGHT_MS = 260;
const LONGEST_NOTE_SEC = 0.6;

export class Replay {
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private lit: LitKeys = {};
  private from: { time: number; clock: number } | null = null;
  private readonly run: ResultRun;
  private readonly audio: AudioEngine;
  private readonly onLight: (lit: LitKeys) => void;

  constructor(run: ResultRun, audio: AudioEngine, onLight: (lit: LitKeys) => void) {
    this.run = run;
    this.audio = audio;
    this.onLight = onLight;
  }

  // Where the replay is, in song seconds, or null when nothing plays
  position(): number | null {
    return this.from && this.from.time + ((performance.now() - this.from.clock) / 1000) * this.run.speed;
  }

  play(first: number, songSec: number, velocity: number): void {
    this.stop();
    const { notes, speed } = this.run;
    const start = notes[first]?.time;
    if (start === undefined) return;
    this.from = { time: start, clock: performance.now() };
    for (let i = first; i < notes.length && notes[i].time - start <= songSec; i++) {
      const note = notes[i];
      this.after(((note.time - start) / speed) * 1000, () => {
        if (note.hit) this.audio.playNote(note.pitch, Math.min(LONGEST_NOTE_SEC, note.duration / speed), velocity);
        else this.audio.playMissSound();
        if (note.key) this.light(baseKey(note.key), note.hit);
      });
    }
    this.after((songSec / speed) * 1000 + 100, () => {
      this.from = null;
    });
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.from = null;
    if (Object.keys(this.lit).length === 0) return;
    this.lit = {};
    this.onLight(this.lit);
  }

  private light(key: string, hit: boolean): void {
    this.lit[key] = hit ? 1 : 2;
    this.onLight(this.lit);
    this.after(hit ? HIT_LIGHT_MS : MISS_LIGHT_MS, () => {
      delete this.lit[key];
      this.onLight(this.lit);
    });
  }

  private after(ms: number, act: () => void): void {
    this.timers.push(setTimeout(act, ms));
  }
}
