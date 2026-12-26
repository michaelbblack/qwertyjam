import { useEffect, useImperativeHandle, useMemo, useRef, useState, type JSX, type MouseEvent, type Ref } from 'react';
import { cues } from '../sound/cues';
import { COLUMNS, columnOf, crowdColumns, drawCrowdBars, type Column } from './crowdBars';
import type { Replay } from './replay';
import { keyName, type ResultRun } from './run';

const SETTLE_MS = 170; // stand still this long and you hear it
const REPLAY_SEC = 2.6;
const REPLAY_VELOCITY = 0.7;
const MOST_KEYS_LISTED = 6;

export interface CrowdStripHandle {
  grow(share: number): void;
  enter(): void;
  key(e: KeyboardEvent): void; // while walking
}

interface CrowdStripProps {
  run: ResultRun;
  replay(): Replay | null;
  active: boolean; // the reveal is over: it can be walked
  walking: boolean;
  onWalk(walking: boolean): void;
  ref: Ref<CrowdStripHandle>;
}

interface Stop {
  clock: string;
  landed: number;
  of: number;
  missed: string[];
}

function describeStop(run: ResultRun, column: Column): Stop {
  const notes = column.notes.map((i) => run.notes[i]);
  const seconds = Math.floor(notes[0].time - run.start);
  return {
    clock: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    landed: notes.filter((n) => n.hit).length,
    of: notes.length,
    missed: notes.filter((n) => !n.hit && n.key).map((n) => keyName(n.key as string)).slice(0, MOST_KEYS_LISTED),
  };
}

// How loud the crowd was over the song. Walk along it with the arrows: wherever you stop, you hear what you played.
export function CrowdStrip({ run, replay, active, walking, onWalk, ref }: CrowdStripProps): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ shown: 0, cursor: null as number | null });
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const columns = useMemo(() => crowdColumns(run), [run]);
  const [cursor, setCursor] = useState<number | null>(null);
  const stop = walking && cursor !== null ? describeStop(run, columns[cursor]) : null;

  const draw = () => {
    if (!canvas.current) return;
    const at = view.current.cursor === null ? null : (replay()?.position() ?? null);
    const playhead = at === null ? null : (at - run.start) / (run.end - run.start || 1);
    drawCrowdBars(canvas.current, columns, { ...view.current, playhead });
  };

  // Go to a column, or on to the next one in this direction that has notes
  const goTo = (column: number, direction: number) => {
    let i = Math.max(0, Math.min(COLUMNS - 1, column));
    while (i > 0 && i < COLUMNS - 1 && !columns[i].notes.length) i += direction;
    if (!columns[i].notes.length) return;
    view.current.cursor = i;
    setCursor(i);
    cues.tick();
    clearTimeout(settle.current);
    replay()?.stop();
    settle.current = setTimeout(() => replay()?.play(columns[i].notes[0], REPLAY_SEC, REPLAY_VELOCITY), SETTLE_MS);
  };

  const begin = () => {
    if (!run.notes.length) return false;
    onWalk(true);
    canvas.current?.focus({ preventScroll: true });
    return true;
  };

  const leave = () => {
    clearTimeout(settle.current);
    replay()?.stop();
    view.current.cursor = null;
    setCursor(null);
    onWalk(false);
  };

  useImperativeHandle(ref, () => ({
    grow(share) {
      view.current.shown = share;
      draw();
    },
    enter() {
      if (!begin()) return;
      const firstMiss = run.notes.find((n) => !n.hit);
      goTo(columnOf(run, (firstMiss ?? run.notes[0]).time), 1);
    },
    key(e) {
      const at = view.current.cursor ?? 0;
      if (e.key === 'ArrowRight') goTo(at + 1, 1);
      else if (e.key === 'ArrowLeft') goTo(at - 1, -1);
      else if (e.repeat) return;
      else if (e.key === 'Enter' || e.key === ' ') goTo(at, 1);
      else if (e.key === 'ArrowDown' || e.key === 'Tab' || e.key === 'Escape') leave();
    },
  }));

  const onClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!active) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (walking || begin()) goTo(Math.floor(((e.clientX - box.left) / box.width) * COLUMNS), 1);
  };

  // Keep the picture up to date: every frame while the playhead may move, otherwise on changes of size
  useEffect(() => {
    draw();
    if (!canvas.current) return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.current);
    let id = 0;
    const loop = () => {
      draw();
      id = requestAnimationFrame(loop);
    };
    if (walking) id = requestAnimationFrame(loop);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draw reads refs and what is listed here
  }, [walking, columns, run]);

  useEffect(() => () => clearTimeout(settle.current), []);

  return (
    <div className={`roar${walking ? ' sel' : ''}`}>
      <b className="lbl">Crowd noise over the song</b>
      <canvas
        ref={canvas}
        tabIndex={-1}
        role="slider"
        aria-label="Walk through your run"
        aria-valuemin={0}
        aria-valuemax={COLUMNS - 1}
        aria-valuenow={cursor ?? 0}
        aria-valuetext={stop ? `${stop.clock}, ${stop.landed} of ${stop.of} landed` : undefined}
        onClick={onClick}
      />
      <p>
        {stop ? (
          <>
            <b>{stop.clock}</b> {stop.landed} of {stop.of} landed
            {stop.missed.length > 0 && (
              <>
                , missed <b>{stop.missed.join(' ')}</b>
              </>
            )}
          </>
        ) : (
          'Red bars: fever. Crosses: misses. Press ↑ to walk through it.'
        )}
      </p>
    </div>
  );
}
