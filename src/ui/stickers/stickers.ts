// Seventeen marks, one per achievement, each its own die cut. In the order of ACHIEVEMENTS in game/progression.ts.

export type StickerArt =
  | { kind: 'text'; text: string; size: number; y?: number }
  | { kind: 'line'; d: string }
  | { kind: 'target' };

export interface StickerDef {
  id: string; // achievement id
  shape: string; // SVG path in a 100x100 box
  color: string;
  ink: string;
  art: StickerArt[];
}

const SHAPES = {
  circle: 'M50 6a44 44 0 1 1 0 88 44 44 0 1 1 0-88z',
  diamond: 'M50 2 98 50 50 98 2 50z',
  star: 'M50 2 63 34 98 37 71 60 80 95 50 76 20 95 29 60 2 37 37 34z',
  ticket: 'M4 24h92v16a10 10 0 0 0 0 20v16H4V60a10 10 0 0 0 0-20z',
  burst: 'M50 1 60 16 75 6 78 24 96 25 88 41 99 50 88 59 96 75 78 76 75 94 60 84 50 99 40 84 25 94 22 76 4 75 12 59 1 50 12 41 4 25 22 24 25 6 40 16z',
  square: 'M10 10h80v80H10z',
  hexagon: 'M26 6h48l24 44-24 44H26L2 50z',
  arrow: 'M50 4 96 50H74v44H26V50H4z',
  triangle: 'M50 5 94 93H6z',
  shield: 'M10 8h80v44c0 24-22 36-40 44C32 88 10 76 10 52z',
  octagon: 'M30 5h40l25 25v40L70 95H30L5 70V30z',
  pill: 'M28 20h44a30 30 0 1 1 0 60H28a30 30 0 1 1 0-60z',
  flag: 'M12 5h76v90L50 74 12 95z',
  disc: 'M50 4a46 46 0 1 1 0 92 46 46 0 1 1 0-92z',
  box: 'M4 22h28V10h36v12h28v66H4z',
  marquee: 'M2 26h96v48H2z',
  pick: 'M8 14C30 2 70 2 92 14 100 44 66 94 50 97 34 94 0 44 8 14z',
};

const RED = '#ff6a45';
const TEAL = '#2fd3c0';
const AMBER = '#ffb23e';
const PAPER = '#efe3c6';
const LIME = '#c3dc4a';
const INK = '#170f0b';

const text = (value: string, size: number, y = 50): StickerArt => ({ kind: 'text', text: value, size, y });
const line = (d: string): StickerArt => ({ kind: 'line', d });

function sticker(id: string, shape: keyof typeof SHAPES, color: string, art: StickerArt[], ink = INK): StickerDef {
  return { id, shape: SHAPES[shape], color, ink, art };
}

const STICKERS: readonly StickerDef[] = [
  sticker('first-song', 'circle', RED, [text('1', 58)]),
  sticker('full-combo', 'diamond', TEAL, [line('M30 51l14 15 27-32')]),
  sticker('s-rank', 'star', AMBER, [text('S', 44, 56)]),
  sticker('combo-50', 'ticket', RED, [text('50', 38, 42), text('SOLD OUT', 15, 65)]),
  sticker('combo-100', 'burst', AMBER, [text('100', 34)]),
  sticker('precision', 'disc', PAPER, [{ kind: 'target' }]),
  sticker('speed-125', 'arrow', LIME, [text('1.25\u00d7', 19)]),
  sticker('speed-200', 'pill', AMBER, [text('2\u00d7', 40)]),
  sticker('explorer', 'box', PAPER, [line('M26 44v32M40 40v36M54 44v32M68 38v38')]),
  sticker('five-a', 'shield', TEAL, [text('A', 34, 38), text('\u00d75', 22, 66)]),
  sticker('all-voices', 'hexagon', RED, [line('M30 32v36M43 32v36M57 32v36M70 32v36')]),
  sticker('notes-1000', 'square', PAPER, [line('M20 26h60M20 74h60'), text('1,000', 25, 51)]),
  sticker('notes-10000', 'marquee', AMBER, [text('10,000', 28, 51)]),
  sticker('plays-25', 'flag', RED, [text('25', 44, 40)]),
  sticker('plays-100', 'octagon', LIME, [text('100', 32, 44), text('SHOWS', 16, 69)]),
  sticker('level-5', 'triangle', AMBER, [text('5', 42, 66)]),
  sticker('level-10', 'pick', '#3a4a8a', [text('10', 42, 46)], '#ffe9c2'),
];

export function stickerFor(achievementId: string): StickerDef | null {
  return STICKERS.find((s) => s.id === achievementId) ?? null;
}
