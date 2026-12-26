// What song select needs to know about a song: its rows on the set list, its locks, and its notes with times and keys.
import { getRecord } from '../../game/records';
import { DEFAULT_KEYMAP, baseKey, buildNoteToKeysMap } from '../../data/keymap';
import { songTimingBpm, type Song, type SongLayer } from '../../data/songs/types';

export const IMPORT_ROW = 'import';

export interface SongRow {
  key: string;
  song: Song;
  number: number; // place in the whole set, whatever is being shown
}

// Imported songs change id when you pick a different part, so select them by their file instead
export function selectionKey(song: Song): string {
  return song.band ? tabKey(song.band.tabId) : song.id;
}

export function tabKey(tabId: string): string {
  return `tab:${tabId}`;
}

// A search always looks through the whole set, whatever genre was being browsed
export function rowsFor(set: SongRow[], genre: string, query: string): SongRow[] {
  const words = query.trim().toLowerCase();
  if (query) return set.filter(({ song, number }) => `${song.title} ${song.artist} ${number}`.toLowerCase().includes(words));
  return genre === 'All' ? set : set.filter(({ song }) => song.genre === genre);
}

// A layer is locked if it declares a threshold and the previous layer's best accuracy is below it
export function isLayerLocked(song: Song, layerIndex: number): boolean {
  if (layerIndex === 0) return false;
  const threshold = song.layers[layerIndex].unlockThreshold;
  if (threshold === undefined) return false;
  const previous = getRecord(song.id, layerIndex - 1);
  return (previous?.accuracy ?? 0) < threshold;
}

export function clockTime(sec: number): string {
  const whole = Math.round(sec);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function plural(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? '' : 's'}`;
}

const LONGEST_NOTE_ON_BAND = 27;

// The short line on a wristband. Imported parts say how fast they get.
export function layerNote(layer: SongLayer): string {
  const text = layer.description ?? '';
  const speed = /^(?:(.*) · )?peaks around (\d+) WPM$/.exec(text);
  if (speed) return speed[1] ? `${speed[2]} WPM, ${speed[1].toLowerCase()}` : `${speed[2]} WPM at its fastest`;
  return text && text.length <= LONGEST_NOTE_ON_BAND ? text : plural(layer.notes.length, 'note');
}

export interface TimedNote {
  time: number; // seconds at normal speed
  duration: number;
  note: string;
  key: string; // the physical key, without Shift
}

const DEFAULT_KEYS = buildNoteToKeysMap(DEFAULT_KEYMAP);

export function timedNotes(song: Song, layerIndex: number): TimedNote[] {
  const beat = 60 / songTimingBpm(song);
  const keys = song.keymap ? buildNoteToKeysMap(song.keymap) : DEFAULT_KEYS;
  return song.layers[layerIndex].notes.map((n) => ({
    time: n.beat * beat,
    duration: n.duration * beat,
    note: n.note,
    key: baseKey(n.key ?? keys[n.note]?.[0] ?? ''),
  }));
}

// How often each key is played
export function keyUse(notes: TimedNote[]): Record<string, number> {
  const use: Record<string, number> = {};
  for (const { key } of notes) if (key) use[key] = (use[key] ?? 0) + 1;
  return use;
}

// The store's message reads "Couldn't read these files (dash) expected a Guitar Pro file (...)"
export function splitImportError(message: string): { what: string; hint: string } {
  const [what, hint = ''] = message.split(/\s+\u2014\s+/, 2);
  return { what: `${what}.`, hint: hint && `${hint[0].toUpperCase()}${hint.slice(1)}.` };
}
