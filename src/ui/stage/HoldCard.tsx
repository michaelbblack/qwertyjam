import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { useGameStore } from '../../game/store';
import { KEY_PRIORITY, useKeyScope } from '../input/keyScope';
import { TapeMenu, type KeyPart, type TapeItem } from '../parts/TapeMenu';
import { holdMotion } from '../theme/motion';
import { useDirector } from '../transition/Director';
import { holdSummary } from './holdSummary';

export function HoldCard({ open }: { open: boolean }): JSX.Element {
  const menu = useRef<KeyPart>(null);

  // Ends the moment the show goes on, not when the card has left
  useKeyScope(
    KEY_PRIORITY.hold,
    (e) => {
      if (e.key === 'Escape') {
        if (!e.repeat) resume();
      } else {
        menu.current?.key(e);
      }
    },
    { active: open },
  );

  return <AnimatePresence>{open && <Card key="hold" menu={menu} />}</AnimatePresence>;
}

function resume(): void {
  useGameStore.getState().controller.resumeWithRunUp();
}

function Card({ menu }: { menu: RefObject<KeyPart | null> }): JSX.Element {
  const present = useIsPresent();
  const { launch } = useDirector();
  const [summary] = useState(holdSummary);

  // Held again while the last card was still leaving: it is the same card, so start it over
  useEffect(() => {
    if (present) menu.current?.focus(0);
  }, [present, menu]);

  const items: TapeItem[] = [
    { label: 'Resume', note: 'rewinds three beats and counts you in', primary: true, onSelect: resume },
    { label: 'Sound check', note: 'speed, offset, lights', onSelect: () => useGameStore.getState().setSettingsOpen(true) },
    { label: 'From the top', onSelect: () => void launch(null, () => useGameStore.getState().startGame()) },
    { label: 'End the set', note: 'keeps no record', onSelect: () => useGameStore.getState().endSetEarly() },
    { label: 'Leave', note: 'back to the set list', onSelect: () => useGameStore.getState().returnToMenu() },
  ];

  return (
    <div className="hold" role="dialog" aria-modal="true" aria-labelledby="hold-title" aria-describedby="hold-info" inert={!present}>
      <motion.div className="holdcard" variants={holdMotion} initial="from" animate="shown" exit="gone">
        <i className="tp" />
        <h2 id="hold-title">Hold</h2>
        <p id="hold-info">{summary}</p>
        <TapeMenu ref={menu} items={items} label="On hold" autoFocus />
      </motion.div>
    </div>
  );
}
