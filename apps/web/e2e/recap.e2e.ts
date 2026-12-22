import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * The recap of an ended game (issue 1222): finish a game, open the recap, read a turn with the keyboard, and open the log at a moment.
 */
test('the recap of a finished game is read by keyboard and opens the log at a moment', async ({
  page,
}) => {
  await page.goto('/?autostart=white-knights,swamp-forest&seed=3');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  // The first turn, passed without a land, ends at the discard to the maximum hand size. Then the opponent plays, and turn 2 begins.
  const discard = page.getByRole('dialog', { name: /^Discard 1 card/ });
  await expect(async () => {
    if (!(await discard.isVisible())) {
      await page.locator('[data-dec-primary]').click({ timeout: 1000 });
    }
    await expect(discard).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await discard.getByRole('button', { name: 'Serra Angel' }).click();
  await discard.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(discard).toBeHidden();
  await expect(page.locator('[data-dec-primary]')).toBeEnabled();
  await page.locator('.settings-toggle').click();
  await page.getByRole('button', { name: 'Concede game', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede', exact: true }).click();

  const over = page.locator('.scr-over');
  await expect(over).toContainText(/you lose/i);
  // The Settings dialog the game was conceded from does not lie over it.
  await expect(page.locator('#game-settings-dialog')).toHaveCount(0);
  // The result and its button come first; the recap is asked for.
  await expect(page.getByRole('button', { name: 'Back to menu' })).toBeFocused();
  await expect(page.getByTestId('life-graph')).toHaveCount(0);
  await page.getByRole('button', { name: 'See the recap' }).press('Enter');
  await expect(page.getByTestId('life-graph')).toBeVisible();

  const slider = page.getByRole('slider', { name: 'Turn' });
  const readout = page.getByTestId('recap-readout');
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(readout).toContainText('Start');
  await expect(slider).toHaveAttribute('aria-valuetext', /^Start\. You 40 life, .* 40 life$/);
  await page.keyboard.press('ArrowRight');
  await expect(readout).toContainText('turn 1');
  await expect(slider).toHaveAttribute('aria-valuetext', /turn 1\. You \d+ life/);

  // To share: a PNG made in the page, and a text that says "you" to nobody.
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save picture' }).click();
  const picture = await saved;
  expect(picture.suggestedFilename()).toBe('commander-arena-recap.png');
  const bytes = readFileSync(await picture.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.readUInt32BE(16)).toBe(1200);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.locator('.recap-share')).toContainText('The summary was copied.');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^Player 1 lost in turn \d+\./);
  expect(text).not.toMatch(/\byou\b/i);

  // A key moment opens the log at its line, and "Show" brings the recap back as it was.
  await page.locator('.recap-moments button', { hasText: 'You conceded.' }).press('Enter');
  const log = page.getByRole('dialog', { name: 'Game log' });
  await expect(log.locator('.pnl-log-shown')).toContainText('You lose the game (concede)');
  await expect(log.locator('.pnl-log-shown')).toBeInViewport();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByTestId('life-graph')).toBeVisible();
});
