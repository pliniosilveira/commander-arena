import type { Locator, Page } from '@playwright/test';

/** The clickable cards of the human's hand whose text holds `name`. */
export const handCard = (page: Page, name: string | RegExp): Locator =>
  page.locator('.board-hand .is-clickable', { hasText: name });

/** The clickable land cards of the human's hand. */
export const handLand = (page: Page): Locator =>
  page.locator('.board-hand .is-clickable', { hasText: 'Land' });

/**
 * The human's permanents on the battlefield whose text holds `name`. A permanent that just died or was
 * exiled keeps a hidden tile while its animation plays (`data-departed`): it is left out.
 */
export const mine = (page: Page, name: string | RegExp): Locator =>
  page.locator('[data-field-seat="0"] .board-tile:not([data-departed])', { hasText: name });

/**
 * The life total button of a seat. While a question asks for targets it is the player's target on the
 * board (`is-clickable`, and `aria-pressed` when chosen): the targets panel lists no chip for a player.
 */
export const seatTarget = (page: Page, seat: number): Locator =>
  page.locator(`.board-life[data-seat="${seat}"]`);

/**
 * A permanent on the battlefield that can be chosen as a target right now (`is-clickable`) whose text
 * holds `name`, of any seat. The targets panel lists no chip for a permanent: it is chosen on the board.
 */
export const permanentTarget = (page: Page, name: string | RegExp): Locator =>
  page.locator('[data-field-seat] .board-tile.is-clickable', { hasText: name });

/** The primary button of the decision bar (Pass, Confirm, Resolve...). */
export const primaryButton = (page: Page): Locator => page.locator('.dec-bar [data-dec-primary]');

/**
 * Presses the decision bar's primary button if there is an enabled one right now, and does nothing
 * otherwise; it never waits for one to appear. Call it on a settled page (`harness/settle.ts`).
 *
 * The check comes first and the click has no short timeout: a click that gave up after a few hundred
 * milliseconds and swallowed the error did nothing on a loaded runner, where Playwright's checks
 * before a click (visible, stable over two frames, enabled) take longer than that. The scripted
 * games then spun without moving until their test timed out (issue 1221).
 */
export async function pressPrimary(page: Page): Promise<void> {
  const button = primaryButton(page);
  if ((await button.count()) === 0 || !(await button.isEnabled())) return;
  await button.click();
}
