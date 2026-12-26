// The design tokens, for canvas code. The same values are CSS variables in src/index.css.
import type { Song } from '../../data/songs/types';

export type RowIndex = 0 | 1 | 2 | 3; // top, home, bottom, number

export const PAL = {
  // surfaces
  ink: '#0c0a09',
  bg: '#17120f',
  deck: '#141110',
  case: '#241c17',
  case2: '#2a211b',
  case3: '#3a2e25',
  caseHover: '#4d3e32',
  well: '#120e0c',
  alu: '#a99b86',
  aluHi: '#cdbfa8',
  aluLo: '#8d7c65',
  lacquer: '#5d2318',
  lacquer2: '#3c150e',
  lacquer3: '#1c0a07',
  // paper
  paper: '#efe3c6',
  pen: '#1d1713',
  pencil: '#5b4b39',
  stamp: '#b52f10',
  // light on dark. The stage uses a slightly deeper dim than the menus (--dim is #c4b395).
  text: '#fff4df',
  dim: '#b9a88d',
  unlit: '#a08f77',
  // gels and lamps
  teal: '#2fd3c0',
  cream: '#ffe9c2',
  red: '#ff6a45',
  lime: '#c3dc4a',
  amber: '#ffb23e',
  tung: '#ffd79a',
  onGel: '#120b07',
  goShadow: '#7a2411',
  onGo: '#170b06',
  errBg: '#8a2410',
} as const;

// One gel per keyboard row, indexed by RowIndex, and its dark partner
export const GEL: readonly string[] = [PAL.teal, PAL.cream, PAL.red, PAL.lime];
export const GELD: readonly string[] = ['#0c4a44', '#5c4b33', '#6b2415', '#46531a'];

// Keys of each row and how far the row is shifted right, in key widths. Indexed by RowIndex.
export const ROW_CHARS: readonly string[] = ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./', '1234567890'];
export const ROW_STAGGER: readonly number[] = [0, 0.25, 0.75, -0.5];

const ROW_OF = new Map(ROW_CHARS.flatMap((keys, row) => [...keys].map((k) => [k, row as RowIndex] as const)));

// Row of an unshifted key character, or null if it is not a playing key
export function rowOf(key: string): RowIndex | null {
  return ROW_OF.get(key) ?? null;
}

export const F_STENCIL = '"Big Shoulders Stencil Display", Impact, sans-serif';
export const F_NUM = '"Big Shoulders Display", Impact, sans-serif';
export const F_BODY = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';

// Each song hangs its own gels in the house: main, second, accent, wall tint. They never touch notes or keys.
export const LOOKS: ReadonlyArray<readonly [string, string, string, string]> = [
  ['#ffb23e', '#ff6a45', '#2fd3c0', '#ff9a4a'],
  ['#ffd79a', '#ff5470', '#ffb23e', '#ff7a6a'],
  ['#c3dc4a', '#ffd79a', '#2fd3c0', '#b8c46a'],
  ['#2fd3c0', '#ffe9c2', '#57a8e0', '#4db8a8'],
  ['#ff6a45', '#ff3f2a', '#ffb23e', '#d8452c'],
  ['#57a8e0', '#ffd79a', '#ff6a45', '#5a8fb8'],
];

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const GENRES = ['Imported', 'Folk', 'Classical', 'Rock', 'Hip-Hop', 'Alternative', 'Ragtime'];
const MINOR_LOOKS = [4, 3, 5, 1];
const MAJOR_LOOKS = [0, 1, 2, 5, 4];

// Which of LOOKS a song gets: from its tonic, mode and genre, or its title when the key is not known
export function lookFor(song: Song): number {
  const key = /^([A-G])(#?)\s*(\w*)/.exec(song.keyName ?? '');
  const genre = Math.max(0, GENRES.indexOf(song.genre));
  const seed = key
    ? PITCH_CLASS[key[1]] + (key[2] ? 1 : 0)
    : [...song.title].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return key?.[3] === 'minor'
    ? MINOR_LOOKS[(seed + genre) % MINOR_LOOKS.length]
    : MAJOR_LOOKS[(seed + genre * 2) % MAJOR_LOOKS.length];
}

// The layout unit U: 1px at 1280x720. Matches --u in CSS.
export function unit(w: number, h: number): number {
  return Math.min(w / 1280, h / 720);
}

// Blend two #rrggbb colours. k = 0 gives a, 1 gives b.
export function mix(a: string, b: string, k: number): string {
  const channel = (i: number) =>
    Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
