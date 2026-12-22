import { expect, type Page, test } from '@playwright/test';
import { fakeScryfall } from './harness/synthetic-scryfall';

/**
 * The record of a deck (issue 1222): a finished game shows beside the deck and is still there after a reload, a game conceded at
 * once is not counted, and a renamed deck stays the same deck. Real precons; Scryfall is the SYNTHETIC fake.
 */

async function concede(page: Page): Promise<void> {
  await page.locator('.settings-toggle').click();
  await page.getByRole('button', { name: 'Concede game', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede', exact: true }).click();
  await expect(page.locator('.scr-over')).toContainText(/you lose/i);
  await page.getByRole('button', { name: 'Back to menu' }).click();
}

/** Passes, and discards when asked, until the page says it is the player's turn `turn` (or a later one). */
async function playTo(page: Page, turn: number): Promise<void> {
  const own = page.getByText(new RegExp(`^Your turn (${turn}|${turn + 1})$`)).first();
  await expect(async () => {
    const discard = page.getByRole('dialog', { name: /^Discard \d+ card/ });
    if (await discard.isVisible()) {
      await discard.locator('[data-object-id], button').first().click({ timeout: 500 });
      await discard.getByRole('button', { name: 'Confirm', exact: true }).click({ timeout: 500 });
    } else if (!(await own.isVisible())) {
      await page.locator('[data-dec-primary]').click({ timeout: 500 });
    }
    await expect(own).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 60_000, intervals: [50] });
}

test('a finished game is in the record of the deck, also after a reload; one conceded at once is not', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await fakeScryfall(page);
  const row = page.locator('[data-precon="zombies"]');
  const openPrecons = () => page.getByRole('button', { name: 'Precons', exact: true }).click();

  await page.goto('/?autostart=zombies,zombies&seed=5');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await concede(page);
  await openPrecons();
  await expect(row).toBeVisible();
  await expect(row.getByRole('button', { name: /^Record/ })).toHaveCount(0);

  await page.goto('/?autostart=zombies,zombies&seed=5');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await playTo(page, 4);
  await concede(page);
  await page.goto('/');
  await openPrecons();
  await expect(row).toContainText('1 game, 0 wins (0%)');
  await row.getByRole('button', { name: /^Record/ }).click();
  const dialog = page.getByRole('dialog', { name: /^Record of / });
  await expect(dialog).toContainText('Conceded (1 of 1 loss)');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a saved deck opened from My decks is renamed, not copied', async ({ page }) => {
  await fakeScryfall(page);
  const list = 'Commander\n1 SYNTHETIC Commander\n\nDeck\n99 Plains\n';
  await page.goto('/');
  await page.getByRole('button', { name: 'My decks' }).click();
  await page.getByRole('button', { name: 'Paste a list' }).click();
  await page.getByLabel('Deck name').fill('First name');
  await page.getByLabel(/^Decklist/).fill(list);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported and saved "First name".')).toBeVisible();

  await page.getByRole('button', { name: 'My decks' }).click();
  await page.getByRole('button', { name: 'Edit First name' }).click();
  await expect(page.getByTestId('editing')).toContainText('First name');
  await page.getByLabel('Deck name').fill('Second name');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported and saved "Second name".')).toBeVisible();

  // Asked for a new deck instead, the saved one stays.
  await page.getByRole('button', { name: 'Make a new deck instead' }).click();
  await expect(page.getByTestId('editing')).toHaveCount(0);
  await page.getByLabel('Deck name').fill('A copy');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported and saved "A copy".')).toBeVisible();
  await page.getByRole('button', { name: 'My decks' }).click();
  await expect(page.locator('.imp-saved .scr-deck-name')).toHaveText(['A copy', 'Second name']);
});
