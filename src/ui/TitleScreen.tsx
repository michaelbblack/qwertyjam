import { useEffect, useRef, useState, type JSX } from 'react';
import { DEFAULT_KEYMAP, codeToKey } from '../data/keymap';
import { useGameStore } from '../game/store';
import { KEY_PRIORITY, useKeyScope } from './input/keyScope';
import { TapeMenu, type KeyPart } from './parts/TapeMenu';
import { cues } from './sound/cues';
import { ROW_CHARS, ROW_STAGGER, rowOf } from './theme/tokens';
import { fontsLoaded, fontsReady } from './theme/fonts';
import { TitleStage, WORD } from './title/TitleStage';
import './title.css';

const OPENING_MS = 900; // from the last letter of the name to the set list
const SETTINGS_COVER_MS = 400; // the desk has slid all the way over the sign

const NUMBER_ROW = 3;

const PROFILE = 1; // its place in the menu
let backFromProfile = false; // so closing the profile returns to its own tape

// How far the name is spelled after this key
function spell(done: number, key: string): number {
  if (key === WORD[done]) return done + 1;
  return key === WORD[0] ? 1 : 0;
}

export function TitleScreen(): JSX.Element {
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const audio = useGameStore((s) => s.controller.audioEngine);

  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<TitleStage | null>(null);
  const menu = useRef<KeyPart>(null);
  const [spelled, setSpelled] = useState(0);
  const [start] = useState(() => (backFromProfile ? PROFILE : 0));
  const finished = spelled === WORD.length;

  useEffect(() => {
    if (!canvas.current) return;
    const built = new TitleStage(canvas.current);
    let gone = false;
    let resizeTimer: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => built.resize(), 120);
    };
    void fontsReady().then(() => {
      if (gone) return;
      built.resize();
      setStage(built);
      window.addEventListener('resize', onResize);
      // The sign is cut out of its typeface, so cut it again if that came late
      if (!document.fonts.check('900 40px "Big Shoulders Display"')) void fontsLoaded().then(() => !gone && built.resize());
    });
    return () => {
      gone = true;
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      built.dispose();
    };
  }, []);

  // No need to animate a sign nobody can see
  useEffect(() => {
    if (!stage) return;
    if (!settingsOpen) {
      stage.start();
      return () => stage.stop();
    }
    const timer = setTimeout(() => stage.stop(), SETTINGS_COVER_MS);
    stage.start();
    return () => {
      clearTimeout(timer);
      stage.stop();
    };
  }, [stage, settingsOpen]);

  useEffect(() => {
    backFromProfile = false;
  }, []);

  const openProfile = () => {
    backFromProfile = true;
    setScreen('profile');
  };

  // Typing the whole name opens the show
  useEffect(() => {
    if (!finished || settingsOpen) return;
    const timer = setTimeout(() => setScreen('songSelect'), OPENING_MS);
    return () => clearTimeout(timer);
  }, [finished, settingsOpen, setScreen]);

  const playKey = (key: string) => {
    const row = rowOf(key);
    if (row === null || row === NUMBER_ROW) return;
    // The first key press is also what allows sound at all
    void audio.init().then(() => audio.playNote(DEFAULT_KEYMAP[key], '8n', 0.7), (e) => console.warn('No sound:', e));
    stage?.play(key, ROW_CHARS[row].indexOf(key) + ROW_STAGGER[row] + 0.5 - 5.375, row);
    if (finished) return;
    const next = spell(spelled, key);
    if (next > spelled) cues.lamp(spelled, next === WORD.length);
    if (next === WORD.length) stage?.finale();
    setSpelled(next);
  };

  useKeyScope(KEY_PRIORITY.screen, (e) => {
    if (menu.current?.key(e)) return;
    const key = codeToKey(e.code);
    if (key && !e.repeat) playKey(key);
  });

  return (
    <main className="screen title">
      <canvas ref={canvas} aria-hidden="true" />
      <h1 className="sr">KEYTAR</h1>
      <p className="tagline">
        You already know the instrument.
        <br />
        It has been under your fingers for years.
      </p>
      <TapeMenu
        ref={menu}
        label="Main menu"
        autoFocus
        start={start}
        items={[
          { label: 'Play', note: 'pick a song', primary: true, onSelect: () => setScreen('songSelect') },
          { label: 'Profile', note: 'your pass', onSelect: openProfile },
          { label: 'Settings', note: 'sound check', onSelect: () => setSettingsOpen(true) },
        ]}
      />
      <p className="title-keys">
        Type it. It plays.
        <br />
        {[...WORD.toUpperCase()].map((letter, i) => (
          <span key={i} className={i < spelled ? 'on' : undefined}>
            {letter}
          </span>
        ))}
      </p>
    </main>
  );
}
