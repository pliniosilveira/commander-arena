import { expect, type Page, test } from '@playwright/test';
import { openSettings, startDefaultGame } from './harness/menu';
import { settled } from './harness/settle';

/**
 * The Claude opponent (issue 624) with a fake advisor and no network: `?fakeclaude=ok|fail` (game/claude/session.ts)
 * replaces Anthropic's API. The key typed here is SYNTHETIC; nothing is sent anywhere.
 */
const KEY = 'sk-ant-e2e-SYNTHETIC-key-000000000';
const game = (fake: 'ok' | 'fail') =>
  `/?autostart=white-knights,swamp-forest&seed=1&freeMulligan=0&ai=claude&fakeclaude=${fake}`;

const badge = (page: Page) => page.locator('.board-strip-opp .board-claude');
const link = (page: Page) =>
  page.getByRole('button', { name: 'Play against Claude (your API key)' });
const opponentChoice = (page: Page) => page.getByRole('group', { name: 'Opponent', exact: true });
const radio = (page: Page, name: string) =>
  opponentChoice(page).getByRole('radio', { name, exact: true });

test('without a key the menu has only a small link; the Claude page explains and checks the key', async ({
  page,
}) => {
  await page.goto('/?fakeclaude=ok');
  await openSettings(page);
  await expect(opponentChoice(page)).toHaveCount(0);
  await expect(page.locator('input[name="scr-ai"]')).toHaveCount(0);
  await link(page).click();

  await expect(page.getByRole('heading', { name: 'Claude opponent', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How to get a key' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Claude Console' })).toHaveAttribute(
    'href',
    'https://platform.claude.com/',
  );
  await expect(page.getByRole('link', { name: 'API keys' })).toHaveAttribute(
    'href',
    'https://platform.claude.com/settings/keys',
  );
  await expect(page.getByRole('link', { name: 'Anthropic’s guide' })).toHaveAttribute(
    'href',
    'https://platform.claude.com/docs/en/get-api-key',
  );
  await expect(page.getByTestId('claude-cost-estimate')).toContainText('Rough cost of one game');
  await expect(
    page.getByText('Your key stays in this browser and is sent only to Anthropic'),
  ).toBeVisible();
  await expect(page.getByLabel(/Play against Claude in my next games/)).toHaveCount(0);

  // The format check.
  await page.getByLabel('Anthropic API key').fill('not-a-key');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByRole('alert')).toHaveText('An Anthropic API key starts with sk-ant-.');
  await page.getByLabel('Anthropic API key').fill('sk-ant-has a space');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByRole('alert')).toContainText('no spaces');
});

test('with a key the menu offers Built-in AI or Claude; choosing Claude starts a Claude game; Forget key removes the choice', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?fakeclaude=ok');
  await openSettings(page);
  await link(page).click();
  await page.getByLabel('Anthropic API key').fill(KEY);
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByTestId('claude-key-masked')).toHaveText('sk-ant-…0000');
  await expect(page.getByText(KEY)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await openSettings(page);

  // The choice appears, the built-in AI first; the link stays.
  await expect(radio(page, 'Built-in AI')).toBeChecked();
  await expect(radio(page, 'Claude')).not.toBeChecked();
  await expect(link(page)).toBeVisible();

  // Choosing Claude is remembered and starts a game against Claude.
  await opponentChoice(page)
    .locator('.scr-seg-opt', { hasText: /^Claude$/ })
    .click();
  await page.reload();
  await openSettings(page);
  await expect(radio(page, 'Claude')).toBeChecked();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await startDefaultGame(page, '1');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await expect(badge(page)).toHaveAttribute('data-claude', /claude|planning/, { timeout: 30_000 });

  // Forget key: the choice leaves the menu and the opponent is the built-in AI again.
  await page.goto('/?fakeclaude=ok');
  await openSettings(page);
  await link(page).click();
  await page.getByRole('button', { name: 'Forget key' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await openSettings(page);
  await expect(opponentChoice(page)).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
  expect(stored).not.toContain(KEY);
  expect(stored).not.toContain('commander-arena.claude.opponent');
});

test('a game against a fake Claude shows the Claude badge and keeps the reasoning out of the log', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game('ok'));
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await expect(badge(page)).toHaveAttribute('data-claude', 'claude', { timeout: 30_000 });
  await expect(badge(page)).toHaveText('Claude · Sonnet 5.5');
  // Claude's reasoning never shows during the game (it would reveal the AI's hand).
  await expect(page.locator('.pnl-log')).not.toContainText('Fake plan');
  await expect(page.locator('.pnl-log')).not.toContainText('Fake mulligan');
  expect(errors).toEqual([]);
});

test('the cache timer shows two minutes after Claude’s last call while the game waits on the player, explains the cost, and turns red at five', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // The page's clock is under the test's hand; it runs on by itself until it is moved.
  await page.clock.install();
  await page.goto(game('ok'));
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await expect(badge(page)).toHaveAttribute('data-claude', 'claude', { timeout: 30_000 });
  await settled(page);
  const timer = page.locator('.pnl-tracker-info .pnl-cache');
  await expect(timer).toHaveCount(0);

  await page.clock.fastForward('01:30');
  await expect(timer).toHaveCount(0);
  await page.clock.fastForward('00:40');
  await expect(timer).toHaveText(/^Claude cache 2:\d\d$/);
  await expect(timer).toHaveAttribute('title', /costs real money on your API key: about 2 cents\./);
  await timer.click();
  await expect(page.locator('.pnl-cache-detail')).toContainText(
    'Nothing else happens when the timer runs out.',
  );

  // When it runs out it stays, red, saying only that the player is taking too long; the tooltip says why. Nothing
  // happens in the game.
  const revision = await page.locator('.app').getAttribute('data-revision');
  await page.clock.fastForward('03:00');
  await expect(timer).toHaveText('Taking too long');
  await expect(timer).toHaveClass(/pnl-cache-over/);
  await expect(timer).toHaveAttribute('title', /more than 5 minutes since Claude's last call/);
  await expect(page.locator('.app')).toHaveAttribute('data-revision', revision ?? '');
  await expect(badge(page)).toHaveAttribute('data-claude', 'claude');
});

test('a failing Claude switches the badge to the offline AI, with the reason, and the game goes on', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(game('fail'));
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await settled(page);
  await expect(badge(page)).toHaveAttribute('data-claude', 'offline', { timeout: 30_000 });
  await expect(badge(page)).toHaveText('Offline AI · API error');
  await badge(page).click();
  await expect(page.locator('.board-claude-detail')).toContainText('The offline AI is playing');
  await expect(page.locator('.pnl-log')).toContainText(
    'Claude unavailable (API error); the offline AI is playing.',
  );
});
