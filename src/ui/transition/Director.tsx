// Decides which screen is on and starts every run. The next screen is only ever mounted while the picture is fully
// covered: by a flight case, by the dock shutter, or by the dark around the follow-spot.
import { useLayoutEffect, useRef, useSyncExternalStore, type JSX, type ReactNode } from 'react';
import { create } from 'zustand';
import { useGameStore, type Screen } from '../../game/store';
import { KEY_PRIORITY, useKeyScope } from '../input/keyScope';
import { cues } from '../sound/cues';
import { unit } from '../theme/tokens';
import { motionFlag } from '../theme/useReducedMotion';
import { beat, painted, shake, wait } from './animate';
import { bandReady, type LaunchResult } from './bandReady';
import { Cue, type CueCard } from './Cue';
import { FlightCase, type Cover } from './FlightCase';
import { Iris, easeIn, easeInOut, easeOut, fullRadius } from './iris';
import { Shutter } from './Shutter';
import './transition.css';

interface DirectorState {
  covered: boolean; // a transition or a launch hides the picture: screens get no keys, clicks or focus
  shown: Screen; // the screen that is really mounted. Follows store.screen, but only changes under cover.
}

// Outside React's tree, so Toasts and Settings can read it although they are not inside <Director>
const useStage = create<DirectorState>(() => ({ covered: false, shown: useGameStore.getState().screen }));
const show = (shown: Screen) => useStage.setState({ shown });

const DARK = [false, false, false, false, false];
const useCueCard = create<CueCard>(() => ({ up: false, title: '', part: '', note: '', lit: DARK }));

// The scenery, there while <Director> is mounted
interface Rig {
  flightCase: Cover;
  shutter: Cover;
  iris: Iris;
}
let rig: Rig | null = null;

const U = () => unit(innerWidth, innerHeight);

function clearScenery(): void {
  useCueCard.setState({ up: false });
  rig?.flightCase.hide();
  rig?.shutter.hide();
  rig?.iris.hide();
}

/* ───────── From screen to screen */

// Mounts what the store asks for now, which may be newer than what this transition set out for
async function swap(): Promise<void> {
  show(useGameStore.getState().screen);
  await painted();
}

// The end of a run: the spot closes on the strike line, goes out, and finds the grade
async function walkOff({ iris }: Rig): Promise<void> {
  const w = innerWidth;
  const h = innerHeight;
  const fourRows = !useGameStore.getState().selectedSong?.keymap;
  const strikeLine = h - ((fourRows ? 200 : 184) + 58) * U();
  iris.aim(w / 2, h * 0.42, fullRadius(w / 2, h * 0.42));
  if (!motionFlag.reduced) await iris.go(105 * U(), 620, easeInOut, w / 2, strikeLine + 110 * U());
  await beat(200);
  cues.latch();
  await iris.go(0, 170, easeIn);
  await swap();
  await beat(160);
  iris.aim(w * 0.25, h * 0.4);
  if (!motionFlag.reduced) await iris.go(h * 0.42, 340, easeOut);
  await iris.open(460, easeInOut);
}

async function change(from: Screen, to: Screen): Promise<void> {
  if (!rig) return show(to);
  if (from === 'game' && to === 'results') return walkOff(rig);
  const goingOut = to === 'profile' || from === 'profile' || (from === 'title' && to === 'songSelect');
  const cover = goingOut ? rig.flightCase : rig.shutter;
  await cover.close();
  await swap();
  await cover.open();
}

let busy = false;

// Catches up with store.screen. Changes asked for on the way queue by themselves: the latest wins.
async function follow(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const from = useStage.getState().shown;
      const to = useGameStore.getState().screen;
      if (from === to) break;
      useStage.setState({ covered: true });
      await change(from, to);
    }
  } catch (e) {
    console.error('A transition broke off:', e);
    clearScenery();
    show(useGameStore.getState().screen);
  } finally {
    busy = false;
    useStage.setState({ covered: false });
  }
}

useGameStore.subscribe((s, prev) => {
  if (s.screen !== prev.screen) void follow();
});

/* ───────── Launching a run */

const LAMP_MS = 120;
const CHASE_MS = 150;
const START_ON_LAMP = 4; // the last. The countdown starts with the load, so any earlier and the "3" goes by in the dark.

// Escape turns a launch round until the moment the stage is about to be seen
let cancellable = false;
let cancelled = false;

function cancelLaunch(): void {
  if (!cancellable || cancelled) return;
  cancelled = true;
  cues.deny();
  useCueCard.setState({ note: 'Back to the set list' });
}

// "Lead Vocals, standard. 9 players taking their places"
function describePart(): Pick<CueCard, 'title' | 'part'> {
  const { selectedSong: song, selectedLayer, imported } = useGameStore.getState();
  if (!song) return { title: '', part: '' };
  const layer = song.layers[selectedLayer]?.name ?? '';
  if (!song.partName) return { title: song.title, part: layer };
  const tracks = imported.find((e) => e.summary.tabId === song.band?.tabId)?.summary.tracks.length ?? 1;
  const others = tracks > 1 ? `. ${tracks - 1} ${tracks > 2 ? 'players' : 'player'} taking their places` : '';
  return { title: song.title, part: `${song.partName}, ${layer.toLowerCase()}${others}` };
}

const lampsUpTo = (n: number) => DARK.map((_, i) => i <= n);

// In the dark: the card, the lamps, and the band finding its places
async function standBy(start: () => Promise<void>): Promise<LaunchResult> {
  if (cancelled) return 'cancelled'; // turned round before the dark
  useCueCard.setState({ up: true, note: '', lit: DARK, ...describePart() });
  let answer: 'playing' | 'failed' | null = null;
  let answered: Promise<void> | null = null;

  for (let i = 0; i < DARK.length; i++) {
    await wait(LAMP_MS);
    if (cancelled && !answered) return 'cancelled';
    useCueCard.setState({ lit: lampsUpTo(i) });
    cues.tick();
    if (i === START_ON_LAMP) {
      answered = bandReady(start).then((result) => {
        answer = result;
        if (result === 'playing' && !cancelled) show('game');
      });
    }
  }

  for (let i = 0; !answer; i++) {
    if (!cancelled) useCueCard.setState({ note: 'The band is tuning up' });
    if (!motionFlag.reduced) useCueCard.setState({ lit: DARK.map((_, k) => k === i % DARK.length) });
    if (i % DARK.length === 0) cues.tick();
    await Promise.race([answered, wait(CHASE_MS)]);
  }
  useCueCard.setState({ lit: lampsUpTo(DARK.length) });
  if (cancelled) return 'cancelled';
  cancellable = false;
  if (answer === 'playing') {
    useCueCard.setState({ note: '' });
    await painted();
  }
  return answer;
}

async function runLaunch({ iris }: Rig, from: DOMRect | null, start: () => Promise<void>): Promise<LaunchResult> {
  const w = innerWidth;
  const h = innerHeight;
  const origin = useStage.getState().shown;
  const x = from ? from.left + from.width / 2 : w / 2;
  const y = from ? from.top + from.height / 2 : h * 0.6;

  // The spot finds the button, catches it, shuts
  iris.aim(x, y, fullRadius(x, y));
  cues.drop();
  if (!motionFlag.reduced) await iris.go(Math.max(90 * U(), (from?.width ?? 0) * 0.72), 430, easeInOut);
  await beat(130);
  cues.latch();
  await iris.go(0, 190, easeIn);

  const result = await standBy(start);
  if (result === 'playing') {
    useCueCard.setState({ up: false });
    cues.latch();
    await beat(60);
    iris.aim(w / 2, h * 0.8);
    cues.stick(true);
    if (!motionFlag.reduced) await iris.go(120 * U(), 140, easeOut);
    await iris.open(420, easeInOut, w / 2, h * 0.42);
    return result;
  }

  // There is no stage to go back to, wherever the launch came from
  useGameStore.getState().returnToMenu();
  show('songSelect');
  useCueCard.setState({ up: false });
  await painted();
  await beat(140); // the card is gone before the picture comes back
  if (result === 'failed') cues.deny();
  if (origin !== 'songSelect' || result === 'cancelled') iris.aim(w / 2, h / 2);
  await iris.open(420, easeOut);
  return result;
}

// The only way to start a run: Go, Encore, Slower and From the top all come through here.
// `from` is the button the spotlight finds, or null for the middle of the picture.
async function launch(from: DOMRect | null, start: () => Promise<void>): Promise<LaunchResult> {
  if (busy || !rig) return 'cancelled';
  busy = true;
  cancellable = true;
  cancelled = false;
  useStage.setState({ covered: true });
  let result: LaunchResult = 'failed';
  try {
    result = await runLaunch(rig, from, start);
  } catch (e) {
    console.error('The launch broke off:', e);
    useGameStore.getState().returnToMenu();
    clearScenery();
    show('songSelect');
  }
  cancellable = false;
  busy = false;
  await follow(); // lifts the cover, or goes on to a screen asked for in the meantime
  return result;
}

/* ───────── What the rest of the interface sees */

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its component
export function useDirector(): DirectorState & { launch: typeof launch } {
  const { covered, shown } = useSyncExternalStore(useStage.subscribe, useStage.getState);
  return { covered, shown, launch };
}

export function Director({ children }: { children: (shown: Screen) => ReactNode }): JSX.Element {
  const { covered, shown } = useDirector();
  const card = useCueCard();
  const layer = useRef<HTMLDivElement>(null);
  const flightCase = useRef<Cover>(null);
  const shutter = useRef<Cover>(null);
  const spot = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    if (!flightCase.current || !shutter.current || !spot.current) return;
    rig = { flightCase: flightCase.current, shutter: shutter.current, iris: new Iris(spot.current) };
    return () => {
      rig = null;
    };
  }, []);

  // Nothing below a cover gets a key. The load cannot be stopped, only what comes after it.
  useKeyScope(
    KEY_PRIORITY.cover,
    (e) => {
      if (e.key === 'Escape' && !e.repeat) cancelLaunch();
    },
    { active: covered },
  );

  return (
    <>
      <div className="shown" inert={covered}>{children(shown)}</div>
      <div className="tx" ref={layer}>
        <FlightCase ref={flightCase} onSlam={() => shake(layer.current, 9 * U())} />
        <Shutter ref={shutter} onSlam={() => shake(layer.current, 7 * U())} />
        <canvas className="iris" ref={spot} aria-hidden="true" />
        <Cue {...card} />
      </div>
    </>
  );
}
