import { expect, test, type Page } from '@playwright/test';
import { autoplay, go, openGame, ready, untilPlaying } from '../support/game';
import { makeTab, TAB_NAME, VOCAL_NOTES } from '../support/tab';

const loadIn = async (page: Page, name = TAB_NAME, buffer = Buffer.from(makeTab())) =>
  page.getByTestId('tab-file-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
const imported = (page: Page) =>
  page.evaluate(() => window.__keytar.store.getState().imported.map((e) => [e.summary.title, e.song.partName]));

test('an imported tab plays with its band, in time', async ({ page }) => {
  const errors = await openGame(page);
  await go(page, 'Enter', 'songSelect');
  await loadIn(page);
  await expect(page.locator('.ss-title h2, .ss-lid h2').first()).toContainText('Test Tune');
  await expect(page.locator('.ss-go')).toContainText('as Lead Vocals');
  await page.evaluate(() => {
    const { store } = window.__keytar;
    const [{ song }] = store.getState().imported;
    store.getState().selectSong(song, song.layers.length - 1);
    void store.getState().startGame();
  });
  await untilPlaying(page);
  await autoplay(page);

  // The band's own position and the notes on the catwalk agree
  const apart = await page.evaluate(async () => {
    const { controller } = window.__keytar;
    const band = await controller.bandProvider!();
    const worst = [];
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 100));
      worst.push(Math.abs(band.getSongTime() - controller.timingEngine.getCurrentTime()));
    }
    return { worst: Math.max(...worst), moving: band.getSongTime() };
  });
  expect(apart.worst).toBeLessThan(0.03);

  await page.waitForFunction(() => window.__keytar.store.getState().screen === 'results', null, { timeout: 60_000 });
  const score = await page.evaluate(() => window.__keytar.controller.getResults()!.score);
  expect(score).toMatchObject({ totalNotes: VOCAL_NOTES, misses: 0 });
  expect(errors).toEqual([]);
});

test('imported songs survive a reload with their part, until removed', async ({ page }) => {
  await openGame(page);
  await go(page, 'Enter', 'songSelect');
  await loadIn(page);
  await expect(page.locator('.ss-go')).toContainText('as Lead Vocals');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => imported(page)).toEqual([['Test Tune', 'Bass']]);
  await expect(page.locator('.ss-go')).toContainText('as Bass');

  await page.reload();
  await ready(page);
  await expect.poll(() => imported(page)).toEqual([['Test Tune', 'Bass']]);

  await go(page, 'Enter', 'songSelect');
  await page.keyboard.press('Home');
  await expect(page.locator('.ss-go')).toContainText('as Bass');
  await page.keyboard.press('Delete');
  expect(await imported(page)).toHaveLength(1); // the first press only asks
  await page.keyboard.press('Delete');
  await expect.poll(() => imported(page)).toEqual([]);

  await page.reload();
  await ready(page);
  await page.waitForTimeout(1500);
  expect(await imported(page)).toEqual([]);
});

test('a file that is not a tab is refused, and says so', async ({ page }) => {
  await openGame(page);
  await go(page, 'Enter', 'songSelect');
  await loadIn(page, 'holiday.gp5', Buffer.alloc(300, 7));
  await expect(page.getByRole('alert')).toContainText('holiday.gp5');
  expect(await imported(page)).toEqual([]);
});
