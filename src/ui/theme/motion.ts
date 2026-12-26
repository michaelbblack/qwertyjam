// Things have weight: they slam, snap and settle. Same curves and times as the CSS variables.
import type { Variants } from 'framer-motion';

type Bezier = [number, number, number, number];

// For framer-motion
const SNAP: Bezier = [0.2, 1.3, 0.35, 1]; // tape, faders, tiles: overshoots once
const SLAM_IN: Bezier = [0.6, 0, 0.9, 0.5]; // accelerates into the stop

// For element.animate()
export const EASE = { slamIn: `cubic-bezier(${SLAM_IN.join(',')})` };

// Milliseconds
const TIME = { move: 220, panel: 340, panelOut: 240, hold: 320, toast: 300, sticker: 300 };

const sec = (ms: number) => ms / 1000;

// Mount and unmount animations: <motion.div variants={overlayMotion} initial="from" animate="shown" exit="gone">
export const overlayMotion: Variants = {
  from: { y: '100%' },
  shown: { y: 0, transition: { duration: sec(TIME.panel), ease: [0.2, 1, 0.3, 1] } },
  gone: { y: '102%', transition: { duration: sec(TIME.panelOut), ease: SLAM_IN } },
};

export const holdMotion: Variants = {
  from: { y: '-60vh', rotate: -3 },
  shown: { y: 0, rotate: 0, transition: { duration: sec(TIME.hold), ease: SNAP } },
  gone: { y: '-110vh', rotate: 2, transition: { duration: sec(TIME.move), ease: SLAM_IN } },
};

export const toastMotion: Variants = {
  from: { x: '-105%', rotate: -3 },
  shown: { x: 0, rotate: 0, transition: { duration: sec(TIME.toast), ease: SNAP } },
  gone: { x: '-105%', rotate: -3, transition: { duration: sec(TIME.toast), ease: SNAP } },
};

export const stickerMotion: Variants = {
  from: { scale: 2.6, rotate: 16, opacity: 0 },
  shown: { scale: 1, rotate: -9, opacity: 1, transition: { duration: sec(TIME.sticker), ease: [0.5, 0, 0.6, 1.5] } },
};
