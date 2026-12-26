// Turns the store's plain toasts into the cards the interface shows
import { ACHIEVEMENTS } from '../../game/progression';
import type { Toast } from '../../game/store';

export type ToastCard = { id: number; title: string; desc: string } & (
  | { kind: 'achievement'; achievementId: string }
  | { kind: 'level'; level: number }
  | { kind: 'error' }
  | { kind: 'ok' }
);

const WARNING = '\u26a0'; // the icon the store gives its error toasts

export function toCard({ id, icon, title, desc }: Toast): ToastCard {
  const achievement = ACHIEVEMENTS.find((a) => a.name === title);
  if (achievement) return { id, title, desc, kind: 'achievement', achievementId: achievement.id };
  const level = /^Level (\d+)/.exec(title);
  if (level) return { id, title: `Level ${level[1]}`, desc: 'New sheet on your pass', kind: 'level', level: Number(level[1]) };
  return { id, title, desc, kind: icon.startsWith(WARNING) ? 'error' : 'ok' };
}
