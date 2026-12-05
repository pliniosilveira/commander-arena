import { expect, type Page, test } from '@playwright/test';
import { toggleSetting } from './harness/settings';
import { settled } from './harness/settle';

/**
 * The feedback while the opponents decide, in a game with two Claude opponents. `?fakeclaude=ok` replaces Anthropic's
 * API with a fake advisor (no network, game/claude/session.ts) and `&fakeclaudedelay=<ms>` (game/slow-opponent.ts)
 * makes each of its calls that slow, as a real call to Claude is. After the player passes, the button is locked at once
 * and the bar names the seat Claude is planning for.
 */
const game =
  '/?autostart=white-knights,swamp-forest,swamp-forest&seed=1&freeMulligan=0&ai=claude&fakeclaude=ok&fakeclaudedelay=1500';
const primary = (page: Page) => page.locator('.dec-bar [data-dec-primary]');
const status = (page: Page) => page.locator('.dec-thinking');

test('after a pass the button locks and the bar says which opponent Claude is planning for', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game);
  await expect(page.getByTestId('game-table-board')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  // Full Control: the player holds priority at every step, so each pass is a click of the primary button.
  await toggleSetting(page, 'Full Control');
  await settled(page, 90_000);

  // The opponents plan on their own turns (a plan with nothing to play is skipped, #777), so the passes go on into
  // the first opponent's turn. The player keeps all seven cards and draws one: the cleanup step of the first turn
  // asks for a discard, answered here.
  const discard = page.getByRole('dialog', { name: /^Discard/ });
  let sawPlanning = false;
  for (let guard = 0; guard < 40 && !sawPlanning; guard += 1) {
    await settled(page, 90_000);
    if (await discard.isVisible()) {
      await discard.locator('.dec-card-button').first().click();
      await discard.getByRole('button', { name: 'Confirm' }).click();
      continue;
    }
    if ((await primary(page).count()) === 0 || (await primary(page).isDisabled())) break;
    // A pass no opponent has to think about is answered at once, often before a check could run, so the
    // lock is checked only on a pass Claude is planning an answer to.
    await primary(page).click();
    sawPlanning = await expect(status(page))
      .toHaveAttribute('data-planning', 'true', { timeout: 3_000 })
      .then(
        () => true,
        () => false,
      );
  }
  expect(sawPlanning).toBe(true);
  await expect(status(page)).toHaveText(/^Opponent [12]: Claude is planning\.\.\.$/);
  // The game has not answered the pass yet: the bar is busy and its button locked.
  await expect(page.locator('.dec-bar')).toHaveAttribute('aria-busy', 'true');
  await expect(primary(page)).toBeDisabled();
  // A second click on the locked button sends nothing (force: Playwright would wait for it to be enabled).
  await primary(page).click({ force: true });

  // The answer arrives: the bar is free again and the line goes.
  await settled(page, 90_000);
  await expect(page.locator('.dec-bar')).toHaveAttribute('aria-busy', 'false');
  await expect(status(page)).toHaveText('');
  expect(errors).toEqual([]);
});
