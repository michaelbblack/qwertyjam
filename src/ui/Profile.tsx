import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react';
import { SONG_LIBRARY } from '../data/songs';
import { ACHIEVEMENTS, getLevelInfo, loadProgress, type LifetimeStats } from '../game/progression';
import { useGameStore, type Screen } from '../game/store';
import { KEY_PRIORITY, useKeyScope } from './input/keyScope';
import { Kbd } from './parts/Kbd';
import { Legend } from './parts/Legend';
import { focusWhenLive } from './parts/keyPart';
import { songsPlayed, stickerProgress } from './profile/stickerProgress';
import { cues } from './sound/cues';
import { Sticker } from './stickers/Sticker';
import './profile/profile.css';

const COLUMNS = 6;
const LEAN = [-7, 4, -3, 8, -5, 6, -9, 3, -4]; // degrees: stuck on by hand

// Escape goes back to wherever the pass was opened from
let cameFrom: Screen = 'title';
useGameStore.subscribe((s, prev) => {
  if (s.screen === 'profile' && prev.screen !== 'profile') cameFrom = prev.screen;
});

function formatPlayTime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min}m` : `${Math.floor(min / 60)}h ${min % 60}m`;
}

function lifetimeAccuracy(s: LifetimeStats): number {
  const notes = s.perfects + s.greats + s.goods + s.misses;
  return notes ? (s.perfects * 100 + s.greats * 75 + s.goods * 50) / notes : 0;
}

// Where an arrow or Tab leads: rows of six, sideways runs on into the next row and round
function nextSticker(e: KeyboardEvent, at: number): number | null {
  const count = ACHIEVEMENTS.length;
  switch (e.key) {
    case 'ArrowRight':
      return (at + 1) % count;
    case 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'Tab':
      return (at + (e.shiftKey ? -1 : 1) + count) % count;
    case 'ArrowDown':
      return Math.min(at + COLUMNS, count - 1);
    case 'ArrowUp':
      return at >= COLUMNS ? at - COLUMNS : at;
    default:
      return null;
  }
}

// Your laminate on its strap, and the inside of a case lid covered in stickers
export function Profile(): JSX.Element {
  const setScreen = useGameStore((s) => s.setScreen);
  const [progress] = useState(loadProgress);
  const [picked, setPicked] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const { stats } = progress;
  const { level, intoLevel, neededForNext, progress: throughLevel } = getLevelInfo(progress.xp);
  const current = ACHIEVEMENTS[picked];
  const has = (id: string) => Boolean(progress.achievements[id]);

  const numbers: Array<[value: string, label: string]> = [
    [stats.plays.toLocaleString('en-US'), stats.plays === 1 ? 'show' : 'shows'],
    [stats.notesHit.toLocaleString('en-US'), 'notes hit'],
    [`${lifetimeAccuracy(stats).toFixed(1)}%`, 'accuracy'],
    [stats.bestCombo.toLocaleString('en-US'), 'best combo'],
    [formatPlayTime(stats.playTimeSec), 'on stage'],
    [stats.fullCombos.toLocaleString('en-US'), 'full combos'],
    [stats.sRanks.toLocaleString('en-US'), 'S grades'],
    [String(songsPlayed(progress)), `of ${SONG_LIBRARY.length} songs`],
  ];

  const look = (i: number) => {
    if (i === picked) return;
    setPicked(i);
    cues.tape();
    cues.move(i);
  };

  useEffect(() => {
    const button = grid.current?.children[picked];
    if (button instanceof HTMLElement) return focusWhenLive(button);
  }, [picked]);

  const leave = () => {
    cues.latch();
    setScreen(cameFrom);
  };

  useKeyScope(KEY_PRIORITY.screen, (e) => {
    if (e.key === 'Escape') {
      if (!e.repeat) leave();
      return;
    }
    const next = nextSticker(e, picked);
    if (next !== null) look(next);
  });

  const missing = stickerProgress(current.id, progress, level);

  return (
    <main className="screen wall">
      <section className="lam" aria-label="Your pass">
        <i className="strap" />
        <div className="face">
          <h1>All areas</h1>
          <p>Every stage you have earned</p>
          <div className={level > 99 ? 'lv long' : 'lv'}>
            <small>Level</small>
            {level}
          </div>
          <div className="xpbar">
            <i style={{ width: `${throughLevel * 100}%` }} />
          </div>
          <p>
            {(neededForNext - intoLevel).toLocaleString('en-US')} XP to level {level + 1}
          </p>
        </div>
      </section>
      <section className="lidin" aria-label="Stats and stickers">
        <div className="stats">
          {numbers.map(([value, label]) => (
            <span key={label}>
              <b>{value}</b>
              {label}
            </span>
          ))}
        </div>
        <div className="sticker-grid" ref={grid}>
          {ACHIEVEMENTS.map(({ id, name, desc }, i) => (
            <button
              key={id}
              type="button"
              tabIndex={i === picked ? 0 : -1}
              className={`${has(id) ? '' : 'no'}${i === picked ? ' sel' : ''}`.trim()}
              style={{ '--r': `${LEAN[i % LEAN.length]}deg` } as CSSProperties}
              aria-label={`${name}, ${has(id) ? 'earned' : 'not earned yet'}: ${desc}`}
              onPointerEnter={() => look(i)}
              onFocus={() => look(i)}
              onClick={() => look(i)}
            >
              <Sticker id={id} earned={has(id)} />
            </button>
          ))}
        </div>
        <div className="about" aria-live="polite">
          <b>{current.name}</b>
          <span>{current.desc}</span>
          <em>{has(current.id) ? 'Earned' : `Not yet${missing ? `, ${missing}` : ''}`}</em>
        </div>
      </section>
      <footer>
        <Legend items={[{ keys: '\u2190 \u2192 \u2191 \u2193', label: 'look at a sticker' }]} />
        <button type="button" className="legend wall-back" tabIndex={-1} onClick={leave}>
          <span>
            <Kbd>Esc</Kbd> back
          </span>
        </button>
      </footer>
    </main>
  );
}
