import { useImperativeHandle, useRef, useState, type JSX, type PointerEvent, type Ref } from 'react';
import { cues } from '../sound/cues';
import type { KeyPart } from './keyPart';

interface FaderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange(value: number): void;
  format?(value: number): string;
  vertical?: boolean; // a channel strip on the desk: lamp, tall fader, reading and paper label
  selected?: boolean; // the desk's current channel
  onFocus?(): void;
  tabIndex?: number;
  silent?: boolean; // the owner makes its own sound
  ref?: Ref<KeyPart>;
}

// A slider that moves like a mixing desk fader. Arrows along its own axis move it one step.
export function Fader(props: FaderProps): JSX.Element {
  const { label, value, min, max, step, onChange, vertical = false, selected = false, tabIndex = 0, ref } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const text = props.format ? props.format(value) : String(value);
  const position = `${((value - min) / (max - min)) * 100}%`;

  const setTo = (raw: number) => {
    const stepped = min + Math.round((raw - min) / step) * step;
    const next = Number(Math.max(min, Math.min(max, stepped)).toFixed(6)); // no 0.30000000000000004
    if (next === value) return;
    if (!props.silent) cues.tick();
    onChange(next);
  };

  const follow = (e: PointerEvent) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    const share = vertical ? (box.bottom - e.clientY) / box.height : (e.clientX - box.left) / box.width;
    setTo(min + Math.max(0, Math.min(1, share)) * (max - min));
  };

  useImperativeHandle(ref, () => ({
    key(e) {
      const up = vertical ? 'ArrowUp' : 'ArrowRight';
      const down = vertical ? 'ArrowDown' : 'ArrowLeft';
      if (e.key !== up && e.key !== down) return false;
      setTo(value + (e.key === up ? step : -step));
      return true;
    },
    focus() {
      root.current?.focus({ preventScroll: true });
    },
  }));

  const slider = {
    ref: root,
    role: 'slider',
    tabIndex,
    'aria-label': label,
    'aria-valuemin': min,
    'aria-valuemax': max,
    'aria-valuenow': value,
    'aria-valuetext': text,
    'aria-orientation': vertical ? ('vertical' as const) : ('horizontal' as const),
    onFocus: props.onFocus,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      follow(e);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (dragging) follow(e);
    },
    onPointerUp: () => setDragging(false),
    onPointerCancel: () => setDragging(false),
  };
  const state = `${selected ? ' sel' : ''}${dragging ? ' drag' : ''}`;

  if (vertical) {
    return (
      <div {...slider} className={`strip${state}`}>
        <span className="led" />
        <div className="vf" ref={track}>
          <i style={{ bottom: position }} />
        </div>
        <output>{text}</output>
        <b>{label}</b>
      </div>
    );
  }
  return (
    <div {...slider} className={`fader${state}`}>
      <div className="track" ref={track}>
        <i style={{ left: position }} />
      </div>
      <b>{text}</b>
    </div>
  );
}
