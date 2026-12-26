import { useEffect, useRef, useState, type JSX } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from '../game/store';
import { Sticker } from './stickers/Sticker';
import { cues } from './sound/cues';
import { toastMotion } from './theme/motion';
import { toCard, type ToastCard } from './toasts/cards';
import { useDirector } from './transition/Director';
import './toasts/toasts.css';

const SHOW_MS = 4200;
const SHOW_WHILE_OTHERS_WAIT_MS = 2400;
const SHOW_ERROR_MS = 6500;
const READ_MS = 1200; // a reward cut off sooner than this by a change of screen comes back

// Results sends this once the grade has landed, with the achievement it has stuck beside it
const REVEAL_DONE = 'keytar:reveal-done';

function Art({ card }: { card: ToastCard }): JSX.Element | null {
  switch (card.kind) {
    case 'achievement':
      return <Sticker id={card.achievementId} />;
    case 'level':
      return (
        <span className="mini">
          <small>Level</small>
          <b>{card.level}</b>
        </span>
      );
    case 'error':
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M8 8l24 24M32 8 8 32" stroke="currentColor" strokeWidth="7" />
        </svg>
      );
    case 'ok':
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M6 21l10 10 18-22" stroke="currentColor" strokeWidth="7" fill="none" />
        </svg>
      );
  }
}

function showTime(card: ToastCard, othersWait: boolean): number {
  if (othersWait) return SHOW_WHILE_OTHERS_WAIT_MS;
  return card.kind === 'error' ? SHOW_ERROR_MS : SHOW_MS;
}

// The store drops a toast 4.5 s after it is pushed, long before the grade lands. So each one is copied into a queue
// here and shown when nothing is going on: never over the catwalk, in a transition, or before the grade.
export function Toasts(): JSX.Element {
  const { covered, shown } = useDirector();
  const [queue, setQueue] = useState<ToastCard[]>([]);
  const [revealed, setRevealed] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    let lastId = 0;
    return useGameStore.subscribe((s) => {
      const fresh = s.toasts.filter((t) => t.id > lastId);
      if (fresh.length === 0) return;
      lastId = Math.max(...fresh.map((t) => t.id));
      setQueue((q) => [...q, ...fresh.map(toCard)]);
    });
  }, []);

  useEffect(() => {
    const onReveal = (e: Event) => {
      const { shownAchievementId } = (e as CustomEvent<{ shownAchievementId: string | null }>).detail;
      setQueue((q) => q.filter((c) => c.kind !== 'achievement' || c.achievementId !== shownAchievementId));
      setRevealed(true);
    };
    window.addEventListener(REVEAL_DONE, onReveal);
    return () => window.removeEventListener(REVEAL_DONE, onReveal);
  }, []);

  // The next results start with their own reveal
  if (revealed && shown !== 'results') setRevealed(false);

  // After a D or an F the good news waits for the next menu
  const grade = useGameStore((s) => (shown === 'results' ? s.controller.getResults()?.grade : undefined));
  const waitForGrade = shown === 'results' && (!revealed || grade === 'D' || grade === 'F');
  const held = covered || shown === 'game' || waitForGrade;
  const card = held ? undefined : queue.at(0);
  const othersWait = queue.length > 1;
  const cardId = card?.id;
  const kind = card?.kind;

  useEffect(() => {
    if (cardId === undefined) return;
    shownAt.current = performance.now();
    return () => {
      // Taken down by a transition. News about the last screen is stale by the next one, a reward is not.
      const reward = kind === 'achievement' || kind === 'level';
      const read = performance.now() - shownAt.current > READ_MS;
      if (read || !reward) setQueue((q) => q.filter((c) => c.id !== cardId));
    };
  }, [cardId, kind]);

  useEffect(() => {
    if (cardId === undefined) return;
    if (kind === 'error') {
      cues.deny();
      return;
    }
    cues.tape();
    const timer = setTimeout(() => cues.latch(), 160);
    return () => clearTimeout(timer);
  }, [cardId, kind]);

  const dismiss = (id: number) => setQueue((q) => q.filter((c) => c.id !== id));

  useEffect(() => {
    if (!card) return;
    const left = showTime(card, othersWait) - (performance.now() - shownAt.current);
    const timer = setTimeout(() => dismiss(card.id), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [card, othersWait]);

  return (
    <div className={`toasts on-${shown}`}>
      <AnimatePresence mode="wait">
        {card && (
          <motion.div
            key={card.id}
            role={card.kind === 'error' ? 'alert' : 'status'}
            variants={toastMotion}
            initial="from"
            animate="shown"
            exit="gone"
          >
            <button type="button" tabIndex={-1} className={`toast ${card.kind}`} onClick={() => dismiss(card.id)}>
              <Art card={card} />
              <span>
                <b>{card.title}</b>
                {card.desc}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
