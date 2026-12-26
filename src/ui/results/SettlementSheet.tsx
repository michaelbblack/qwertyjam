import { useImperativeHandle, useRef, useState, type JSX, type ReactNode, type Ref } from 'react';
import type { ResultRun } from './run';

export interface SheetHandle {
  drop(): void; // the sheet comes down, showing the score only
  score(points: number): void;
  row(pair: number): void;
  strip(): void;
  whole(): void;
  xpBar(fraction: number, ms: number): void;
  level(level: number): void;
}

const MARKS = {
  perfect: 'M8 0 16 8 8 16 0 8z',
  great: 'M0 3h16v10H0z',
  good: 'M0 6h16v4H0z',
  miss: 'M2 0 8 6 14 0l2 2-6 6 6 6-2 2-6-6-6 6-2-2 6-6-6-6z',
};

interface Row {
  label: string;
  value: ReactNode;
  mark?: keyof typeof MARKS;
}

const count = (n: number) => n.toLocaleString('en-US');

function rowsOf(run: ResultRun): Row[] {
  const { counts, early } = run;
  return [
    { label: 'Perfect', value: counts.perfect, mark: 'perfect' },
    { label: early ? 'Accuracy so far' : 'Accuracy', value: run.judged ? `${run.accuracy.toFixed(1)}%` : '–' },
    { label: 'Great', value: counts.great, mark: 'great' },
    { label: 'Best combo', value: run.maxCombo },
    { label: 'Good', value: counts.good, mark: 'good' },
    { label: 'Notes played', value: early ? `${run.judged} of ${run.total}` : run.tallied },
    { label: 'Miss', value: counts.miss, mark: 'miss' },
    { label: 'Previous best', value: run.previousBest === null ? '–' : `${run.previousBest.toFixed(1)}%` },
  ];
}

function XpLine({ run, counted }: { run: ResultRun; counted: boolean }): JSX.Element {
  const { gained, before, after } = run.xp;
  if (run.early) return <span>No XP for part of a set. Finish it and it all counts.</span>;
  if (!counted) return <span>+{count(gained)} XP</span>;
  if (after.level > before.level) {
    return (
      <span>
        +{count(gained)} XP. <strong>Level {after.level}</strong>, new sheet on your pass
      </span>
    );
  }
  return (
    <span>
      +{count(gained)} XP, {count(after.neededForNext - after.intoLevel)} to level {after.level + 1}
    </span>
  );
}

interface SettlementSheetProps {
  run: ResultRun;
  stamped: boolean;
  xpCounted: boolean;
  children: ReactNode; // the crowd strip
  ref: Ref<SheetHandle>;
}

// The night's takings on paper. It feeds out line by line, so there is never a blank page on screen.
export function SettlementSheet({ run, stamped, xpCounted, children, ref }: SettlementSheetProps): JSX.Element {
  const sheet = useRef<HTMLDivElement>(null);
  const scoreBox = useRef<HTMLDivElement>(null);
  const points = useRef<HTMLSpanElement>(null);
  const rows = useRef<HTMLDListElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [level, setLevel] = useState({ value: run.xp.before.level, punches: 0 });
  const stampText = run.fullCombo ? 'Full combo' : run.newRecord ? 'New record' : '';

  const cutBelow = (el: HTMLElement | null | undefined) => {
    if (!sheet.current || !el) return;
    const hidden = sheet.current.offsetHeight - (el.offsetTop + el.offsetHeight) - 6;
    sheet.current.style.setProperty('--cut', `${Math.max(0, hidden)}px`);
  };

  useImperativeHandle(ref, () => ({
    drop() {
      cutBelow(scoreBox.current);
      sheet.current?.classList.add('in');
    },
    score(value) {
      if (points.current) points.current.textContent = count(value);
    },
    row: (pair) => cutBelow(rows.current?.children[pair * 2 + 1] as HTMLElement | undefined),
    strip: () => cutBelow(strip.current),
    whole: () => sheet.current?.style.setProperty('--cut', '-24px'),
    xpBar(fraction, ms) {
      const el = bar.current;
      if (!el) return;
      el.style.transitionDuration = `${ms}ms`;
      el.style.width = `${fraction * 100}%`;
      void el.offsetWidth; // take this step before the next one starts
    },
    level: (value) => setLevel((l) => ({ value, punches: l.punches + 1 })),
  }));

  return (
    <div className="receipt" ref={sheet}>
      <i className="tp" />
      <header>
        <h2 title={run.song.title}>{run.song.title}</h2>
        <p>
          {run.song.artist}, {run.part}
          {run.speed !== 1 && `, at ${run.speed.toFixed(2)}×`}
        </p>
      </header>
      <div className="score" ref={scoreBox}>
        <span ref={points}>0</span>
        <small>{run.early ? 'points, not recorded' : 'points'}</small>
        {stampText && <em className={stamped ? 'in' : ''}>{stampText}</em>}
      </div>
      <dl ref={rows}>
        {rowsOf(run).map(({ label, value, mark }) => (
          <div key={label}>
            <dt>
              {mark && (
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d={MARKS[mark]} />
                </svg>
              )}
              {label}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div ref={strip}>{children}</div>
      <div className="xp">
        <span key={level.punches} className={`mini${level.punches ? ' punch' : ''}`}>
          <small>Level</small>
          <b>{level.value}</b>
        </span>
        <div className="xpcol">
          <div className="xpbar">
            <i ref={bar} style={{ width: `${run.xp.before.progress * 100}%` }} />
          </div>
          <XpLine run={run} counted={xpCounted} />
        </div>
      </div>
    </div>
  );
}
