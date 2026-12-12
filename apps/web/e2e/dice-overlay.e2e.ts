import { expect, test } from '@playwright/test';
import { settled } from './harness/settle';

/**
 * The dice overlay (issue 745). Both players play the hidden SYNTHETIC deck `synthetic-dice` (game/precons.ts); with seed 7 the opponent
 * goes first and casts SYNTHETIC Die Twice ("Roll a six-sided die. Roll a six-sided die. ..."), so passing lets it roll two dice.
 */
test('a roll is shown over the board with its result, then goes away by itself', async ({
  page,
}) => {
  await page.goto('/?autostart=synthetic-dice,synthetic-dice&seed=7');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Resolve', exact: true }).click();

  const overlay = page.getByTestId('dice-overlay');
  // The panel is drawn for the eyes (`aria-hidden`); a screen reader reads one sentence of the status instead.
  await expect(overlay.locator('.dice-headline')).toHaveText('The opponent rolls 2d6');
  await expect(overlay.locator('.dice-panel')).toBeInViewport();
  // The same results as the log's lines, for a screen reader at once and on the dice once they land.
  await expect(overlay).toContainText('The opponent rolls 2d6: 1, 2.');
  await expect(overlay.locator('.dice-item[data-state="settled"] .dice-die')).toHaveText([
    '1',
    '2',
  ]);
  await expect(page.getByText('Opponent rolls a 6-sided die: 1.')).toBeAttached();

  await expect(overlay.locator('.dice-panel')).toHaveCount(0, { timeout: 10_000 });
});

/**
 * A coin flip in the same panel. Both players play the hidden SYNTHETIC deck `synthetic-coins`; with seed 7 the opponent goes first and casts
 * SYNTHETIC Coin Tosser ("When this creature enters, flip a coin."), calls heads and wins.
 */
test('a coin flip is shown with the call, the side that came up and whether it was won', async ({
  page,
}) => {
  await page.goto('/?autostart=synthetic-coins,synthetic-coins&seed=7');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Resolve', exact: true }).click();

  const overlay = page.getByTestId('dice-overlay');
  await expect(overlay.locator('.dice-headline')).toHaveText('The opponent flips a coin');
  await expect(overlay).toContainText('The opponent flips a coin: heads (won).');
  const coin = overlay.locator('.dice-item[data-state="settled"]');
  await expect(coin.locator('.dice-coin')).toHaveText('H');
  await expect(coin.locator('.dice-caption')).toHaveText('heads (won)');
  await expect(
    page.getByText('Opponent flips a coin, calling heads: it comes up heads, won.'),
  ).toBeAttached();
});
