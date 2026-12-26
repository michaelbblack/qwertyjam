import { useEffect, useRef, type JSX } from 'react';
import { useGameStore } from '../game/store';
import { KEY_PRIORITY, useKeyScope } from './input/keyScope';
import { songPartLabel } from './parts/partNames';
import { HoldCard } from './stage/HoldCard';
import { holdSummary } from './stage/holdSummary';
import { StageEngine } from './stage/StageEngine';
import './stage/stage.css';

function holdTheShow(): void {
  const { controller } = useGameStore.getState();
  if (controller.getState() === 'playing') controller.pause();
}

const lookingAway = () => document.hidden || !document.hasFocus();

// React only mounts the canvases and the Hold card. Everything that moves is StageEngine's, so this renders when the
// game state changes and at no other time.
export function GameScreen(): JSX.Element {
  const gameState = useGameStore((s) => s.gameState);
  const paused = gameState === 'paused';
  const house = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const engine = useRef<StageEngine | null>(null);

  useEffect(() => {
    if (!house.current || !front.current) return;
    const stage = new StageEngine({
      house: house.current,
      front: front.current,
      controller: useGameStore.getState().controller,
      partName: (song) => songPartLabel(song, useGameStore.getState().imported),
      settings: () => useGameStore.getState().settings,
    });
    engine.current = stage;
    // Lets automated browser tests look at the stage in development builds
    if (import.meta.env.DEV) (window as unknown as { __stage?: unknown }).__stage = stage;
    return () => {
      stage.dispose();
      engine.current = null;
    };
  }, []);

  // Looking away always holds the show
  useEffect(() => {
    const away = () => {
      if (lookingAway()) holdTheShow();
    };
    window.addEventListener('blur', holdTheShow);
    document.addEventListener('visibilitychange', away);
    // Focus may have gone during the count, when there was nothing to hold yet
    const timer = gameState === 'playing' ? setTimeout(away) : undefined;
    return () => {
      window.removeEventListener('blur', holdTheShow);
      document.removeEventListener('visibilitychange', away);
      clearTimeout(timer);
    };
  }, [gameState]);

  useKeyScope(
    KEY_PRIORITY.screen,
    (e) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        holdTheShow();
      } else if (e.code === 'Minus' || e.code === 'Backquote') {
        const { toggleMetronome } = useGameStore.getState();
        toggleMetronome();
        engine.current?.notice(`Metronome ${useGameStore.getState().metronome ? 'on' : 'off'}`);
      } else {
        engine.current?.press(e);
      }
    },
    { onUp: (e) => engine.current?.release(e) },
  );

  return (
    <main className="screen stage">
      <h1 className="sr">On stage</h1>
      <canvas ref={house} className="house" aria-hidden="true" />
      <canvas ref={front} aria-hidden="true" onPointerDown={holdTheShow} />
      <p className="sr" role="status">{paused ? `On hold. ${holdSummary()}` : ''}</p>
      <HoldCard open={paused} />
    </main>
  );
}
