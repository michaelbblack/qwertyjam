// Turns one track of an imported tab into a playable Song on the key-relative layout.
import type { Song, SongLayer, SongNote } from '../data/songs/types';
import {
  buildScaleKeymap,
  degreeToSemitones,
  keyForDegree,
  midiToNoteName,
  MAX_DEGREE_INDEX,
  SCALE_ROWS,
  SHIFT_PREFIX,
} from '../data/keymap';
import {
  keyTonicForLine,
  noteName,
  peakNotesPerSecond,
  type BeatLine,
  type ImportedTab,
  type TabNote,
} from './tabImport';

// One WPM is five keystrokes a minute, so notes per second x 12
export function npsToWpm(nps: number): number {
  return Math.round(nps * 12);
}

interface DifficultySpec {
  name: string;
  minGapSec: number; // closest two kept notes may be
  blurb: string;
}

// Easiest first, matching how hand-written songs order their layers
const DIFFICULTIES: DifficultySpec[] = [
  { name: 'Easy', minGapSec: 0.4, blurb: 'Main beats only' },
  { name: 'Standard', minGapSec: 0.2, blurb: 'Most of the part' },
  { name: 'Full', minGapSec: 0.07, blurb: 'Every note' },
];

// How rhythmically important a moment is: bar lines > beats > half-beats > everything else
function metricWeight(time: number, grid: BeatLine[]): number {
  if (grid.length === 0) return 1;
  let lo = 0;
  let hi = grid.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (grid[mid].time <= time + 0.04) lo = mid;
    else hi = mid - 1;
  }
  const beat = grid[lo];
  const next = grid[lo + 1];
  if (Math.abs(time - beat.time) <= 0.04) return beat.bar ? 4 : 3;
  if (next && Math.abs(time - (beat.time + next.time) / 2) <= 0.04) return 2;
  return 1;
}

// Keep the most important notes that are at least minGap apart
function thin(line: TabNote[], minGapSec: number, grid: BeatLine[]): TabNote[] {
  const order = line
    .map((note, i) => ({ note, i, weight: metricWeight(note.time, grid) }))
    .sort((a, b) => b.weight - a.weight || a.i - b.i);
  const keep = new Array<boolean>(line.length).fill(false);
  for (const { i, note } of order) {
    let clear = true;
    for (let j = i - 1; j >= 0 && note.time - line[j].time < minGapSec; j--) {
      if (keep[j]) { clear = false; break; }
    }
    for (let j = i + 1; clear && j < line.length && line[j].time - note.time < minGapSec; j++) {
      if (keep[j]) { clear = false; break; }
    }
    if (clear) keep[i] = true;
  }
  return line.filter((_, i) => keep[i]);
}

// Pick the octave for the layout's lowest note so the most of the part fits on the three rows
function chooseBase(line: TabNote[], tonic: number, scale: number[]): number {
  const maxSemis = degreeToSemitones(MAX_DEGREE_INDEX, scale) + 1;
  const pitches = line.map(n => n.pitch).sort((a, b) => a - b);
  const median = pitches[pitches.length >> 1] ?? 60;
  let best = { base: 48 + tonic, fit: -1, centerDist: Infinity };
  for (let octave = 0; octave <= 8; octave++) {
    const base = octave * 12 + tonic;
    const fit = pitches.filter(p => p >= base && p <= base + maxSemis).length;
    // Prefer the part sitting around the home row
    const centerDist = Math.abs(median - (base + maxSemis / 2));
    if (fit > best.fit || (fit === best.fit && centerDist < best.centerDist)) {
      best = { base, fit, centerDist };
    }
  }
  return best.base;
}

// Where a pitch lives on the layout: a scale-degree index, plus Shift if it's between scale notes
function locate(pitch: number, base: number, scale: number[]): { index: number; shift: boolean; midi: number } {
  const maxSemis = degreeToSemitones(MAX_DEGREE_INDEX, scale);
  let rel = pitch - base;
  // Fold notes outside the three rows in by octaves
  while (rel < 0) rel += 12;
  while (rel > maxSemis + 1) rel -= 12;
  let index = 0;
  for (let i = MAX_DEGREE_INDEX; i >= 0; i--) {
    if (degreeToSemitones(i, scale) <= rel) { index = i; break; }
  }
  const shift = degreeToSemitones(index, scale) !== rel;
  return { index, shift, midi: base + rel };
}

function toSongNotes(line: TabNote[], base: number, scale: number[]): SongNote[] {
  let row = 1; // start on the home row
  return line.map((note, i) => {
    const { index, shift, midi } = locate(note.pitch, base, scale);
    // Rows overlap by three keys; stay on the current row when the note is reachable there
    const rows = SCALE_ROWS.map((_, r) => r).filter(r => keyForDegree(index, r) !== null);
    if (!rows.includes(row)) {
      row = rows.reduce((a, b) => (Math.abs(a - row) <= Math.abs(b - row) ? a : b));
    }
    const key = keyForDegree(index, row)!;
    // Don't let a note's block run into the next one
    const next = line[i + 1];
    const duration = next ? Math.min(note.duration, Math.max(0.1, next.time - note.time)) : note.duration;
    return {
      note: midiToNoteName(midi),
      beat: note.time,
      duration,
      key: shift ? SHIFT_PREFIX + key : key,
    };
  });
}

function voiceForProgram(program: number, looksVocal: boolean): Song['voice'] {
  if (looksVocal) return 'piano';
  if (program <= 15) return 'piano';
  if (program <= 23) return 'organ';
  if (program <= 28) return 'pluck';  // clean / acoustic guitars
  if (program <= 31) return 'organ';  // overdriven guitars sustain
  if (program <= 39) return 'pluck';  // basses
  if (program <= 55) return 'pad';    // strings, choirs
  if (program <= 79) return 'organ';  // brass, reeds, pipes
  if (program <= 87) return 'organ';  // synth leads
  if (program <= 95) return 'pad';    // synth pads
  return 'piano';
}

function difficultyFor(peakNps: number): number {
  if (peakNps < 2.5) return 1;
  if (peakNps < 4) return 2;
  if (peakNps < 5.5) return 3;
  if (peakNps < 7) return 4;
  return 5;
}

function keyForPart(line: TabNote[], tab: ImportedTab): { tonic: number; name: string } {
  const tonic = keyTonicForLine(line, tab.keyTonic, tab.scale);
  return {
    tonic,
    name: tonic === tab.keyTonic ? tab.keyName : `${noteName(tonic)} ${tab.keyMode}`,
  };
}

export function buildSongForTrack(tab: ImportedTab, trackIndex: number): Song {
  const info = tab.tracks.find(t => t.index === trackIndex);
  const line = tab.lines.get(trackIndex);
  if (!info || !line || line.length === 0) {
    throw new Error('That track has no playable notes');
  }

  const key = keyForPart(line, tab);
  const base = chooseBase(line, key.tonic, tab.scale);

  // Build each difficulty from hardest to easiest, dropping an easier one that
  // barely differs from the next harder one (a slow part needs no thinning)
  const layers: SongLayer[] = [];
  let harderCount = Infinity;
  for (const spec of [...DIFFICULTIES].reverse()) {
    const thinned = thin(line, spec.minGapSec, tab.beatGrid);
    if (thinned.length === 0 || thinned.length > harderCount * 0.95) continue;
    harderCount = thinned.length;
    const peak = peakNotesPerSecond(thinned.map(n => n.time));
    layers.unshift({
      name: spec.name,
      description: `${spec.blurb} · peaks around ${npsToWpm(peak)} WPM`,
      notes: toSongNotes(thinned, base, tab.scale),
    });
  }
  if (layers.length === 1) {
    layers[0].name = 'Full part';
    layers[0].description = layers[0].description?.replace(/^[^·]+· /, '');
  }

  const hardest = layers[layers.length - 1];
  const peak = peakNotesPerSecond(hardest.notes.map(n => n.beat));

  return {
    id: `tab:${tab.id}:${trackIndex}`,
    title: tab.title,
    artist: tab.artist,
    bpm: Math.round(tab.tempo),
    timeSignature: [4, 4],
    genre: 'Imported',
    difficulty: difficultyFor(peak),
    layers,
    timeBase: 'seconds',
    keymap: buildScaleKeymap(base, tab.scale),
    beatGrid: tab.beatGrid,
    band: { tabId: tab.id, trackIndex },
    voice: voiceForProgram(info.program, info.looksVocal),
    partName: info.name,
    keyName: key.name,
  };
}
