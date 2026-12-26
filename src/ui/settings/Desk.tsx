import { useEffect, useRef, useState, type JSX } from 'react';
import { useGameStore } from '../../game/store';
import { KEY_PRIORITY, useKeyScope } from '../input/keyScope';
import { Fader } from '../parts/Fader';
import { Kbd } from '../parts/Kbd';
import { Legend } from '../parts/Legend';
import { Switch } from '../parts/Switch';
import type { KeyPart } from '../parts/keyPart';
import { cues } from '../sound/cues';
import { useReducedMotion } from '../theme/useReducedMotion';
import { LevelMeter } from './LevelMeter';
import { LineCheck } from './LineCheck';
import { OFFSET_LIMIT, signed } from './lineCheck';

type FaderSetting = 'volume' | 'scrollSpeed' | 'inputOffsetMs' | 'houseLights';

interface FaderChannel {
  setting: FaderSetting;
  label: string;
  min: number;
  max: number;
  step: number;
  format(value: number): string;
  note: string;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

const FADERS: readonly FaderChannel[] = [
  {
    setting: 'volume',
    label: 'Volume',
    min: 0,
    max: 1,
    step: 0.05,
    format: percent,
    note: 'Everything you hear, menus included.',
  },
  {
    setting: 'scrollSpeed',
    label: 'Note speed',
    min: 0.5,
    max: 2,
    step: 0.1,
    format: percent,
    note: 'How fast notes come down the catwalk. Slower shows more of them. The music does not change.',
  },
  {
    setting: 'inputOffsetMs',
    label: 'Input offset',
    min: -OFFSET_LIMIT,
    max: OFFSET_LIMIT,
    step: 5,
    format: (ms) => `${signed(ms)} ms`,
    note: 'Positive if you land late. The line check on the right sets this for you.',
  },
  {
    setting: 'houseLights',
    label: 'House lights',
    min: 0.2,
    max: 1,
    step: 0.05,
    format: percent,
    note: 'Turns down the crowd, beams and room. The catwalk stays bright.',
  },
];

// Channels from left to right: the faders, two switches one above the other, the line check
const HINTS = FADERS.length;
const MOTION = HINTS + 1;
const LINE = HINTS + 2;
const CHANNELS = LINE + 1;

const HINTS_NOTE = 'Lights up the keys that are coming next.';
const MOTION_NOTE = 'Stops swaying, jumping, sparks and confetti. The rooms still change.';
const LINE_NOTE = 'Tap along to eight clicks and the desk works out your offset.';

function noteFor(channel: number): string {
  if (channel < HINTS) return FADERS[channel].note;
  if (channel === HINTS) return HINTS_NOTE;
  return channel === MOTION ? MOTION_NOTE : LINE_NOTE;
}

function sideways(e: KeyboardEvent): number {
  if (e.key === 'Tab') return e.shiftKey ? -1 : 1;
  return e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
}

export function Desk(): JSX.Element {
  // Read here, not passed down: while the desk slides away it is still mounted, but no longer has the keyboard
  const open = useGameStore((s) => s.settingsOpen);
  const setOpen = useGameStore((s) => s.setSettingsOpen);
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const audio = useGameStore((s) => s.controller.audioEngine);
  const reduced = useReducedMotion();
  const [channel, setChannel] = useState(0);
  const parts = useRef<Array<KeyPart | null>>([]);
  const kick = useRef(0);

  useEffect(() => {
    parts.current[channel]?.focus();
  }, [channel]);

  const close = () => {
    cues.tape();
    setOpen(false);
  };

  const setFader = (setting: FaderSetting, value: number) => {
    updateSettings({ [setting]: value });
    kick.current = 0.6;
    // Volume is judged by ear, so it plays you a note
    if (setting === 'volume' && audio.isReady()) audio.playNote('A3', '16n', 0.6);
    else cues.tick();
  };

  const onKey = (e: KeyboardEvent) => {
    if (channel === LINE && parts.current[LINE]?.key(e)) return;
    if (e.key === 'Escape') {
      if (!e.repeat) close();
      return;
    }
    const step = sideways(e);
    if (step) {
      if (e.repeat) return;
      cues.tick();
      setChannel((channel + step + CHANNELS) % CHANNELS);
      return;
    }
    const isSwitch = channel === HINTS || channel === MOTION;
    if (isSwitch && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      if (e.repeat) return;
      cues.tick();
      setChannel(channel === HINTS ? MOTION : HINTS);
      return;
    }
    if (channel !== LINE) parts.current[channel]?.key(e);
  };
  useKeyScope(KEY_PRIORITY.overlay, onKey, { active: open });

  const strip = (i: number) => ({
    ref: (part: KeyPart | null) => {
      parts.current[i] = part;
    },
    selected: channel === i,
    tabIndex: channel === i ? 0 : -1,
    onFocus: () => setChannel(i),
  });

  return (
    <div className="desk">
      <header>
        <h2>Sound check</h2>
        <LevelMeter kick={kick} />
      </header>
      <div className="desk-strips">
        {FADERS.map(({ setting, label, min, max, step, format }, i) => (
          <Fader
            key={setting}
            {...strip(i)}
            vertical
            silent
            label={label}
            value={settings[setting]}
            min={min}
            max={max}
            step={step}
            format={format}
            onChange={(value) => setFader(setting, value)}
          />
        ))}
        <div className="desk-latches">
          <Switch
            {...strip(HINTS)}
            latch
            label="Key hints"
            on={settings.keyHints}
            onChange={(on) => updateSettings({ keyHints: on })}
          />
          <Switch
            {...strip(MOTION)}
            latch
            label="Reduce motion"
            on={reduced}
            onChange={(on) => updateSettings({ reduceMotion: on ? 'on' : 'off' })}
          />
        </div>
        <LineCheck
          ref={(part) => {
            parts.current[LINE] = part;
          }}
          open={open}
          selected={channel === LINE}
          onSelect={() => setChannel(LINE)}
          onKick={() => {
            kick.current = 1;
          }}
        />
      </div>
      <p className="desk-note" aria-live="polite">
        {noteFor(channel)}
      </p>
      <footer>
        <Legend
          items={[
            { keys: '\u2190 \u2192', label: 'channel' },
            { keys: '\u2191 \u2193', label: 'move it' },
            { keys: 'Enter', label: 'switch, start the line check' },
          ]}
        />
        <button type="button" className="legend desk-done" tabIndex={-1} onClick={close}>
          <span>
            <Kbd>Esc</Kbd> done
          </span>
        </button>
      </footer>
    </div>
  );
}
