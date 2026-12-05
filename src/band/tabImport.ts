// Reads a Guitar Pro file and works out everything the game needs to know about it:
// the tracks, when every note sounds (in seconds), the beat grid, and the song's key.
import * as alphaTab from '@coderline/alphatab';

export interface TabNote {
  time: number;     // seconds on the song's 1x timeline
  duration: number; // seconds
  pitch: number;    // MIDI note number as it sounds
  chord: boolean;   // this onset had other notes with it before reduction
}

export interface TabTrackInfo {
  index: number;
  name: string;
  program: number;      // General MIDI program
  isDrums: boolean;
  noteCount: number;    // notes in the playable single-note line
  peakNps: number;      // busiest 2 seconds, notes per second
  avgNps: number;
  shiftPct: number;     // share of notes outside the song's scale (needs Shift)
  chordPct: number;     // share of onsets that were chords in the original part
  looksVocal: boolean;
}

export interface BeatLine {
  time: number;
  bar: boolean;
}

export interface ImportedTab {
  id: string;
  fileName: string;
  title: string;
  artist: string;
  score: alphaTab.model.Score;
  tempo: number;
  durationSec: number;
  keyTonic: number;      // pitch class 0-11
  keyMode: 'major' | 'minor';
  scale: number[];       // semitone offsets of the 7 scale degrees
  keyName: string;
  tracks: TabTrackInfo[];
  lines: Map<number, TabNote[]>; // per-track single-note line, drums excluded
  beatGrid: BeatLine[];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

// Krumhansl-Kessler key profiles: how strongly each scale degree belongs to a key
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// Notes that start within this window of each other are one strum/chord
const CHORD_WINDOW_SEC = 0.05;

const VOCAL_NAME = /voc|voice|vox|sing|melod|chant|lyric/i;

// The player must use these same settings so its MIDI matches the analysis exactly
export function createTabSettings(): alphaTab.Settings {
  return new alphaTab.Settings();
}

function hashBytes(bytes: Uint8Array): string {
  // FNV-1a, enough to recognise the same file again for saved records
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16).padStart(8, '0')}${bytes.length.toString(16)}`;
}

function correlation(a: number[], b: number[]): number {
  const meanA = a.reduce((x, y) => x + y, 0) / a.length;
  const meanB = b.reduce((x, y) => x + y, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - meanA) * (b[i] - meanB);
    da += (a[i] - meanA) ** 2;
    db += (b[i] - meanB) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

// The key signature stored in tab files is often wrong or left at C, so estimate it from the notes
function estimateKey(pitchClassWeights: number[]): { tonic: number; mode: 'major' | 'minor' } {
  let best = { score: -Infinity, tonic: 0, mode: 'major' as 'major' | 'minor' };
  for (let tonic = 0; tonic < 12; tonic++) {
    const rotated = pitchClassWeights.map((_, i) => pitchClassWeights[(i + tonic) % 12]);
    const major = correlation(rotated, MAJOR_PROFILE);
    const minor = correlation(rotated, MINOR_PROFILE);
    if (major > best.score) best = { score: major, tonic, mode: 'major' };
    if (minor > best.score) best = { score: minor, tonic, mode: 'minor' };
  }
  return { tonic: best.tonic, mode: best.mode };
}

// Collapse a part to one note at a time: the top note of each chord/strum
function reduceToLine(notes: Array<{ time: number; duration: number; pitch: number }>): TabNote[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time || b.pitch - a.pitch);
  const line: TabNote[] = [];
  let i = 0;
  while (i < sorted.length) {
    let top = sorted[i];
    let j = i + 1;
    while (j < sorted.length && sorted[j].time - sorted[i].time <= CHORD_WINDOW_SEC) {
      if (sorted[j].pitch > top.pitch) top = sorted[j];
      j++;
    }
    line.push({ time: sorted[i].time, duration: top.duration, pitch: top.pitch, chord: j - i > 1 });
    i = j;
  }
  return line;
}

function scaleCoverage(line: TabNote[], tonic: number, scale: number[]): number {
  if (line.length === 0) return 1;
  const inScale = new Set(scale.map(s => (s + tonic) % 12));
  return line.filter(n => inScale.has(n.pitch % 12)).length / line.length;
}

// Normally a part is laid out in the song's key. Some parts sit in a different key from the
// rest of the file (a transposing instrument written as read, or a tab with a mis-keyed track);
// when the song's key fits a part badly and another key fits it much better, use that one.
export function keyTonicForLine(line: TabNote[], songTonic: number, scale: number[]): number {
  const songFit = scaleCoverage(line, songTonic, scale);
  let best = { tonic: songTonic, fit: songFit };
  for (let tonic = 0; tonic < 12; tonic++) {
    const fit = scaleCoverage(line, tonic, scale);
    if (fit > best.fit) best = { tonic, fit };
  }
  return songFit >= 0.8 || best.fit < songFit + 0.15 ? songTonic : best.tonic;
}

export function noteName(pitchClass: number): string {
  return NOTE_NAMES[((pitchClass % 12) + 12) % 12];
}

export function peakNotesPerSecond(times: number[], windowSec = 2): number {
  let peak = 0;
  let start = 0;
  for (let end = 0; end < times.length; end++) {
    while (times[end] - times[start] > windowSec) start++;
    peak = Math.max(peak, (end - start + 1) / windowSec);
  }
  return peak;
}

export function importTab(bytes: Uint8Array, fileName: string): ImportedTab {
  const settings = createTabSettings();
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);

  // Generate the same MIDI the band will play, and read note timing from it.
  // This is what handles repeats, ties and tempo changes correctly.
  const midi = new alphaTab.midi.MidiFile();
  const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midi);
  const generator = new alphaTab.midi.MidiFileGenerator(score, settings, handler);
  generator.generate();

  const events = [...midi.events].sort((a, b) => a.tick - b.tick);
  const division = midi.division || 960;

  // Tempo map: tick -> seconds
  const tempoChanges: Array<{ tick: number; bpm: number; sec: number }> = [];
  for (const e of events) {
    if (e.type !== alphaTab.midi.MidiEventType.TempoChange) continue;
    const bpm = (e as alphaTab.midi.TempoChangeEvent).beatsPerMinute;
    if (!(bpm > 0)) continue;
    const last = tempoChanges[tempoChanges.length - 1];
    if (last && last.tick === e.tick) {
      last.bpm = bpm;
      continue;
    }
    const sec = last ? last.sec + ((e.tick - last.tick) / division) * (60 / last.bpm) : 0;
    tempoChanges.push({ tick: e.tick, bpm, sec });
  }
  if (tempoChanges.length === 0 || tempoChanges[0].tick > 0) {
    tempoChanges.unshift({ tick: 0, bpm: score.tempo > 0 ? score.tempo : 120, sec: 0 });
    // Re-accumulate seconds after inserting the implicit starting tempo
    for (let i = 1; i < tempoChanges.length; i++) {
      const prev = tempoChanges[i - 1];
      tempoChanges[i].sec = prev.sec + ((tempoChanges[i].tick - prev.tick) / division) * (60 / prev.bpm);
    }
  }
  const tickToSec = (tick: number): number => {
    let lo = 0;
    let hi = tempoChanges.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (tempoChanges[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    const t = tempoChanges[lo];
    return t.sec + ((tick - t.tick) / division) * (60 / t.bpm);
  };

  // Pair note-ons with their note-offs, per track
  const rawNotes = new Map<number, Array<{ time: number; duration: number; pitch: number }>>();
  const open = new Map<string, number[]>();
  let lastTick = 0;
  for (const e of events) {
    lastTick = Math.max(lastTick, e.tick);
    if (e.type === alphaTab.midi.MidiEventType.NoteOn) {
      const n = e as alphaTab.midi.NoteOnEvent;
      const id = `${n.track}:${n.channel}:${n.noteKey}`;
      if (!open.has(id)) open.set(id, []);
      open.get(id)!.push(n.tick);
    } else if (e.type === alphaTab.midi.MidiEventType.NoteOff) {
      const n = e as alphaTab.midi.NoteOffEvent;
      const startTick = open.get(`${n.track}:${n.channel}:${n.noteKey}`)?.shift();
      if (startTick === undefined) continue;
      const time = tickToSec(startTick);
      if (!rawNotes.has(n.track)) rawNotes.set(n.track, []);
      rawNotes.get(n.track)!.push({ time, duration: Math.max(0.05, tickToSec(n.tick) - time), pitch: n.noteKey });
    }
  }
  const durationSec = tickToSec(lastTick);

  // Beat grid in playback order (repeats expanded), from the generator's bar lookup
  const beatGrid: BeatLine[] = [];
  for (const bar of generator.tickLookup.masterBars) {
    const numerator = bar.masterBar.timeSignatureNumerator || 4;
    const denominator = bar.masterBar.timeSignatureDenominator || 4;
    const beatTicks = (division * 4) / denominator;
    for (let b = 0; b < numerator; b++) {
      const tick = bar.start + b * beatTicks;
      if (tick >= bar.end) break;
      beatGrid.push({ time: tickToSec(tick + handler.tickShift), bar: b === 0 });
    }
  }

  // Key from all pitched notes, weighted by how long each sounds
  const weights = new Array(12).fill(0);
  for (const track of score.tracks) {
    if (track.staves.some(s => s.isPercussion)) continue;
    for (const n of rawNotes.get(track.index) ?? []) {
      weights[n.pitch % 12] += Math.min(n.duration, 2);
    }
  }
  const key = estimateKey(weights);
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;

  const lines = new Map<number, TabNote[]>();
  const tracks: TabTrackInfo[] = score.tracks.map((track) => {
    const isDrums = track.staves.some(s => s.isPercussion);
    const raw = rawNotes.get(track.index) ?? [];
    const line = isDrums ? [] : reduceToLine(raw);
    if (!isDrums) lines.set(track.index, line);
    const times = line.map(n => n.time);
    const span = times.length > 1 ? times[times.length - 1] - times[0] : 0;
    return {
      index: track.index,
      name: track.name?.trim() || `Track ${track.index + 1}`,
      program: track.playbackInfo.program,
      isDrums,
      noteCount: isDrums ? raw.length : line.length,
      peakNps: peakNotesPerSecond(times),
      avgNps: span > 0 ? line.length / span : 0,
      shiftPct: 100 * (1 - scaleCoverage(line, keyTonicForLine(line, key.tonic, scale), scale)),
      chordPct: line.length ? (100 * line.filter(n => n.chord).length) / line.length : 0,
      looksVocal: !isDrums && VOCAL_NAME.test(track.name ?? ''),
    };
  });

  return {
    id: hashBytes(bytes),
    fileName,
    title: score.title?.trim() || fileName.replace(/\.[^.]+$/, ''),
    artist: score.artist?.trim() || 'Unknown artist',
    score,
    tempo: score.tempo,
    durationSec,
    keyTonic: key.tonic,
    keyMode: key.mode,
    scale,
    keyName: `${NOTE_NAMES[key.tonic]} ${key.mode}`,
    tracks,
    lines,
    beatGrid,
  };
}
