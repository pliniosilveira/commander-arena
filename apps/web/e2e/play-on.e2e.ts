import { expect, test } from '@playwright/test';

/** Out of a game with several AI players, the player lets them finish it: watches, stops, then skips to the end. */
test('the AI players finish the game after the player is out', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/?autostart=white-knights,swamp-forest,swamp-forest&seed=3');
  await expect(page.getByRole('button', { name: 'Keep', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.locator('[data-dec-primary]')).toBeEnabled();
  await page.locator('.settings-toggle').click();
  await page.getByRole('button', { name: 'Concede game', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede', exact: true }).click();

  const over = page.locator('.scr-over');
  const finish = page.getByRole('button', { name: 'Let the AI players finish the game' });
  await finish.click();
  const pill = page.getByTestId('ai-play-on');
  await expect(pill.getByRole('button', { name: 'Stop' })).toBeFocused();
  await expect(over).toHaveCount(0);
  await pill.getByRole('button', { name: 'Stop' }).click();
  await expect(over).toContainText('You are eliminated');

  await finish.click();
  await pill.getByRole('button', { name: 'Skip to the end' }).click();
  await expect(over).toContainText(/The game went on without you: Opponent \d won\./, {
    timeout: 150_000,
  });
  await expect(over).toContainText('You conceded.');
  await expect(finish).toHaveCount(0);
  await page.getByRole('button', { name: 'See the recap' }).click();
  await expect(page.getByTestId('life-graph')).toBeVisible();
});
