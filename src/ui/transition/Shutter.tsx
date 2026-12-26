import { useImperativeHandle, useRef, type JSX, type Ref } from 'react';
import { cues } from '../sound/cues';
import { beat, play, strike } from './animate';
import type { Cover } from './FlightCase';

interface ShutterProps {
  onSlam(): void;
  ref: Ref<Cover>;
}

// The roller door of the loading dock: drops, bounces once, rolls back up
export function Shutter({ onSlam, ref }: ShutterProps): JSX.Element {
  const door = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    async close() {
      const drop = [
        { transform: 'translateY(-103%)' },
        { transform: 'none', offset: 0.72 },
        { transform: 'translateY(-2.6%)', offset: 0.86 },
        { transform: 'none' },
      ];
      await play(door.current, drop, 420, { easing: 'cubic-bezier(.55,0,.8,.7)' });
      cues.slam();
      onSlam();
    },
    async open() {
      await beat(150);
      cues.latch();
      const roll = [
        { transform: 'none' },
        { transform: 'translateY(1%)', offset: 0.12 },
        { transform: 'translateY(-103%)' },
      ];
      await play(door.current, roll, 430, { easing: 'cubic-bezier(.5,0,.25,1)' });
      strike(door.current);
    },
    hide() {
      strike(door.current);
    },
  }));

  return (
    <div className="shutter" ref={door}>
      <b>Load out</b>
      <small>Mind your fingers</small>
    </div>
  );
}
