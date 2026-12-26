import type { TabTrackInfo } from '../../band';

export type Instrument = 'mic' | 'guitar' | 'bass' | 'keys' | 'drums' | 'strings';

// Line drawings on a 30 by 30 grid
export const INSTRUMENT_PATHS: Record<Instrument, string> = {
  mic: 'M12 3h6v9h-6zM8 10c0 9 14 9 14 0M15 18v7M10 26h10',
  guitar: 'M26 4 15 15M23 3l4 4M15 13c-3-3-6 0-6 2s-5 2-5 7 5 6 8 4 2-5 4-6 3-4-1-7z',
  bass: 'M27 3 14 16M24 2l4 4M26 8l2 2M14 14c-3-2-5 1-7 3s-4 5-1 8 6 2 8-1 4-5 0-10zM9 20l2 2',
  keys: 'M3 9h24v13H3zM9 9v8M15 9v8M21 9v8M3 26h2M25 26h2',
  drums: 'M22 19a7 7 0 1 1-14 0 7 7 0 1 1 14 0M3 11h8M7 11v14M20 8h8M24 8v17M15 12V9',
  strings: 'M15 3v24M11 9c-5 0-3 6-1 7-4 2-3 10 5 10s9-8 5-10c2-1 4-7-1-7zM22 5 26 25',
};

type TrackLook = Pick<TabTrackInfo, 'isDrums' | 'looksVocal' | 'name' | 'program'>;

// Guess from the track's name first, then from its General MIDI program
export function instrumentOf({ isDrums, looksVocal, name, program }: TrackLook): Instrument {
  if (isDrums) return 'drums';
  if (looksVocal || /voc|voice|sing|melody/i.test(name) || (program >= 52 && program <= 54)) return 'mic';
  if ((program >= 32 && program < 40) || /bass/i.test(name)) return 'bass';
  if ((program >= 24 && program < 32) || /guitar/i.test(name)) return 'guitar';
  if (program >= 40 && program < 56) return 'strings';
  return 'keys';
}
