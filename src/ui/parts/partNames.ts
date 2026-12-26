// Short names for the players in an imported song, worked out with everyone on stage in view: no two are the same.
import type { Song } from '../../data/songs/types';
import type { ImportedEntry } from '../../game/store';

const PLAYS =
  /\b(?:g[ui]+t[ae]r|bass|drum|perc|cymbal|voc|voice|sing(?:er|ing)|choir|melody|lead|rhythm|solo|string|violin|viola|cello|piano|keyboard|organ|synth|flute|sax|trumpet|trombone|horn|brass|harmonica|banjo|mandolin)/i;

// Tabs write 'Kurt Cobain - Main Guitar' and 'Solo Guitar - Jimmy Page'. Keep the half that says what is played.
function instrumentHalf(name: string): string {
  const cut = name.lastIndexOf(' - ');
  if (cut < 0) return name.trim();
  const before = name.slice(0, cut).trim();
  const after = name.slice(cut + 3).trim();
  return (PLAYS.test(before) && !PLAYS.test(after) ? before : after) || before || name;
}

// Names that are used more than once give way to `other`
function settleRepeats(labels: string[], other: (index: number) => string): string[] {
  const count = new Map<string, number>();
  for (const label of labels) count.set(label, (count.get(label) ?? 0) + 1);
  return labels.map((label, i) => (count.get(label)! > 1 ? other(i) : label));
}

export function partLabels(names: string[]): string[] {
  const short = settleRepeats(names.map(instrumentHalf), (i) => names[i].trim());
  return settleRepeats(short, (i) => `${short[i]} (${short.slice(0, i + 1).filter((s) => s === short[i]).length})`);
}

// The part a song is charted for, named as it is on the stage plot. Undefined for songs without a band.
export function songPartLabel(song: Song, imported: ImportedEntry[]): string | undefined {
  const tracks = imported.find((e) => e.summary.tabId === song.band?.tabId)?.summary.tracks;
  const at = tracks?.findIndex((t) => t.index === song.band?.trackIndex) ?? -1;
  if (!tracks || at < 0) return song.partName;
  return partLabels(tracks.map((t) => t.name))[at];
}
