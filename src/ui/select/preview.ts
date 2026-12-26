// Plays the opening of the selected part quietly and shows which keys it lands on. Lives outside React state:
// the canvases listen to it and repaint themselves.
import { useGameStore } from '../../game/store';
import type { Song } from '../../data/songs/types';
import type { TimedNote } from './chart';

const SETTLE_MS = 300; // nothing plays while someone is still moving through the list
const LENGTH_SEC = 4.2;
const MOST_NOTES = 22;
const LIGHT_MS = 170;
const LONGEST_NOTE_SEC = 0.5;
const VELOCITY = 0.28;

export class Preview {
  lit: Record<string, 1> = {};
  time: number | null = null; // song time of the note last played, or null when silent

  private timers: ReturnType<typeof setTimeout>[] = [];
  private listeners = new Set<() => void>();
  private playing = false;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  cue(song: Song, notes: TimedNote[]): void {
    this.stop();
    if (notes.length > 0) this.timers.push(setTimeout(() => void this.play(song, notes), SETTLE_MS));
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.playing) useGameStore.getState().controller.audioEngine.releaseAll();
    this.playing = false;
    if (this.time === null) return;
    this.lit = {};
    this.time = null;
    this.changed();
  }

  private async play(song: Song, notes: TimedNote[]): Promise<void> {
    const { audioEngine } = useGameStore.getState().controller;
    const timers = this.timers;
    if (!audioEngine.isReady() && navigator.userActivation?.hasBeenActive) {
      try {
        await audioEngine.init();
      } catch (e) {
        console.warn('No sound for the preview:', e);
      }
      if (timers !== this.timers) return; // stopped meanwhile
    }
    if (audioEngine.isReady()) {
      if (song.voice) audioEngine.setVoice(song.voice);
      else audioEngine.setVoiceForGenre(song.genre);
    }
    this.playing = true;
    const start = notes[0].time;
    const opening = notes.filter((n) => n.time < start + LENGTH_SEC).slice(0, MOST_NOTES);
    // Not ready means the browser has not allowed sound yet: the keys still light
    for (const n of opening) {
      timers.push(setTimeout(() => {
        audioEngine.playNote(n.note, Math.min(LONGEST_NOTE_SEC, n.duration), VELOCITY);
        this.lit[n.key] = 1;
        this.time = n.time;
        this.changed();
        timers.push(setTimeout(() => {
          delete this.lit[n.key];
          this.changed();
        }, LIGHT_MS));
      }, (n.time - start) * 1000));
    }
  }

  private changed(): void {
    this.listeners.forEach((l) => l());
  }
}
