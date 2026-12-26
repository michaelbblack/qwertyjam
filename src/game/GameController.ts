import { AudioEngine } from '../engine/AudioEngine';
import { TimingEngine, type TimingGrade } from '../engine/TimingEngine';
import { ScoreEngine, type ScoreState, type LetterGrade } from '../engine/ScoreEngine';
import { InputHandler, type KeyEvent } from './InputHandler';
import { DEFAULT_KEYMAP, buildNoteToKeysMap, baseKey, type KeyMapping } from '../data/keymap';
import { songTimingBpm, type Song } from '../data/songs/types';

// The band that plays the other parts of an imported song. It owns the clock:
// the game follows wherever the music actually is.
export interface BandSession {
  prepare(song: Song): Promise<void>;
  // Begin after leadInSec of silence, with the music entering at fromSec into the song
  start(leadInSec: number, fromSec?: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  setSpeed(speed: number): void;
  setMetronome(on: boolean): void;
  setVolume(volume: number): void;
  // Seconds on the song's 1x timeline; negative during the lead-in
  getSongTime(): number;
}

// Real seconds of empty highway before an imported song's music starts
export const BAND_LEAD_IN_SEC = 2.5;
// If the player's part enters later than this, skip ahead instead of sitting through the intro
const INTRO_SKIP_THRESHOLD_SEC = 10;
// ...to the bar line at least this long before their first note
const INTRO_RUN_UP_SEC = 5;

// Resuming from a pause: at least this many real seconds of run-up before play picks up again
const MIN_RUN_UP_SEC = 1.6;
// The band needs a moment to seek before it sounds
const BAND_SEEK_SEC = 0.35;
// Same as the widest hit window in TimingEngine
const HIT_WINDOW_SEC = 0.13;

// Where in the song the band should come in for this layer
export function bandEntryPoint(song: Song, layerIndex: number): number {
  const first = song.layers[layerIndex]?.notes[0];
  if (!first || first.beat < INTRO_SKIP_THRESHOLD_SEC) return 0;
  const target = first.beat - INTRO_RUN_UP_SEC;
  let entry = 0;
  for (const line of song.beatGrid ?? []) {
    if (line.time > target) break;
    if (line.bar) entry = line.time;
  }
  // No bar lines to snap to: just start the run-up where it falls
  return entry > 0 ? entry : target;
}

export type GameState = 'idle' | 'loading' | 'countdown' | 'playing' | 'paused' | 'results';

export interface GameEvent {
  type: 'noteHit' | 'noteMiss' | 'comboMilestone' | 'stateChange' | 'scoreUpdate';
  data?: unknown;
}

export type GameEventCallback = (event: GameEvent) => void;

export interface NoteHitEvent {
  noteIndex: number;
  grade: TimingGrade;
  deltaMs: number;
  note: string;
  key: string;
}

export interface GameResults {
  song: Song;
  layerIndex: number;
  score: ScoreState;
  grade: LetterGrade;
  speed: number;
  // Per-note outcomes for the results timeline, in song order
  timeline: Array<{ time: number; grade: TimingGrade | null }>;
  duration: number;
}

export class GameController {
  readonly audioEngine: AudioEngine;
  readonly timingEngine: TimingEngine;
  readonly scoreEngine: ScoreEngine;
  readonly inputHandler: InputHandler;

  private state: GameState = 'idle';
  private currentSong: Song | null = null;
  private currentLayer = 0;
  private keymap: KeyMapping = DEFAULT_KEYMAP;
  private noteToKeys: Record<string, string[]>;
  private listeners: GameEventCallback[] = [];
  private animFrameId: number | null = null;
  private countdownTimer: ReturnType<typeof setTimeout> | null = null;
  private heldNotes: Map<string, string> = new Map(); // key -> note being sustained
  metronomeEnabled = false;
  inputOffsetMs = 0; // latency compensation: positive = inputs register late
  private lastMetronomeBeat = -1;
  // Loads the band on demand (the tab engine is large, so it is not bundled up front)
  bandProvider: (() => Promise<BandSession>) | null = null;
  private band: BandSession | null = null;
  private bandVolume = 0.8;
  // Bumped whenever a run is loaded or abandoned, so a stale countdown can't start playing
  private runId = 0;
  private bandMetronomeOn = false;
  // Schedule time at which play really resumes after a pause, or null. It stays set for one hit
  // window past that moment, and across another pause: it may move later, never earlier.
  runUpUntil: number | null = null;
  private pausedAt = 0; // schedule time when the show was paused

  constructor() {
    this.audioEngine = new AudioEngine();
    this.timingEngine = new TimingEngine(120);
    this.scoreEngine = new ScoreEngine();
    this.inputHandler = new InputHandler();
    this.noteToKeys = buildNoteToKeysMap(this.keymap);
  }

  getState(): GameState {
    return this.state;
  }

  private setState(newState: GameState): void {
    this.state = newState;
    this.emit({ type: 'stateChange', data: newState });
  }

  on(callback: GameEventCallback): () => void {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  getKeymap(): KeyMapping {
    return this.keymap;
  }

  // First key that plays a given note in the current layout
  getKeyForNote(note: string): string | null {
    return this.noteToKeys[note]?.[0] ?? null;
  }

  setBandVolume(volume: number): void {
    this.bandVolume = volume;
    this.band?.setVolume(volume);
  }

  async loadSong(song: Song, layerIndex = 0): Promise<void> {
    this.runId++;
    this.runUpUntil = null;
    this.setState('loading');

    // Release any sustained notes from a previous song, and silence a previous band
    this.audioEngine.releaseAll();
    this.heldNotes.clear();
    this.band?.stop();
    this.band = null;
    this.timingEngine.setClockSource(null);

    this.currentSong = song;
    this.currentLayer = layerIndex;

    const layer = song.layers[layerIndex];
    if (!layer) throw new Error(`Layer ${layerIndex} not found`);

    this.keymap = song.keymap ?? DEFAULT_KEYMAP;
    this.noteToKeys = buildNoteToKeysMap(this.keymap);

    await this.audioEngine.init();
    if (song.voice) this.audioEngine.setVoice(song.voice);
    else this.audioEngine.setVoiceForGenre(song.genre);

    if (song.band) {
      if (!this.bandProvider) throw new Error('This song needs the band engine, which is not available');
      const band = await this.bandProvider();
      await band.prepare(song);
      band.setVolume(this.bandVolume);
      this.band = band;
      this.timingEngine.setClockSource(() => band.getSongTime());
    }

    this.timingEngine.bpm = songTimingBpm(song);
    this.timingEngine.buildSchedule(layer.notes);
    this.scoreEngine.reset();

    this.setState('idle');
  }

  async startGame(): Promise<void> {
    if (!this.currentSong) throw new Error('No song loaded');

    await this.audioEngine.init();
    const run = this.runId;
    this.setState('countdown');

    // 3-2-1 countdown
    let count = 3;
    await new Promise<void>((resolve) => {
      const tick = () => {
        if (run !== this.runId) {
          resolve();
          return;
        }
        if (count <= 0) {
          this.audioEngine.playCountdownTick(true);
          resolve();
          return;
        }
        this.emit({ type: 'stateChange', data: `countdown:${count}` });
        this.audioEngine.playCountdownTick(false);
        count--;
        this.countdownTimer = setTimeout(tick, 700);
      };
      tick();
    });

    // The player quit (or loaded something else) during the countdown
    if (run !== this.runId) return;

    this.setState('playing');
    if (this.band) {
      this.band.setSpeed(this.timingEngine.speedMultiplier);
      this.bandMetronomeOn = this.metronomeEnabled;
      this.band.setMetronome(this.metronomeEnabled);
      this.band.start(BAND_LEAD_IN_SEC, bandEntryPoint(this.currentSong, this.currentLayer));
    }
    this.timingEngine.start();

    // Start input handling
    this.heldNotes.clear();
    this.lastMetronomeBeat = -100;
    this.inputHandler.start((event: KeyEvent) => {
      if (event.type === 'down') {
        this.handleKeyPress(event);
      } else if (event.type === 'up') {
        this.handleKeyRelease(event);
      }
    });

    // Start game loop
    this.gameLoop();
  }

  private handleKeyPress(event: KeyEvent): void {
    if (this.state !== 'playing') return;

    // Layouts without Shift variants treat Shift+key as the plain key
    const note = this.keymap[event.key] ?? this.keymap[baseKey(event.key)];
    if (!note) return;

    const currentTime = this.timingEngine.getCurrentTime() - this.inputOffsetMs / 1000;
    const result = this.mayGrade(note, currentTime) ? this.timingEngine.gradeInput(note, currentTime) : null;

    if (result) {
      const scoreState = this.scoreEngine.registerHit(result.grade);

      // Sustain: always start the note and track it for release, even off-time —
      // the melody keeps sounding; a separate thud marks the timing miss
      this.audioEngine.attackNote(note, result.grade === 'perfect' ? 0.8 : result.grade === 'miss' ? 0.5 : 0.6);
      this.heldNotes.set(event.key, note);
      if (result.grade === 'miss') {
        this.audioEngine.playOffTimeSound();
      }

      this.emit({
        type: 'noteHit',
        data: {
          noteIndex: result.noteIndex,
          grade: result.grade,
          deltaMs: result.deltaMs,
          note,
          key: event.key,
        } as NoteHitEvent,
      });

      this.emit({ type: 'scoreUpdate', data: scoreState });

      // Check combo milestones
      if (scoreState.combo > 0 && scoreState.combo % 25 === 0) {
        this.audioEngine.playComboSound(scoreState.combo);
        this.emit({ type: 'comboMilestone', data: scoreState.combo });
      }
    } else {
      // Key pressed but no matching note nearby — play sustained note (free play feel)
      this.audioEngine.attackNote(note, 0.3);
      this.heldNotes.set(event.key, note);
    }
  }

  // During a run-up the player is playing along with notes that are already judged. A press belongs to
  // the nearest note of its pitch: only a live note within the hit window may be graded.
  private mayGrade(note: string, time: number): boolean {
    if (this.runUpUntil === null || time >= this.runUpUntil + HIT_WINDOW_SEC) return true;
    const near = this.timingEngine.peekNearest(note, time);
    return near !== null && !near.judged && Math.abs(near.deltaMs) <= HIT_WINDOW_SEC * 1000;
  }

  private handleKeyRelease(event: KeyEvent): void {
    const note = this.heldNotes.get(event.key);
    if (note) {
      this.audioEngine.releaseNote(note);
      this.heldNotes.delete(event.key);
    }
  }

  private gameLoop = (): void => {
    if (this.state !== 'playing') return;

    // Metronome — the band clicks its own (it knows the song's real tempo changes)
    if (this.band) {
      if (this.metronomeEnabled !== this.bandMetronomeOn) {
        this.bandMetronomeOn = this.metronomeEnabled;
        this.band.setMetronome(this.metronomeEnabled);
      }
    } else if (this.metronomeEnabled) {
      const beat = Math.floor(this.timingEngine.getCurrentBeat());
      if (beat > this.lastMetronomeBeat) {
        this.lastMetronomeBeat = beat;
        const ts = this.currentSong?.timeSignature?.[0] ?? 4;
        this.audioEngine.playMetronomeTick(beat % ts === 0);
      }
    }

    if (this.runUpUntil !== null) {
      const heard = this.timingEngine.getCurrentTime() - this.inputOffsetMs / 1000;
      if (heard >= this.runUpUntil + HIT_WINDOW_SEC) this.runUpUntil = null;
    }

    // Check for missed notes
    const missed = this.timingEngine.checkMissedNotes();
    for (const noteIndex of missed) {
      const scoreState = this.scoreEngine.registerHit('miss');
      this.emit({
        type: 'noteMiss',
        data: { noteIndex },
      });
      this.emit({ type: 'scoreUpdate', data: scoreState });
    }

    // Check if song is complete
    const currentTime = this.timingEngine.getCurrentTime();
    const songDuration = this.timingEngine.getSongDuration();

    // With a band, let the last note ring out over the music instead of cutting on the final hit
    const finished = this.band
      ? currentTime >= songDuration
      : currentTime >= songDuration || this.timingEngine.isComplete();
    if (finished) {
      this.endGame();
      return;
    }

    this.animFrameId = requestAnimationFrame(this.gameLoop);
  };

  private endGame(): void {
    this.runUpUntil = null;
    this.inputHandler.stop();
    this.timingEngine.stop();
    this.band?.stop();
    this.audioEngine.releaseAll();
    this.heldNotes.clear();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.setState('results');
  }

  // Abandon the current run from any state (countdown, playing or paused) and go quiet
  quit(): void {
    this.runId++;
    this.runUpUntil = null;
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.inputHandler.stop();
    this.timingEngine.stop();
    this.band?.stop();
    this.audioEngine.releaseAll();
    this.heldNotes.clear();
    this.setState('idle');
  }

  getResults(): GameResults | null {
    if (!this.currentSong) return null;
    return {
      song: this.currentSong,
      layerIndex: this.currentLayer,
      score: this.scoreEngine.getState(),
      grade: this.scoreEngine.getLetterGrade(),
      speed: this.timingEngine.speedMultiplier,
      timeline: this.timingEngine.noteSchedule.map(n => ({ time: n.time, grade: n.grade })),
      duration: this.timingEngine.getSongDuration(),
    };
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.pausedAt = this.timingEngine.getCurrentTime(); // reads 0 once stopped
    this.inputHandler.stop();
    this.band?.pause();
    this.timingEngine.stop();
    this.audioEngine.releaseAll();
    this.heldNotes.clear();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.setState('paused');
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.setState('playing');
    this.band?.resume();
    this.timingEngine.resume();
    this.continuePlaying();
  }

  // Resume with a count-in: go back a few beats and let the notes already judged come past again.
  // Pausing again during the run-up lands on the same resume point, so it can be repeated freely.
  resumeWithRunUp(beats = 3): void {
    if (this.state !== 'paused' || !this.currentSong) return;
    const speed = this.timingEngine.speedMultiplier;
    const leadInEnd = this.band ? bandEntryPoint(this.currentSong, this.currentLayer) / speed : 0;
    if (this.runUpUntil === null && this.pausedAt <= leadInEnd) {
      this.resume();
      return;
    }

    const at = Math.max(this.pausedAt, this.runUpUntil ?? -Infinity);
    const run = Math.max((beats * 60) / (this.currentSong.bpm * speed), MIN_RUN_UP_SEC);
    this.runUpUntil = at;
    if (this.band) {
      // Too close to the top of the song to go back that far: wait out the difference in silence
      this.band.start(Math.max(BAND_SEEK_SEC, run - at), Math.max(0, at - run) * speed);
    } else {
      this.timingEngine.rewindPausedTo(at - run);
    }
    this.timingEngine.resume();
    this.lastMetronomeBeat = Math.floor(this.timingEngine.getCurrentBeat());
    this.setState('playing');
    this.continuePlaying();
  }

  private continuePlaying(): void {
    this.heldNotes.clear();
    this.inputHandler.start((event: KeyEvent) => {
      if (event.type === 'down') {
        this.handleKeyPress(event);
      } else if (event.type === 'up') {
        this.handleKeyRelease(event);
      }
    });
    this.gameLoop();
  }

  setSpeed(speed: number): void {
    this.timingEngine.setSpeed(speed);
    this.band?.setSpeed(this.timingEngine.speedMultiplier);
  }

  getCurrentSong(): Song | null {
    return this.currentSong;
  }

  getCurrentLayer(): number {
    return this.currentLayer;
  }

  dispose(): void {
    this.inputHandler.stop();
    this.timingEngine.stop();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
    }
    this.audioEngine.dispose();
  }
}
