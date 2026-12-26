// Stage foley for the interface: tape, latches, cases, lamps, crowd. All synthesised, on the same audio context as
// the synth. Played notes and the band never come from here.
import * as Tone from 'tone';
import { useGameStore } from '../../game/store';

const REVERB_SEC = 2.6;
const REVERB_SEND = 0.095;
// During a run the crowd and stage sounds sit well under the played notes
const IN_GAME_TRIM = 0.4;

interface Rig {
  ac: BaseAudioContext;
  master: GainNode; // follows settings.volume
  bus: AudioNode; // everything ends up here, through a compressor
  dry: GainNode; // short sounds: also feeds a little reverb
  noise: AudioBuffer;
}

let rig: Rig | null = null;

function noiseBuffer(ac: BaseAudioContext, seconds: number, channels: number, gainAt: (k: number) => number): AudioBuffer {
  const length = Math.floor(ac.sampleRate * seconds);
  const buffer = ac.createBuffer(channels, length, ac.sampleRate);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * gainAt(i / length);
  }
  return buffer;
}

function build(): Rig {
  const ac = Tone.getContext().rawContext as unknown as BaseAudioContext;
  const master = ac.createGain();
  const compressor = ac.createDynamicsCompressor();
  compressor.connect(master);
  master.connect(ac.destination);

  const dry = ac.createGain();
  const send = ac.createGain();
  const reverb = ac.createConvolver();
  send.gain.value = REVERB_SEND;
  reverb.buffer = noiseBuffer(ac, REVERB_SEC, 2, (k) => (1 - k) ** 3.2);
  dry.connect(compressor);
  dry.connect(send);
  send.connect(reverb);
  reverb.connect(compressor);

  return { ac, master, bus: compressor, dry, noise: noiseBuffer(ac, 2, 1, () => 1) };
}

// The rig, or null while the browser still wants a click or key press before it allows sound
function live(): Rig | null {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  try {
    rig ??= build();
  } catch (e) {
    console.warn('No interface sounds:', e);
    return null;
  }
  if (rig.ac.state === 'suspended') void (rig.ac as AudioContext).resume();
  setLevel();
  return rig;
}

function running(): boolean {
  const { gameState } = useGameStore.getState();
  return gameState === 'playing' || gameState === 'countdown';
}

// The synth's volume is in decibels, so follow the same curve or cues would drown the notes at low settings
function loudness(volume: number): number {
  return volume <= 0 ? 0 : Math.min(volume, 0.8 * 10 ** ((volume - 0.8) * 2));
}

function setLevel(): void {
  if (!rig) return;
  const { settings } = useGameStore.getState();
  const gain = rig.master.gain;
  gain.cancelScheduledValues(rig.ac.currentTime);
  gain.setTargetAtTime(loudness(settings.volume) * (running() ? IN_GAME_TRIM : 1), rig.ac.currentTime, 0.01);
}

useGameStore.subscribe((s, prev) => {
  if (s.settings.volume !== prev.settings.volume) setLevel();
});

const soon = (r: Rig) => r.ac.currentTime + 0.005;

function envelope(gain: GainNode, t: number, attack: number, peak: number, decay: number): void {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

interface Tonal {
  type: OscillatorType;
  hz: number;
  t: number;
  attack: number;
  peak: number;
  decay: number;
  cutoff?: number; // low-pass that closes as the sound decays
  endHz?: number;
}

function tone(r: Rig, o: Tonal): void {
  const osc = r.ac.createOscillator();
  const gain = r.ac.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.hz, o.t);
  if (o.endHz) osc.frequency.exponentialRampToValueAtTime(o.endHz, o.t + o.decay);
  let out: AudioNode = osc;
  if (o.cutoff) {
    const filter = r.ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(o.cutoff, o.t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, o.cutoff * 0.25), o.t + o.decay);
    osc.connect(filter);
    out = filter;
  }
  out.connect(gain);
  envelope(gain, o.t, o.attack, o.peak, o.decay);
  gain.connect(r.dry);
  osc.start(o.t);
  osc.stop(o.t + o.attack + o.decay + 0.05);
}

function hiss(r: Rig, t: number, peak: number, decay: number, type: BiquadFilterType, hz: number): void {
  const source = r.ac.createBufferSource();
  const filter = r.ac.createBiquadFilter();
  const gain = r.ac.createGain();
  source.buffer = r.noise;
  filter.type = type;
  filter.frequency.value = hz;
  source.connect(filter);
  filter.connect(gain);
  envelope(gain, t, 0.002, peak, decay);
  gain.connect(r.dry);
  source.start(t, Math.random());
  source.stop(t + decay + 0.1);
}

const semitones = (n: number) => 2 ** (n / 12);
const PENTATONIC = [0, 2, 4, 7, 9];
const LAMP_STEPS = [0, 3, 5, 7, 10, 12, 15];

function stickSound(r: Rig, t: number, hi: boolean, peak: number): void {
  tone(r, { type: 'square', hz: hi ? 2100 : 1650, t, attack: 0.001, peak, decay: 0.035 });
  hiss(r, t, peak, 0.03, 'bandpass', 2500);
}

export const cues = {
  // Focus moves in a list: a short pentatonic note by index
  move(i = 0): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    const step = PENTATONIC[((i % 5) + 5) % 5];
    tone(r, { type: 'triangle', hz: 220 * semitones(step), t, attack: 0.002, peak: 0.1, decay: 0.09 });
    hiss(r, t, 0.05, 0.02, 'highpass', 3000);
  },

  // Cable click: speed step, chart step, score roll
  tick(): void {
    const r = live();
    if (r) hiss(r, soon(r), 0.12, 0.025, 'bandpass', 3200);
  },

  // Tape peel: menu focus, a sheet or toast enters
  tape(): void {
    const r = live();
    if (r) hiss(r, soon(r), 0.16, 0.22, 'bandpass', 4200);
  },

  // Double metal click: confirm, part chosen, switch
  latch(): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    hiss(r, t, 0.3, 0.04, 'bandpass', 2200);
    hiss(r, t + 0.07, 0.25, 0.05, 'bandpass', 1300);
    tone(r, { type: 'triangle', hz: 150, t: t + 0.07, attack: 0.002, peak: 0.25, decay: 0.1 });
  },

  // Case thud: case, shutter, Hold, stamp, grade
  slam(): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    tone(r, { type: 'sine', hz: 95, endHz: 38, t, attack: 0.002, peak: 0.7, decay: 0.35 });
    hiss(r, t, 0.3, 0.18, 'lowpass', 700);
    hiss(r, t + 0.04, 0.15, 0.06, 'bandpass', 2600);
  },

  // Two low buzzes: locked, empty, failed
  deny(): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    tone(r, { type: 'square', hz: 110, t, attack: 0.002, peak: 0.1, decay: 0.1, cutoff: 500 });
    tone(r, { type: 'square', hz: 104, t: t + 0.12, attack: 0.002, peak: 0.1, decay: 0.14, cutoff: 500 });
  },

  // Relay and a rising fifth: title letters, each rejected grade, the real grade (big)
  lamp(i: number, big = false): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    const step = LAMP_STEPS[Math.max(0, Math.min(LAMP_STEPS.length - 1, i))];
    const hz = 196 * semitones(step);
    tone(r, { type: 'sine', hz: 60, t, attack: 0.001, peak: 0.4, decay: 0.12 });
    hiss(r, t, 0.2, 0.03, 'bandpass', 1800);
    tone(r, { type: 'sawtooth', hz, t, attack: 0.005, peak: 0.11, decay: big ? 1.6 : 0.35, cutoff: big ? 4000 : 1500 });
    tone(r, { type: 'sawtooth', hz: hz * 1.5, t, attack: 0.005, peak: 0.08, decay: big ? 1.6 : 0.3, cutoff: big ? 3500 : 1200 });
    if (big) tone(r, { type: 'sawtooth', hz: hz * 2, t, attack: 0.005, peak: 0.08, decay: 1.8, cutoff: 4000 });
  },

  // Snare roll: the dark before the grade
  roll(sec: number): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    for (let x = 0; x < sec; x += 0.032) hiss(r, t + x, 0.03 + (0.15 * x) / sec, 0.05, 'highpass', 1300);
  },

  // Crowd swell: a new room, 50, 100, grades A and S
  cheer(v = 1): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    const source = r.ac.createBufferSource();
    const filter = r.ac.createBiquadFilter();
    const gain = r.ac.createGain();
    source.buffer = r.noise;
    source.loop = true;
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.linearRampToValueAtTime(1500, t + 0.5);
    envelope(gain, t, 0.35, 0.22 * v, 2);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(r.bus);
    source.start(t);
    source.stop(t + 2.5);
  },

  // Falling saw: a combo of 10 or more lost, grades F and D
  drop(): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    const level = running() ? 0.35 : 1; // a long low tone carries further than the other stage sounds
    tone(r, { type: 'sawtooth', hz: 70, endHz: 140, t, attack: 0.35, peak: 0.2 * level, decay: 0.5, cutoff: 900 });
    hiss(r, t, 0.12 * level, 0.6, 'highpass', 2500);
  },

  // Tape tear: a hold let go early
  rip(): void {
    const r = live();
    if (!r) return;
    const t = soon(r);
    hiss(r, t, 0.2, 0.09, 'highpass', 2600);
    hiss(r, t + 0.05, 0.12, 0.06, 'bandpass', 1400);
  },

  // Drumstick: the count of a run-up
  stick(hi = false): void {
    const r = live();
    if (r) stickSound(r, soon(r), hi, 0.13);
  },
};

// For the line check, which needs clicks at exact times. Pairs the audio clock with performance.now(), or null
// before sound is allowed. Taps are heard against the output, so allow for clock().latency.
export function clock(): { audio: number; perf: number; latency: number } | null {
  const r = live();
  if (!r || r.ac.state !== 'running') return null;
  const latency = (r.ac as AudioContext).outputLatency || 0;
  return { audio: r.ac.currentTime, perf: performance.now(), latency };
}

// A drumstick at an exact time on the audio clock
export function stickAt(time: number, hi = false): void {
  const r = live();
  if (r) stickSound(r, time, hi, 0.16);
}
