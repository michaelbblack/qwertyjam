import { useImperativeHandle, useRef, type JSX, type Ref } from 'react';
import { cues } from '../sound/cues';
import type { KeyPart } from './keyPart';

interface SwitchProps {
  label: string;
  on: boolean;
  onChange(on: boolean): void;
  latch?: boolean; // the big latching button on the desk, instead of a small slide switch
  selected?: boolean; // the desk's current channel
  onFocus?(): void;
  tabIndex?: number;
  silent?: boolean; // the owner makes its own sound
  ref?: Ref<KeyPart>;
}

// On or off. Enter and Space flip it.
export function Switch(props: SwitchProps): JSX.Element {
  const { label, on, onChange, latch = false, selected = false, onFocus, tabIndex = 0, silent = false, ref } = props;
  const button = useRef<HTMLButtonElement>(null);

  const flip = () => {
    if (!silent) cues.latch();
    onChange(!on);
  };

  useImperativeHandle(ref, () => ({
    key(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return false;
      if (!e.repeat) flip();
      return true;
    },
    focus() {
      button.current?.focus({ preventScroll: true });
    },
  }));

  return (
    <button
      ref={button}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      tabIndex={tabIndex}
      className={`${latch ? 'lsw' : 'sw'}${on ? ' on' : ''}${selected ? ' sel' : ''}`}
      onFocus={onFocus}
      onClick={flip}
    >
      <i />
      {latch ? <b>{label}</b> : <span>{label}</span>}
      {latch && <output>{on ? 'On' : 'Off'}</output>}
    </button>
  );
}
