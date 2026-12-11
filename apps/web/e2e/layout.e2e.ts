import { expect, type Page, test } from '@playwright/test';
import { withSettings } from './harness/settings';
import { settled } from './harness/settle';

/**
 * The game screen: the battlefield takes the whole width. The turn box (turn, priority, three steps)
 * floats at the top left and the turn panel at the right edge, both level with the top of the
 * opponent's battlefield; the panel holds the decision and action buttons, then the stack. The card
 * preview floats too, and the log and the settings are behind buttons at the bottom left.
 */
// Pinned to the 1v1 board (`board=classic`) even in a build that draws duels on the table board: these
// are its measurements. `table-board.e2e.ts` holds the table board's.
const game = '/?autostart=white-knights,swamp-forest&seed=3&board=classic';

async function start(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(game);
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.locator('.dec-bar [data-dec-primary]')).toBeVisible({ timeout: 15_000 });
  await settled(page);
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (b === null) throw new Error(`${selector} has no box`);
  return b;
};

for (const [width, height] of [
  [1280, 720],
  [1366, 768],
  [1920, 1080],
] as const) {
  test(`the battlefield takes the full width and the turn panel holds the turn, the buttons and the stack at ${width}x${height}`, async ({
    page,
  }) => {
    await start(page, width, height);
    const board = await box(page, '.board');
    expect(board.x).toBe(0);
    expect(board.width).toBeCloseTo(width, 0);
    expect(board.y).toBe(0);

    // The turn panel is at the right edge near the top of the table, and the turn box is at the left
    // edge at the same height (the opponent's strip, with its piles, lies between them).
    const panel = await box(page, '[data-testid="turn-panel"]');
    const turnBox = await box(page, '.game > .pnl-tracker');
    expect(panel.x + panel.width).toBeCloseTo(width - 8, 0);
    expect(panel.y).toBeLessThan(height / 4);
    expect(panel.y + panel.height).toBeLessThanOrEqual(height);
    expect(turnBox.x).toBeLessThanOrEqual(16);
    expect(Math.abs(turnBox.y - panel.y)).toBeLessThanOrEqual(16);

    // The turn box shows the turn and priority; the bar above the hand shows every step of the turn.
    await expect(page.locator('.game > .pnl-tracker .pnl-priority')).toContainText('Priority');
    expect(await page.locator('.pnl-stepbar .pnl-step').count()).toBe(13);
    await expect(page.locator('.pnl-step-current')).toHaveCount(1);

    // The turn panel holds the action buttons; the empty stack is out of sight (1px) but in the page.
    await expect(page.locator('.turn-panel .dec-bar')).toBeVisible();
    const stack = await box(page, '.turn-panel [aria-label="Stack"]');
    expect(stack.width).toBeLessThanOrEqual(1);
    await expect(page.locator('.turn-panel [aria-label="Stack"]')).toContainText('Stack is empty');

    // The old top bar and the action bar toggles are gone.
    for (const name of ['Full Control', 'Manual mana', 'Undo']) {
      await expect(page.locator('.dec-bar').getByRole('button', { name })).toHaveCount(0);
    }
    // No page scroll.
    expect(
      await page.evaluate(() => [
        document.documentElement.scrollWidth <= innerWidth,
        document.documentElement.scrollHeight <= innerHeight,
      ]),
    ).toEqual([true, true]);
  });
}

test('the log, the settings and the shortcuts open and close from the buttons at the bottom right', async ({
  page,
}) => {
  await start(page, 1366, 768);
  const log = page.getByRole('button', { name: 'Log', exact: true });
  const logButton = await box(
    page,
    '.log-toggle:not(.settings-toggle):not(.shortcuts-toggle):not(.report-toggle)',
  );
  // The buttons share one row at the bottom right: log, settings, shortcuts, report.
  const settingsButton = await box(page, '.settings-toggle');
  const shortcutsButton = await box(page, '.shortcuts-toggle');
  const reportButton = await box(page, '.report-toggle');
  expect(logButton.x + logButton.width).toBeLessThanOrEqual(settingsButton.x);
  expect(settingsButton.x + settingsButton.width).toBeLessThanOrEqual(shortcutsButton.x);
  expect(shortcutsButton.x + shortcutsButton.width).toBeLessThanOrEqual(reportButton.x);
  expect(reportButton.x + reportButton.width).toBeGreaterThanOrEqual(1366 - 16);
  expect(settingsButton.y).toBeCloseTo(logButton.y, 0);
  expect(settingsButton.y + settingsButton.height).toBeGreaterThanOrEqual(768 - 16);
  await expect(page.getByRole('dialog', { name: 'Game log' })).toHaveCount(0);
  // Closed, the log is still there for a screen reader, out of sight (one pixel).
  expect((await box(page, '#game-log-dialog')).width).toBeLessThanOrEqual(1);
  await log.click();
  await expect(page.locator('.log-dialog [role="log"]')).toBeVisible();
  expect((await box(page, '.log-dialog [role="log"]')).width).toBeGreaterThan(200);
  await log.click();
  await expect(page.getByRole('dialog', { name: 'Game log' })).toHaveCount(0);

  await expect(page.getByRole('dialog', { name: 'Game settings' })).toHaveCount(0);
  await withSettings(page, async () => {
    await expect(page.getByRole('dialog', { name: 'Game settings' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Full Control', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Manual mana payment' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Undo/ })).toBeVisible();
  });
  await expect(page.getByRole('dialog', { name: 'Game settings' })).toHaveCount(0);

  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveCount(0);
  await page.locator('.shortcuts-toggle').click();
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.locator('.shortcuts-toggle').click();
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveCount(0);
});

test('the card preview floats at the left, above the log, and leaving the card closes it', async ({
  page,
}) => {
  await start(page, 1366, 768);
  await expect(page.locator('.board-preview')).toHaveCount(0);
  // The preview opens after the hover delay (hover.ts), and the lifted card moving under the pointer restarts that delay, so
  // its box is read until it is shown; a hover the panel never answered (a card that moved from under the pointer on a loaded
  // runner) is made again from the middle of the table.
  let preview = { x: 0, y: 0, width: 0, height: 0 };
  await expect(async () => {
    await page.mouse.move(700, 400);
    // Not the last card of the hand shows only its left edge, where the pointer goes.
    await page
      .locator('.board-hand .is-clickable')
      .first()
      .hover({ position: { x: 6, y: 30 } });
    await expect(async () => {
      preview = await box(page, '.board-preview');
      // The panel may still be moving into place when it first shows: the box is read until it has.
      expect(preview.x).toBeLessThanOrEqual(16);
      expect(Math.abs(preview.y + preview.height / 2 - 768 / 2)).toBeLessThanOrEqual(40);
    }).toPass({ timeout: 8000 });
  }).toPass();
  // The pointer passes through it, and leaving the card closes it.
  await page.mouse.move(700, 400);
  await expect(page.locator('.board-preview')).toHaveCount(0);
});
