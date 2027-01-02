// Entry point for everything tab-related. This module pulls in the tab engine, which is
// large, so the rest of the app only ever loads it with a dynamic import().
import type { Song } from '../data/songs/types';
import { buildSongForTrack } from './autoChart';
import { BandPlayer } from './BandPlayer';
import { importTab, type ImportedTab, type TabTrackInfo } from './tabImport';

export type { TabTrackInfo } from './tabImport';

// What the UI needs to know about an imported file (the parsed score itself stays in here)
export interface ImportedTabSummary {
  tabId: string;
  fileName: string;
  title: string;
  artist: string;
  keyName: string;
  durationSec: number;
  tracks: TabTrackInfo[];
  defaultTrack: number;
}

const tabs = new Map<string, ImportedTab>();
const songCache = new Map<string, Song>();
let player: BandPlayer | null = null;

function isPlayable(track: TabTrackInfo): boolean {
  return !track.isDrums && track.noteCount > 0;
}

export function importTabBytes(bytes: Uint8Array, fileName: string): ImportedTabSummary {
  const tab = importTab(bytes, fileName);
  const playable = tab.tracks.filter(isPlayable);
  if (playable.length === 0) {
    throw new Error('No playable (non-drum) tracks found in this file');
  }
  tabs.set(tab.id, tab);
  // Start on the sung melody when the tabber included one, otherwise the first pitched part
  const defaultTrack = (playable.find(t => t.looksVocal) ?? playable[0]).index;
  return {
    tabId: tab.id,
    fileName,
    title: tab.title,
    artist: tab.artist,
    keyName: tab.keyName,
    durationSec: tab.durationSec,
    tracks: tab.tracks,
    defaultTrack,
  };
}

export function getSongForTrack(tabId: string, trackIndex: number): Song {
  const cacheKey = `${tabId}:${trackIndex}`;
  const cached = songCache.get(cacheKey);
  if (cached) return cached;
  const tab = tabs.get(tabId);
  if (!tab) throw new Error('Tab not loaded');
  const song = buildSongForTrack(tab, trackIndex);
  songCache.set(cacheKey, song);
  return song;
}

// Drop a tab the player has taken off the set list
export function forgetTab(tabId: string): void {
  tabs.delete(tabId);
  for (const key of songCache.keys()) {
    if (key.startsWith(`${tabId}:`)) songCache.delete(key);
  }
}

export function getBandPlayer(): BandPlayer {
  if (!player) player = new BandPlayer((tabId) => tabs.get(tabId));
  return player;
}
