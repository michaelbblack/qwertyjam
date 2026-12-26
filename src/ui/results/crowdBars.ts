// The crowd strip's drawing: how loud the room was over the song, with a cross under every miss.
import { PAL } from '../theme/tokens';
import type { ResultRun } from './run';

export const COLUMNS = 90;
const CROSS_ROOM = 12; // px under the bars
const FEVER_LEVEL = 0.58; // reached at a combo of 25
const FAINT_INK = '#1d171355';
const CURSOR = '#ffb23e88';

export interface Column {
  notes: number[]; // indexes into run.notes
  level: number; // 0-1
  missed: boolean;
}

export function columnOf(run: ResultRun, time: number): number {
  const share = (time - run.start) / (run.end - run.start || 1);
  return Math.max(0, Math.min(COLUMNS - 1, Math.floor(share * COLUMNS)));
}

export function crowdColumns(run: ResultRun): Column[] {
  const columns = Array.from({ length: COLUMNS }, (): Column => ({ notes: [], level: 0, missed: false }));
  run.notes.forEach((note, i) => {
    const column = columns[columnOf(run, note.time)];
    column.notes.push(i);
    column.level = Math.max(column.level, Math.min(1, 0.18 + note.combo / 60));
    if (!note.hit) column.missed = true;
  });
  return columns;
}

interface StripView {
  shown: number; // share of the strip drawn so far
  cursor: number | null; // column under the marker
  playhead: number | null; // 0-1 along the strip
}

export function drawCrowdBars(canvas: HTMLCanvasElement, columns: readonly Column[], view: StripView): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const g = canvas.getContext('2d');
  if (!w || !h || !g) return;
  if (canvas.width !== w * 2) canvas.width = w * 2;
  if (canvas.height !== h * 2) canvas.height = h * 2;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.clearRect(0, 0, w, h);
  const pitch = w / COLUMNS;

  columns.forEach((column, i) => {
    if (i / COLUMNS > view.shown) return;
    const x = i * pitch;
    if (column.notes.length) {
      const height = column.level * (h - CROSS_ROOM - 2);
      g.fillStyle = column.level > FEVER_LEVEL ? PAL.stamp : PAL.pen;
      g.fillRect(x, h - CROSS_ROOM - height, pitch - 1.5, height);
    } else {
      g.fillStyle = FAINT_INK;
      g.fillRect(x, h - 13.5, pitch - 1.5, 1.5);
    }
    if (column.missed) drawCross(g, x + pitch / 2, h);
  });

  if (view.cursor !== null) {
    const x = (view.cursor + 0.5) * pitch;
    g.fillStyle = CURSOR;
    g.fillRect(x - pitch, 0, pitch * 2, h);
    g.fillStyle = PAL.pen;
    g.fillRect(x - 1, 0, 2, h);
  }
  if (view.playhead !== null) {
    g.fillStyle = PAL.stamp;
    g.fillRect(view.playhead * w - 1, 0, 2.5, h);
  }
}

function drawCross(g: CanvasRenderingContext2D, x: number, h: number): void {
  g.strokeStyle = PAL.pen;
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(x - 3.5, h - 9);
  g.lineTo(x + 3.5, h - 2);
  g.moveTo(x + 3.5, h - 9);
  g.lineTo(x - 3.5, h - 2);
  g.stroke();
}
