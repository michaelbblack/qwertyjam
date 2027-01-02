// Drives the real game in a browser
import type { Page } from '@playwright/test';
import type { GameController } from '../../src/game/GameController';
import type { useGameStore } from '../../src/game/store';

declare global {
  interface Window {
    __keytar: { store: typeof useGameStore; controller: GameController };
  }
}

// Not while a curtain is closed: keys are ignored then
export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('.stage-root .screen') && !document.querySelector('.stage-root > [inert]'));
}

export async function openGame(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await ready(page);
  return errors;
}

// From a menu to the next one. The screen changes under cover, so wait for both.
export async function go(page: Page, key: string, screen: string): Promise<void> {
  await page.keyboard.press(key);
  await page.waitForFunction((s) => window.__keytar.store.getState().screen === s, screen);
  await page.waitForTimeout(150);
  await ready(page);
}

export async function untilPlaying(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__keytar.controller.getState() === 'playing', null, { timeout: 30_000 });
}

// Plays every note as it comes, by key events, from inside the page so the timing is steady
export async function autoplay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { controller } = window.__keytar;
    const PUNCTUATION: Record<string, string> = { ';': 'Semicolon', ',': 'Comma', '.': 'Period', '/': 'Slash' };
    const codeOf = (k: string) => PUNCTUATION[k] ?? (/\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`);
    setInterval(() => {
      if (controller.getState() !== 'playing') return;
      const { timingEngine } = controller;
      const t = timingEngine.getCurrentTime();
      const due = timingEngine.noteSchedule.find((n) => !n.hit && !n.grade && n.time <= t && n.time > t - 0.12);
      if (!due) return;
      const id = due.key ?? controller.getKeyForNote(due.note)!;
      const key = id.replace('shift+', '');
      const press = { code: codeOf(key), key, shiftKey: id !== key, bubbles: true };
      window.dispatchEvent(new KeyboardEvent('keydown', press));
      window.dispatchEvent(new KeyboardEvent('keyup', press));
    }, 4);
  });
}
