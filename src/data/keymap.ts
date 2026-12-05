// Key-to-note mapping
// Three keyboard rows = three octave ranges
// Left-to-right = low-to-high within each row
// Number row = sharps/flats

export interface KeyMapping {
  [key: string]: string; // key -> note (e.g., 'a' -> 'C4')
}

export const DEFAULT_KEYMAP: KeyMapping = {
  // Number row — sharps/flats
  '1': 'C#3', '2': 'D#3', '3': 'F#3', '4': 'G#3', '5': 'A#3',
  '6': 'C#4', '7': 'D#4', '8': 'F#4', '9': 'G#4', '0': 'A#4',

  // Top row (QWERTY) — octave 5-6
  'q': 'C5', 'w': 'D5', 'e': 'E5', 'r': 'F5', 't': 'G5',
  'y': 'A5', 'u': 'B5', 'i': 'C6', 'o': 'D6', 'p': 'E6',

  // Home row (ASDF) — octave 4-5
  'a': 'C4', 's': 'D4', 'd': 'E4', 'f': 'F4', 'g': 'G4',
  'h': 'A4', 'j': 'B4', 'k': 'C5', 'l': 'D5', ';': 'E5',

  // Bottom row (ZXCV) — octave 3-4
  'z': 'C3', 'x': 'D3', 'c': 'E3', 'v': 'F3', 'b': 'G3',
  'n': 'A3', 'm': 'B3', ',': 'C4', '.': 'D4', '/': 'E4',
};

// Reverse mapping: note -> keys (multiple keys can map to same note)
export function buildNoteToKeysMap(keymap: KeyMapping): Record<string, string[]> {
  const noteToKeys: Record<string, string[]> = {};
  for (const [key, note] of Object.entries(keymap)) {
    if (!noteToKeys[note]) noteToKeys[note] = [];
    noteToKeys[note].push(key);
  }
  return noteToKeys;
}

// Get the keyboard row for a given key
export type KeyRow = 'number' | 'top' | 'home' | 'bottom';

const ROW_KEYS: Record<KeyRow, string[]> = {
  number: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  top: ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  home: ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'],
  bottom: ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/'],
};

export function getKeyRow(key: string): KeyRow | null {
  const base = baseKey(key).toLowerCase();
  for (const [row, keys] of Object.entries(ROW_KEYS)) {
    if (keys.includes(base)) return row as KeyRow;
  }
  return null;
}

// --- Key ids ---
// A key id is the unshifted character of a physical key ('a', ';', '3'), optionally
// prefixed with 'shift+' when Shift is held ('shift+a' raises that key's note a semitone
// in key-relative layouts).
export const SHIFT_PREFIX = 'shift+';

export function isShiftKey(keyId: string): boolean {
  return keyId.startsWith(SHIFT_PREFIX);
}

export function baseKey(keyId: string): string {
  return isShiftKey(keyId) ? keyId.slice(SHIFT_PREFIX.length) : keyId;
}

// Short label for showing a key id on a note or key cap
export function keyLabel(keyId: string): string {
  const label = baseKey(keyId).toUpperCase();
  return isShiftKey(keyId) ? `\u21E7${label}` : label;
}

// Physical key (KeyboardEvent.code) -> unshifted character, so Shift doesn't change which key we see
const CODE_TO_KEY: Record<string, string> = {
  Semicolon: ';', Comma: ',', Period: '.', Slash: '/',
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5',
  Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9', Digit0: '0',
};

export function codeToKey(code: string): string | null {
  if (code.startsWith('Key') && code.length === 4) return code[3].toLowerCase();
  return CODE_TO_KEY[code] ?? null;
}

// --- Key-relative layout ---
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNoteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

// The three letter rows, lowest to highest
export const SCALE_ROWS: KeyRow[] = ['bottom', 'home', 'top'];
export const KEYS_PER_ROW = 10;
// Highest scale-degree index reachable: top row (2 octaves up) + its 10th key
export const MAX_DEGREE_INDEX = 2 * 7 + (KEYS_PER_ROW - 1);

// Semitones above the layout's base note for a scale-degree index (0 = tonic, 7 = tonic an octave up)
export function degreeToSemitones(index: number, scale: number[]): number {
  return scale[index % 7] + 12 * Math.floor(index / 7);
}

// Build a layout where every row is the song's scale: left-to-right goes up the scale,
// a row up is an octave up, and Shift raises a key by a semitone for out-of-key notes.
export function buildScaleKeymap(baseMidi: number, scale: number[]): KeyMapping {
  const keymap: KeyMapping = {};
  SCALE_ROWS.forEach((row, r) => {
    ROW_KEYS[row].forEach((key, i) => {
      const midi = baseMidi + degreeToSemitones(r * 7 + i, scale);
      keymap[key] = midiToNoteName(midi);
      keymap[SHIFT_PREFIX + key] = midiToNoteName(midi + 1);
    });
  });
  return keymap;
}

// Key id for a scale-degree index on a given row (0 = bottom), or null if that row can't reach it
export function keyForDegree(index: number, row: number): string | null {
  const col = index - row * 7;
  if (row < 0 || row >= SCALE_ROWS.length || col < 0 || col >= KEYS_PER_ROW) return null;
  return ROW_KEYS[SCALE_ROWS[row]][col];
}

export function getRowKeys(row: KeyRow): string[] {
  return ROW_KEYS[row];
}

export const ALL_ROWS: KeyRow[] = ['number', 'top', 'home', 'bottom'];

// Row colors for visual display
export const ROW_COLORS: Record<KeyRow, string> = {
  number: '#ff6b9d',  // pink for sharps
  top: '#c084fc',     // purple
  home: '#60a5fa',    // blue
  bottom: '#34d399',  // green
};
