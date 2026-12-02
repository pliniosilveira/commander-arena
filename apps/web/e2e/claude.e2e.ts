import { expect, type Page, test } from '@playwright/test';
import { settled } from './harness/settle';

/**
 * The Claude opponent (issue 624) with a fake advisor and no network: `?fakeclaude=ok|fail` (game/claude/session.ts)
 * replaces Anthropic's API. The key typed here is SYNTHETIC; nothing is sent anywhere.
 */
const KEY = 'sk-ant-e2e-SYNTHETIC-key-000000000';
const game = (fake: 'ok' | 'fail') =>
  `/?autostart=white-knights,swamp-forest&seed=1&freeMulligan=0&ai=claude&fakeclaude=${fake}`;

const choice = (page: Page) => page.getByLabel(/Opponent: Claude \(your API key\)/);
const badge = (page: Page) => page.locator('.board-strip-opp .board-claude');

test('the settings keep the key in this browser, the Claude opponent needs it, and Forget key removes it', async ({
  page,
}) => {
  await page.goto('/?fakeclaude=ok');
  await expect(page.getByRole('heading', { name: 'Claude opponent (your API key)' })).toBeVisible();
  await expect(
    page.getByText('sent only to Anthropic’s API, directly from this browser'),
  ).toBeVisible();
  await expect(choice(page)).toBeDisabled();

  await page.getByLabel('Anthropic API key').fill(KEY);
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByTestId('claude-key-masked')).toHaveText('sk-ant-…0000');
  await expect(page.getByText(KEY)).toHaveCount(0);
  await expect(choice(page)).toBeEnabled();
  await choice(page).check();

  // The key and the choice survive a reload; the models default to the tiers.
  await page.reload();
  await expect(choice(page)).toBeChecked();
  await expect(page.getByLabel(/Haiku checks the plan, Sonnet plans/)).toBeChecked();
  await page.getByLabel('Use one model for everything').check();
  await page.getByLabel('Model', { exact: true }).selectOption('claude-opus-5-5');

  await page.getByRole('button', { name: 'Forget key' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
  await expect(choice(page)).toBeDisabled();
  await expect(choice(page)).not.toBeChecked();
  const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
  expect(stored).not.toContain(KEY);
});

test('a game against a fake Claude shows the Claude badge and the plan in the log', async ({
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
  await expect(page.locator('.pnl-log')).toContainText('Fake plan: play a land and see.');
  expect(errors).toEqual([]);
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
