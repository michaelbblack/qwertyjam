import { expect, test } from '@playwright/test';
import { autoplay, go, openGame, ready, untilPlaying } from '../support/game';

test('a whole built-in song, from the title to the results, without a mouse', async ({ page }) => {
  const errors = await openGame(page);
  await go(page, 'Enter', 'songSelect');
  await page.evaluate(() => window.__keytar.store.getState().setSpeed(1.5));
  await page.keyboard.press('Enter');
  await untilPlaying(page);
  await autoplay(page);
  await page.waitForFunction(() => window.__keytar.store.getState().screen === 'results', null, { timeout: 60_000 });

  const { score, notes, id } = await page.evaluate(() => {
    const { controller, store } = window.__keytar;
    return { score: controller.getResults()!.score, notes: controller.timingEngine.noteSchedule.length, id: store.getState().selectedSong!.id };
  });
  expect(score.misses).toBe(0);
  expect(score.maxCombo).toBe(notes);

  // The score is on the sheet, and kept
  await expect(page.locator('.results')).toContainText('Full combo', { timeout: 15_000 });
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('keytar-records-v1')!));
  expect(records[`${id}:0`]).toMatchObject({ score: score.score, fullCombo: true, plays: 1 });
  expect(errors).toEqual([]);
});

test('holding, settings and leaving', async ({ page }) => {
  const errors = await openGame(page);
  await go(page, 'Enter', 'songSelect');
  await page.keyboard.press('Enter');
  await untilPlaying(page);
  await ready(page);
  const state = () => page.evaluate(() => window.__keytar.store.getState().gameState);

  await page.keyboard.press('Escape');
  expect(await state()).toBe('paused');
  await expect(page.locator('.holdcard')).toBeVisible();

  // One Escape closes one thing: settings first, and the show is still on hold
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const settingsOpen = () => page.evaluate(() => window.__keytar.store.getState().settingsOpen);
  await expect.poll(settingsOpen).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(settingsOpen).toBe(false);
  expect(await state()).toBe('paused');
  await page.keyboard.press('Escape');
  await expect.poll(state).toBe('playing');

  // Looking away holds the show
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(state).toBe('paused');
  await page.keyboard.press('ArrowUp'); // from Resume, round to Leave
  await go(page, 'Enter', 'songSelect');
  expect(await state()).toBe('idle');
  expect(await page.evaluate(() => localStorage.getItem('keytar-records-v1'))).toBeNull();
  expect(errors).toEqual([]);
});
