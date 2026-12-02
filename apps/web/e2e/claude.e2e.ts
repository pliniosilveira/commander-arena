import { expect, type Page, test } from '@playwright/test';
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
const note = (page: Page) => page.locator('.scr-claude-entry', { hasText: 'Opponent: Claude' });

test('the menu stays as it was but for one small link; the Claude page gets a key, checks it, turns Claude on and off, and forgets the key', async ({
  page,
}) => {
  await page.goto('/?fakeclaude=ok');
  // The default menu: the "Play a game" card has no opponent choice; one small link leads to Claude.
  await expect(
    page
      .locator('.scr-card')
      .first()
      .getByRole('radio', { name: /Claude/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Claude opponent: /)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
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

  // The format check.
  await page.getByLabel('Anthropic API key').fill('not-a-key');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByRole('alert')).toHaveText('An Anthropic API key starts with sk-ant-.');
  await page.getByLabel('Anthropic API key').fill('sk-ant-has a space');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByRole('alert')).toContainText('no spaces');

  await page.getByLabel('Anthropic API key').fill(KEY);
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByTestId('claude-key-masked')).toHaveText('sk-ant-…0000');
  await expect(page.getByText(KEY)).toHaveCount(0);
  const playClaude = page.getByLabel('Play against Claude in my next games');
  await expect(playClaude).toBeChecked();
  await page.getByLabel('Use one model for everything').check();
  await page.getByLabel('Model', { exact: true }).selectOption('claude-opus-5-5');

  // Claude on: the menu shows the quiet note instead of the link, also after a reload.
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await expect(note(page)).toBeVisible();
  await expect(link(page)).toHaveCount(0);
  await page.reload();
  await expect(note(page)).toBeVisible();

  // Claude off: the menu is back to the link.
  await note(page).getByRole('button', { name: 'change' }).click();
  await playClaude.uncheck();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(link(page)).toBeVisible();

  // Forget key: the key is gone from storage.
  await link(page).click();
  await page.getByRole('button', { name: 'Forget key' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
  await expect(playClaude).toBeDisabled();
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
