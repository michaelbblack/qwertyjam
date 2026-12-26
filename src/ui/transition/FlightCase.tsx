import { useImperativeHandle, useRef, type JSX, type Ref } from 'react';
import { cues } from '../sound/cues';
import { EASE } from '../theme/motion';
import { beat, play, strike } from './animate';

export interface Cover {
  close(): Promise<void>; // resolves when the picture is fully covered
  open(): Promise<void>; // resolves when it is clear again
  hide(): void; // away at once
}

interface FlightCaseProps {
  onSlam(): void;
  ref: Ref<Cover>;
}

const OPENING = 'cubic-bezier(.5,0,.2,1)';

// Two lids of a flight case meet in the middle and latch
export function FlightCase({ onSlam, ref }: FlightCaseProps): JSX.Element {
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const latches = useRef<HTMLDivElement>(null);
  const leak = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => {
    const latchList = () => [...(latches.current?.children ?? [])];

    const hide = () => strike(left.current, right.current, latches.current, leak.current, ...latchList());

    const close = async () => {
      const slide = (from: string) => [{ transform: `translateX(${from})` }, { transform: 'none' }];
      await Promise.all([
        play(left.current, slide('-104%'), 300, { easing: EASE.slamIn }),
        play(right.current, slide('104%'), 300, { easing: EASE.slamIn }),
      ]);
      cues.slam();
      onSlam();
      if (latches.current) latches.current.style.visibility = 'visible';
      latchList().forEach((latch, i) => {
        const turn = [{ transform: 'rotate(90deg)' }, { transform: 'rotate(-8deg)', offset: 0.7 }, { transform: 'none' }];
        void play(latch, turn, 150, { delay: 50 + i * 45, easing: 'ease-out' });
      });
    };

    const open = async () => {
      await beat(260);
      cues.latch();
      latchList().forEach((latch, i) => {
        void play(latch, [{ transform: 'none' }, { transform: 'rotate(90deg)' }], 110, { delay: i * 30 });
      });
      await beat(150);
      strike(latches.current, ...latchList());
      // Light from the next room comes through the seam first
      const light = [
        { opacity: 0, transform: 'scaleX(.1)' },
        { opacity: 1, transform: 'scaleX(1)', offset: 0.35 },
        { opacity: 0, transform: 'scaleX(7)' },
      ];
      const lift = (nudge: string, away: string) => [
        { transform: 'none' },
        { transform: `translateX(${nudge})`, offset: 0.22 },
        { transform: `translateX(${away})` },
      ];
      await Promise.all([
        play(leak.current, light, 430, { easing: 'ease-in' }),
        play(left.current, lift('-1.2%', '-104%'), 470, { easing: OPENING }),
        play(right.current, lift('1.2%', '104%'), 470, { easing: OPENING }),
      ]);
      hide();
    };

    return { close, open, hide };
  });

  return (
    <>
      <div className="lid l" ref={left}>
        <b>KEY</b>
        <small>This side up</small>
      </div>
      <div className="lid r" ref={right}>
        <b>TAR</b>
        <small>Load in: stage left</small>
      </div>
      <div className="latches" ref={latches}>
        <i />
        <i />
      </div>
      <div className="leak" ref={leak} />
    </>
  );
}
