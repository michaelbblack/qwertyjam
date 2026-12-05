export interface SongNote {
  note: string;    // e.g., "G4", "C#3"
  beat: number;    // beat position in song (seconds when the song's timeBase is 'seconds')
  duration: number; // duration in beats (or seconds)
  key?: string;    // suggested key id to show for this note (e.g. 'f', 'shift+j')
}

export interface SongLayer {
  name: string;
  notes: SongNote[];
  unlockThreshold?: number; // accuracy % needed on previous layer
  description?: string;
}

export interface SongSection {
  name: string;
  startBeat: number;
  endBeat: number;
  unlockOrder: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  timeSignature: [number, number];
  genre: string;
  difficulty: number; // 1-5
  sections?: SongSection[];
  layers: SongLayer[];

  // --- Imported (tab-backed) songs ---
  // 'seconds': note beat/duration are seconds on the song's 1x timeline and tempo comes from the file
  timeBase?: 'beats' | 'seconds';
  // Per-song key layout (key id -> note name). Hand-written songs use the default layout.
  keymap?: Record<string, string>;
  // Beat lines for the highway, in seconds on the 1x timeline
  beatGrid?: Array<{ time: number; bar: boolean }>;
  // The band that plays the other parts of this song
  band?: { tabId: string; trackIndex: number };
  voice?: 'piano' | 'organ' | 'pluck' | 'pad';
  partName?: string;
  keyName?: string;
}

// Tempo the timing engine should run at: seconds-based songs are charted at 60 BPM (1 beat = 1 second)
export function songTimingBpm(song: Song): number {
  return song.timeBase === 'seconds' ? 60 : song.bpm;
}
