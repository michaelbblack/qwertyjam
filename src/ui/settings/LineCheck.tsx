import { useCallback, useEffect, useImperativeHandle, useRef, useState, type JSX, type ReactNode, type Ref } from 'react';
import { useGameStore } from '../../game/store';
import { KEY_PRIORITY, useKeyScope } from '../input/keyScope';
import { Kbd } from '../parts/Kbd';
import type { KeyPart } from '../parts/keyPart';
import { clock, cues, stickAt } from '../sound/cues';
import { CLICKS, CLICK_MS, LISTEN, clampOffset, judgeTaps, signed, tapDelta, type Verdict } from './lineCheck';

const FIRST_CLICK_MS = 700; // after starting
const LOOK_AHEAD_MS = 700; // clicks are handed to the audio clock this early, so stopping leaves at most one behind
const END_AFTER_CLICKS = CLICKS - 0.4;

type Phase = { kind: 'idle' } | { kind: 'running' } | Verdict | { kind: 'good'; offset: number; was: number };

interface Action {
  keys: string;
  label: string;
  run(): void;
}

interface LineCheckProps {
  open: boolean; // the desk is open: closing it stops the check
  selected: boolean;
  onSelect(): void;
  onKick(): void; // something was heard: the level meter jumps
  ref: Ref<KeyPart>;
}

// Share of the strip where a tap this late is drawn
const across = (ms: number) => `${50 + Math.max(-50, Math.min(50, (ms / 200) * 50))}%`;

function lampClass(i: number, beat: number): string {
  return `${i < LISTEN ? 'pre' : ''}${i <= beat ? ' on' : ''}`.trim();
}

// Tap along to the click and the desk works out how late your keys are heard
export function LineCheck({ open, selected, onSelect, onKick, ref }: LineCheckProps): JSX.Element {
  const updateSettings = useGameStore((s) => s.updateSettings);
  const controller = useGameStore((s) => s.controller);
  const box = useRef<HTMLDivElement>(null);
  const firstClick = useRef(0); // performance.now() of click 0
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [beat, setBeat] = useState(-1);
  const [taps, setTaps] = useState<number[]>([]);
  const tapped = useRef<number[]>([]);
  const running = phase.kind === 'running' && open;

  const rest = useCallback(() => {
    setPhase({ kind: 'idle' });
    setBeat(-1);
    setTaps([]);
  }, []);

  const start = async () => {
    onSelect();
    try {
      await controller.audioEngine.init(); // also wakes the audio clock
    } catch (e) {
      console.warn('The line check has no sound:', e); // the lamps still show the pulse
    }
    firstClick.current = performance.now() + FIRST_CLICK_MS;
    tapped.current = [];
    setTaps([]);
    setBeat(-1);
    setPhase({ kind: 'running' });
  };

  const finish = useCallback(() => {
    const verdict = judgeTaps(tapped.current);
    if (verdict.kind !== 'good') {
      cues.deny();
      setPhase(verdict);
      return;
    }
    const was = useGameStore.getState().settings.inputOffsetMs;
    updateSettings({ inputOffsetMs: clampOffset(verdict.offset) });
    setPhase({ ...verdict, was });
    cues.latch();
    controller.audioEngine.playNote('E4', '16n', 0.5);
    setTimeout(() => controller.audioEngine.playNote('A4', '8n', 0.5), 120);
  }, [controller, updateSettings]);

  // The clicks run on the audio clock, the lamps on the picture's
  const kick = useRef(onKick);
  useEffect(() => {
    kick.current = onKick;
  });
  useEffect(() => {
    if (!running) return;
    let scheduled = 0;
    let shown = -1;
    let frame = requestAnimationFrame(tick);
    function tick() {
      const now = performance.now();
      const time = clock();
      const clickAt = (i: number) => firstClick.current + i * CLICK_MS;
      while (scheduled < CLICKS && clickAt(scheduled) - now < LOOK_AHEAD_MS) {
        if (time && clickAt(scheduled) > now) {
          stickAt(time.audio + (clickAt(scheduled) - time.perf) / 1000, scheduled % 4 === 0);
        }
        scheduled++;
      }
      const at = Math.floor((now - firstClick.current) / CLICK_MS);
      if (at !== shown && at >= 0 && at < CLICKS) {
        shown = at;
        setBeat(at);
        kick.current();
      }
      if (now > clickAt(END_AFTER_CLICKS)) finish();
      else frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  }, [running, finish]);

  // While it runs every letter is a tap, and Escape stops the check instead of closing the desk
  useKeyScope(
    KEY_PRIORITY.capture,
    (e) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        cues.latch();
        rest();
      } else if (e.key.length === 1 && e.key !== ' ') {
        cues.tick();
        onKick();
        // Read the clock the way the game does when it grades a note
        const delta = tapDelta(performance.now() - firstClick.current);
        if (delta === null) return;
        tapped.current.push(delta);
        setTaps([...tapped.current]);
      }
    },
    { active: running },
  );

  const again: Action = { keys: 'Enter', label: 'try again', run: () => void start() };
  const leave: Action = { keys: 'Esc', label: 'leave it', run: rest };

  let message: ReactNode;
  let actions: Action[];
  switch (phase.kind) {
    case 'idle':
      message = 'Tap any letter in time with the click. Four to listen, eight that count.';
      actions = [{ keys: 'Enter', label: 'start', run: () => void start() }];
      break;
    case 'running': {
      const last = taps.at(-1);
      if (last !== undefined) {
        message = `${taps.length} heard. Last one ${Math.abs(Math.round(last))} ms ${last < 0 ? 'early' : 'late'}.`;
      } else {
        message = beat < LISTEN ? 'Listen for four, then tap.' : 'Now you.';
      }
      actions = [{ keys: 'Esc', label: 'stop', run: rest }];
      break;
    }
    case 'few':
      message = (
        <>
          <b>Only heard {taps.length} of 8.</b> Five are needed for a fair reading. Your offset has not changed.
        </>
      );
      actions = [again, leave];
      break;
    case 'loose':
      message = (
        <>
          <b>Too loose to trust.</b> Your taps swung about {phase.swing} ms either way. Your offset has not changed.
        </>
      );
      actions = [again, leave];
      break;
    case 'good': {
      const was = 'was' in phase ? phase.was : 0;
      message = (
        <>
          <b>
            You land {Math.abs(phase.offset)} ms {phase.offset < 0 ? 'early' : 'late'}.
          </b>{' '}
          The fader moved from {signed(was)} to {signed(clampOffset(phase.offset))}, so that now counts as dead on.
        </>
      );
      actions = [
        { keys: 'Enter', label: 'keep it', run: rest },
        { keys: 'R', label: 'run it again', run: () => void start() },
        {
          keys: 'Esc',
          label: 'put it back',
          run: () => {
            updateSettings({ inputOffsetMs: was });
            rest();
          },
        },
      ];
      break;
    }
  }

  useImperativeHandle(ref, () => ({
    key(e) {
      const pressed = e.key === 'Escape' ? 'Esc' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      const action = actions.find((a) => a.keys === pressed);
      if (!action) return false;
      if (!e.repeat) action.run();
      return true;
    },
    focus() {
      box.current?.focus({ preventScroll: true });
    },
  }));

  const state = `${phase.kind === 'few' || phase.kind === 'loose' ? ' bad' : ''}${selected ? ' sel' : ''}`;
  return (
    <div
      ref={box}
      className={`line${state}`}
      role="group"
      aria-label="Line check"
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
    >
      <h3>Line check</h3>
      <div className="line-lamps" aria-hidden="true">
        {Array.from({ length: CLICKS }, (_, i) => (
          <i key={i} className={lampClass(i, beat)} />
        ))}
      </div>
      <div className="line-strip" aria-hidden="true">
        <u />
        <s />
        {taps.map((ms, i) => (
          <i key={i} style={{ left: across(ms) }} />
        ))}
        {phase.kind === 'good' && <i className="mean" style={{ left: across(phase.offset) }} />}
      </div>
      <div className="line-ends" aria-hidden="true">
        <span>early</span>
        <span>on the click</span>
        <span>late</span>
      </div>
      <p aria-live="polite">{message}</p>
      <div className="line-actions">
        {actions.map((action) => (
          <button key={action.keys} type="button" tabIndex={-1} onClick={action.run}>
            <Kbd>{action.keys}</Kbd> {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
