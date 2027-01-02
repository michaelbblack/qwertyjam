import type { Song } from './types';
import odeToJoy from './ode-to-joy';
import furElise from './fur-elise';
import amazingGrace from './amazing-grace';
import canonInD from './canon-in-d';
import greensleeves from './greensleeves';
import korobeiniki from './korobeiniki';
import habanera from './habanera';
import theEntertainer from './the-entertainer';
import mountainKing from './hall-of-the-mountain-king';
import williamTell from './william-tell';

// Only songs in the public domain belong here: the site and the repository are public. Anything else comes in as a tab.
// Ordered roughly by difficulty for a natural progression
export const SONG_LIBRARY: Song[] = [
  amazingGrace,
  odeToJoy,
  canonInD,
  greensleeves,
  habanera,
  korobeiniki,
  furElise,
  theEntertainer,
  mountainKing,
  williamTell,
];

export function getSongById(id: string): Song | undefined {
  return SONG_LIBRARY.find(s => s.id === id);
}

export type { Song, SongNote, SongLayer, SongSection } from './types';
