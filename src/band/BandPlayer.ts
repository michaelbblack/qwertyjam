// Plays every part of an imported tab except the one the player has taken,
// and reports where the music is so the game can stay locked to it.
import * as alphaTab from '@coderline/alphatab';
import soundFontUrl from '@coderline/alphatab/soundfont/sonivox.sf2?url';
import musicFontUrl from '@coderline/alphatab/font/Bravura.woff2?url';
import type { BandSession } from '../game/GameController';
import type { Song } from '../data/songs/types';
import { createTabSettings, type ImportedTab } from './tabImport';

type ClockState = 'stopped' | 'leadIn' | 'playing' | 'paused';

// How hard the clock is pulled toward each position report from the synth (0-1)
const CLOCK_CORRECTION = 0.2;
// A gap this large between our clock and the synth means a real jump, not jitter
const CLOCK_SNAP_SEC = 0.25;
const READY_TIMEOUT_MS = 30000;

export class BandPlayer implements BandSession {
  private api: alphaTab.AlphaTabApi;
  private loadedScore: alphaTab.model.Score | null = null;
  private resolveTab: (tabId: string) => ImportedTab | undefined;

  private state: ClockState = 'stopped';
  private resumeTo: 'leadIn' | 'playing' = 'playing';
  private speed = 1;
  // Song time (seconds, 1x timeline) at wall-clock time anchorStamp
  private anchorSec = 0;
  private anchorStamp = 0;
  // Where in the song the music comes in once the lead-in runs out
  private entrySec = 0;
  // Last time handed out; small corrections must never make the highway step backwards
  private floorSec = -Infinity;
  // The audio pipeline takes ~half a second to get going the first time it plays
  private warmedUp = false;

  constructor(resolveTab: (tabId: string) => ImportedTab | undefined) {
    this.resolveTab = resolveTab;

    // The engine needs an element to attach to. Nothing is shown in it, but it has to
    // count as visible or the engine waits for it before loading anything.
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed;left:-20000px;top:0;width:800px;height:600px;overflow:hidden;pointer-events:none;opacity:0';
    document.body.appendChild(host);

    const settings = createTabSettings();
    settings.core.smuflFontSources = new Map([[alphaTab.FontFileFormat.Woff2, musicFontUrl]]);
    settings.core.enableLazyLoading = true;
    settings.display.barCount = 1; // we only want the audio; lay out as little notation as possible
    settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
    settings.player.soundFont = soundFontUrl;
    settings.player.enableCursor = false;
    settings.player.enableUserInteraction = false;
    settings.player.scrollMode = alphaTab.ScrollMode.Off;

    this.api = new alphaTab.AlphaTabApi(host, settings);
    this.api.midiLoaded.on(() => {
      this.loadedScore = this.api.score;
    });
    // On every position report the engine searches for the notation cursor's beat. We show
    // no notation, so that search never succeeds, and on long songs it is slow enough to
    // starve the audio. Nothing here needs it, so answer "no beat" straight away.
    this.api.midiLoad.on(() => {
      const lookup = this.api.tickCache;
      if (lookup) lookup.findBeatWithChecker = () => null;
    });
    // The synth reports playback time: one second per real second at any speed, so its
    // timeline is the song's stretched by 1/speed. Convert to song time before using it.
    this.api.playerPositionChanged.on((e) => this.onPosition((e.currentTime / 1000) * this.speed, e.isSeek));
    this.api.error.on((e) => console.error('Band engine error:', e));
  }

  async prepare(song: Song): Promise<void> {
    if (!song.band) throw new Error('Song has no band');
    const tab = this.resolveTab(song.band.tabId);
    if (!tab) throw new Error('The tab for this song is no longer loaded — import the file again');

    this.stop();

    if (this.api.score !== tab.score) {
      this.loadedScore = null;
      this.api.renderScore(tab.score, [song.band.trackIndex]);
    }
    await this.waitUntil(() => this.api.isReadyForPlayback && this.loadedScore === tab.score);

    // Everyone plays except the part the player has taken
    const taken = tab.score.tracks.filter(t => t.index === song.band!.trackIndex);
    const others = tab.score.tracks.filter(t => t.index !== song.band!.trackIndex);
    this.api.changeTrackSolo(tab.score.tracks, false);
    this.api.changeTrackMute(others, false);
    this.api.changeTrackMute(taken, true);
    this.api.isLooping = false;
    this.api.playbackRange = null;

    await this.warmUp();
  }

  // Play silently for a moment so the first real start isn't delayed by the cold audio pipeline
  private async warmUp(): Promise<void> {
    if (this.warmedUp) return;
    const volume = this.api.masterVolume;
    this.api.masterVolume = 0;
    this.api.play();
    try {
      await this.waitUntil(() => this.api.timePosition > 0, 3000);
    } catch {
      // Not fatal: the clock still follows the synth, the first start is just less smooth
    }
    this.api.stop();
    this.api.masterVolume = volume;
    this.warmedUp = true;
  }

  private waitUntil(condition: () => boolean, timeoutMs = READY_TIMEOUT_MS): Promise<void> {
    return new Promise((resolve, reject) => {
      const started = performance.now();
      const check = () => {
        if (condition()) return resolve();
        if (performance.now() - started > timeoutMs) {
          return reject(new Error('The band took too long to load'));
        }
        setTimeout(check, 30);
      };
      check();
    });
  }

  start(leadInSec: number, fromSec = 0): void {
    this.entrySec = Math.max(0, fromSec);
    // Cue the synth up now so the seek has settled by the time it has to play
    // (its positions are in playback time, i.e. song time / speed)
    this.api.timePosition = (this.entrySec * 1000) / this.speed;
    // Song time runs at `speed` per real second, so this much song time is leadInSec of real time
    this.anchorSec = this.entrySec - leadInSec * this.speed;
    this.anchorStamp = performance.now();
    this.floorSec = -Infinity;
    this.state = 'leadIn';
  }

  pause(): void {
    if (this.state !== 'leadIn' && this.state !== 'playing') return;
    this.anchorSec = this.currentSec();
    this.resumeTo = this.state;
    if (this.state === 'playing') this.api.pause();
    this.state = 'paused';
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.anchorStamp = performance.now();
    this.state = this.resumeTo;
    if (this.state === 'playing') this.api.play();
  }

  stop(): void {
    if (this.state === 'stopped') return;
    this.state = 'stopped';
    this.api.stop();
  }

  setSpeed(speed: number): void {
    const now = this.currentSec();
    this.speed = speed;
    this.api.playbackSpeed = speed;
    this.anchorSec = now;
    this.anchorStamp = performance.now();
  }

  setMetronome(on: boolean): void {
    this.api.metronomeVolume = on ? 1 : 0;
  }

  setVolume(volume: number): void {
    this.api.masterVolume = Math.max(0, Math.min(1, volume));
  }

  private currentSec(): number {
    if (this.state === 'paused' || this.state === 'stopped') return this.anchorSec;
    return this.anchorSec + ((performance.now() - this.anchorStamp) / 1000) * this.speed;
  }

  getSongTime(): number {
    let sec = this.currentSec();
    // The lead-in has run out: start the music. From here the synth corrects the clock.
    if (this.state === 'leadIn' && sec >= this.entrySec) {
      this.state = 'playing';
      this.api.play();
    }
    if (this.state === 'leadIn' || this.state === 'playing') {
      sec = Math.max(sec, this.floorSec);
      this.floorSec = sec;
    }
    return sec;
  }

  // The synth reports its position every few milliseconds. Between reports we run on
  // the wall clock; each report nudges us toward where the audio really is.
  // synthSec is already converted to song time.
  private onPosition(synthSec: number, isSeek: boolean): void {
    if (this.state !== 'playing') return;
    const predicted = this.currentSec();
    const error = synthSec - predicted;
    if (isSeek || Math.abs(error) > CLOCK_SNAP_SEC) {
      // A real jump (seek, loop, long stall): follow it, even backwards
      this.anchorSec = synthSec;
      this.floorSec = synthSec;
    } else {
      this.anchorSec = predicted + error * CLOCK_CORRECTION;
    }
    this.anchorStamp = performance.now();
  }
}
