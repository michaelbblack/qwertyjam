import { useEffect, useRef, type JSX } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from '../game/store';
import { focusWhenLive } from './parts/keyPart';
import { cues } from './sound/cues';
import { overlayMotion } from './theme/motion';
import { Desk } from './settings/Desk';
import './settings/settings.css';

// Settings: a mixing desk that slides up over whatever screen you were on
export function SettingsPanel(): JSX.Element {
  const open = useGameStore((s) => s.settingsOpen);
  const cameFrom = useRef<Element | null>(null);

  useEffect(
    () =>
      // Straight from the store: by the time React has rendered, the screen underneath is inert and has lost its focus
      useGameStore.subscribe((s, prev) => {
        if (!s.settingsOpen || prev.settingsOpen) return;
        cameFrom.current = document.activeElement;
        cues.latch();
      }),
    [],
  );

  useEffect(() => {
    const target = cameFrom.current;
    if (open || !(target instanceof HTMLElement) || !target.isConnected) return;
    cameFrom.current = null;
    return focusWhenLive(target);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="desk"
          className="desk-over"
          role="dialog"
          aria-modal="true"
          aria-label="Sound check"
          variants={overlayMotion}
          initial="from"
          animate="shown"
          exit="gone"
        >
          <Desk />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
