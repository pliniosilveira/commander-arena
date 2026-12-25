import { expect, type Page, test } from '@playwright/test';
import { openSettings } from './harness/menu';

/**
 * The local game history: a finished game is kept in IndexedDB, the Settings screen's "Help us improve the AI" section counts it across page loads, and "Share
 * my games" says what becomes public before it downloads the file and builds GitHub's "new issue" address (captured instead of
 * opening GitHub). "Delete them" deletes them.
 */
async function playAndConcede(page: Page, seed: number, kept: number): Promise<void> {
  await page.goto(`/?autostart=white-knights,swamp-forest&seed=${seed}`);
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await page.locator('.settings-toggle').click();
  await page.getByRole('button', { name: 'Concede game', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to menu' })).toBeVisible();
  // The game is written to IndexedDB after it ends: the section is asked until it counts it, so a page load does not cut the write.
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await openSettings(page);
  const card = page.getByTestId('game-history');
  await card.getByText('Help us improve the AI').click();
  await expect(page.getByTestId('game-history-count')).toHaveText(
    new RegExp(`^${kept} games? kept`),
  );
}

test('finished games are kept on the device, submitted as one file, and cleared', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    window.open = (u) => {
      (window as unknown as { opened: string }).opened = String(u);
      return null;
    };
  });
  await playAndConcede(page, 3, 1);
  await playAndConcede(page, 4, 2);

  await page.goto('/');
  await openSettings(page);
  const card = page.getByTestId('game-history');
  await card.getByText('Help us improve the AI').click();
  await expect(card).toContainText('stay on this device only');
  await expect(page.getByTestId('game-history-count')).toHaveText(/^2 games kept \(\d+ KB\)\.$/);

  await card.getByRole('button', { name: 'Share my games' }).click();
  await expect(page.getByTestId('game-history-warning')).toContainText('public on GitHub');
  await expect(page.getByTestId('game-history-warning')).toContainText('GitHub account');
  const downloading = page.waitForEvent('download');
  await page.getByTestId('game-history-submit').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('commander-arena-games.json.gz');

  const opened = await page.evaluate(() => (window as unknown as { opened: string }).opened);
  const url = new URL(opened);
  expect(url.pathname).toBe('/pliniosilveira/commander-arena/issues/new');
  expect(url.searchParams.get('labels')).toBe('game-history');
  expect(url.searchParams.get('title')).toBe('My games (2 games)');
  expect(url.searchParams.get('body')).toContain('commander-arena-games.json.gz');

  await card.getByRole('button', { name: 'Delete them' }).click();
  await page.getByTestId('game-history-clear').click();
  await expect(page.getByTestId('game-history-count')).toHaveText('No games kept yet.');
});
