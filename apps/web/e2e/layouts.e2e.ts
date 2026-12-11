import { expect, type Page, test } from '@playwright/test';
import { handCard, mine } from './harness/locators';
import { leaveHand } from './harness/pointer';
import { settled } from './harness/settle';

/**
 * Split, Adventure and modal double-faced cards (CR 709, 715, 712). The listed test decks hold
 * none, so these games use the hidden SYNTHETIC deck `synthetic-layouts` (game/precons.ts):
 * invented cards, not real ones, against the listed deck "Rats and Spiders". A scripted player
 * plays lands (and Sol Rings) until the card under test can be used; every other spell stays in the
 * hand, and a hand over seven cards is trimmed with the discard dialog. The engine and the AI are
 * seeded, so a given seed reaches it at the same point every time; the loop only waits for the
 * page to settle. In the view a face is named without the "SYNTHETIC " prefix: "Study // Zap" in
 * the hand, "Wise Owl" for the creature of an Adventure card.
 */
const game = (seed: number) => `/?autostart=synthetic-layouts,swamp-forest&seed=${seed}`;
const SPLIT_SEED = 11;
const ADVENTURE_SEED = 1;
const LAND_SEED = 1;
const SHOCK_SEED = 1;

const LANDS = /Mountain|Plains|Island|Forest|Swamp|Sol Ring/;
const primary = (page: Page) => page.locator('.dec-bar [data-dec-primary]');
/** Presses the bar's primary button if there is an enabled one right now; never waits for it. */
const press = (page: Page) =>
  primary(page)
    .click({ timeout: 150 })
    .catch(() => undefined);
const discardDialog = (page: Page) => page.getByRole('dialog', { name: /^Discard/ });
const chooser = (page: Page) => page.locator('.dec-ability-chooser');
const logText = (page: Page) => page.getByRole('log');
const untapped = (page: Page) =>
  page.locator('[data-field-seat="0"] .board-tile:not(.is-tapped)', { hasText: LANDS });
const untappedOf = (page: Page, name: string) =>
  page.locator('[data-field-seat="0"] .board-tile:not(.is-tapped)', { hasText: name });
/** The one button over the battlefield for the cards of exile that can be cast or played now. */
const exileChip = (page: Page) =>
  page.getByRole('region', { name: 'Playable from other zones' }).locator('.board-exile-open');

/** Plays on until `ready` holds, playing lands and keeping everything else in the hand. */
async function playUntil(page: Page, ready: () => Promise<boolean>): Promise<void> {
  const keepButton = page.getByRole('button', { name: 'Keep', exact: true });
  for (let step = 0; step < 700; step += 1) {
    await settled(page);
    if (await keepButton.isVisible()) {
      await keepButton.click();
    } else if (await discardDialog(page).isVisible()) {
      await discardDialog(page).locator('.dec-card-button').first().click();
      await discardDialog(page).getByRole('button', { name: 'Confirm' }).click();
    } else if ((await page.locator('.dec-overlay').count()) === 0 && (await ready())) {
      return;
    } else {
      const lands = page.locator('.board-hand .is-clickable').filter({ hasText: LANDS });
      if ((await lands.count()) > 0) {
        await lands.first().click();
      } else {
        await press(page);
      }
    }
  }
  throw new Error('the game never reached the situation');
}

test('a split card asks which half; the arrow keys and Enter pick one and it is cast by its own name', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game(SPLIT_SEED));
  await playUntil(
    page,
    async () =>
      (await handCard(page, 'Study // Zap').count()) > 0 &&
      (await untappedOf(page, 'Island').count()) > 0 &&
      (await untappedOf(page, 'Mountain').count()) > 0,
  );

  await handCard(page, 'Study // Zap').first().click();
  const menu = chooser(page);
  await expect(menu).toBeVisible();
  // One item per half, each with its own cost and type line, and a Close.
  await expect(menu.getByRole('button')).toHaveCount(3);
  await expect(menu.getByRole('button').nth(0)).toContainText('Cast Study');
  await expect(menu.getByRole('button').nth(0)).toContainText('{1}{U} · Sorcery');
  await expect(menu.getByRole('button').nth(1)).toContainText('Cast Zap');
  await expect(menu.getByRole('button').nth(1)).toContainText('{R} · Instant');
  // The first item has the focus; ArrowDown moves to the second and Enter casts it.
  await expect(menu.getByRole('button').nth(0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(logText(page)).toContainText('You cast Zap.');
  await expect(logText(page)).not.toContainText('You cast Study');
  expect(errors).toEqual([]);
});

test('an Adventure card: cast the Adventure, see it go on an adventure, then cast the creature from exile', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game(ADVENTURE_SEED));
  await playUntil(
    page,
    async () =>
      (await handCard(page, 'Wise Owl').count()) > 0 &&
      (await untappedOf(page, 'Island').count()) > 0 &&
      (await untapped(page).count()) >= 3,
  );

  await handCard(page, 'Wise Owl').first().click();
  const menu = chooser(page);
  await expect(menu.getByRole('button').nth(0)).toContainText('Cast Wise Owl');
  await expect(menu.getByRole('button').nth(1)).toContainText('Cast Peek (Adventure)');
  await menu.getByRole('button').nth(1).click();
  await expect(logText(page)).toContainText('You cast Peek.');
  await expect(logText(page)).toContainText('Wise Owl goes on an adventure.');

  // The card is in the shared exile, marked, and not castable yet (two lands are untapped).
  await leaveHand(page);
  await page.getByRole('button', { name: /^Open You exile/ }).click();
  const list = page.getByRole('dialog', { name: 'You exile' });
  await expect(list.getByLabel('Wise Owl')).toBeVisible();
  await expect(list.getByText('on an Adventure', { exact: true })).toBeVisible();
  await list.getByRole('button', { name: 'Close You exile' }).click();

  // Play on until the owl is castable from exile: a chip row appears above the hand.
  await playUntil(page, async () => (await exileChip(page).count()) > 0);
  await expect(exileChip(page)).toContainText('Play from exile');
  // The exile pile is outlined too, and the button opens it: the card is there, badged and clickable.
  await expect(page.locator('button.board-pile.has-playable')).toHaveCount(1);
  await exileChip(page).click();
  const exileList = page.getByRole('dialog', { name: /exile$/ });
  await expect(exileList.locator('.board-ibadge')).toHaveText('Cast from exile');
  await exileList.getByLabel('Wise Owl').click();
  await expect(logText(page)).toContainText('You cast Wise Owl.');
  await expect(mine(page, 'Wise Owl').first()).toBeVisible();
  await expect(exileChip(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a back-face land is played with one click, named by its face, and shows the back mark', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game(LAND_SEED));
  await playUntil(page, async () => (await handCard(page, 'Ridge Drake').count()) > 0);

  await handCard(page, 'Ridge Drake').first().click();
  // With the mana for the creature too the card asks; take the land item.
  if (await chooser(page).isVisible()) {
    await chooser(page)
      .getByRole('button', { name: /^Play Ridge Pass/ })
      .click();
  }
  await expect(logText(page)).toContainText('You play Ridge Pass.');
  await expect(mine(page, 'Ridge Pass').first()).toBeVisible();
  await expect(mine(page, 'Ridge Pass').first().getByText('back', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the shock question of a back-face land names the land and keeps the face', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game(SHOCK_SEED));
  await playUntil(page, async () => (await handCard(page, 'Zeal Charm').count()) > 0);

  await handCard(page, 'Zeal Charm').first().click();
  if (await chooser(page).isVisible()) {
    await chooser(page)
      .getByRole('button', { name: /^Play Shock Pass/ })
      .click();
  }
  const dialog = page.getByRole('dialog', { name: 'Optional ability' });
  await expect(dialog).toBeVisible();
  // The land being played, not the front face that is in the hand.
  await expect(dialog.getByRole('heading')).toHaveText('Shock Pass');
  await expect(dialog).toContainText('Pay 2 life?');
  await expect(dialog).toContainText("If you don't, Shock Pass enters tapped.");
  await dialog.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(logText(page)).toContainText('You play Shock Pass.');
  await expect(mine(page, 'Shock Pass').first()).toBeVisible();
  await expect(mine(page, 'Shock Pass').first()).not.toHaveClass(/is-tapped/);
  expect(errors).toEqual([]);
});

test('the preview of a modal double-faced card in the hand turns to its back face with T and with the button', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(game(LAND_SEED));
  await playUntil(page, async () => (await handCard(page, 'Ridge Drake').count()) > 0);

  await settled(page);
  const preview = page.locator('.board-preview');
  const cardName = preview.locator('.board-preview-card .board-card-name');
  const flip = preview.locator('[data-preview-flip]');
  // A hand card that moves under the pointer as the hand settles (a card drawn, the layout shifting) can miss the first hover: it is
  // made again, from outside the card, until the panel shows.
  // Every hand card but the last shows only its left edge (the next one covers the rest), so the pointer goes to that edge.
  const hoverCard = async () => {
    await page.mouse.move(0, 0);
    await handCard(page, 'Ridge Drake')
      .first()
      .hover({ position: { x: 6, y: 30 } });
  };
  await expect(async () => {
    await hoverCard();
    await expect(cardName).toHaveText('Ridge Drake', { timeout: 1500 });
  }).toPass();
  await expect(flip).toHaveText('Show back face (T)');
  await expect(flip).toHaveAttribute('data-preview-flip', 'front');

  // The pointer stays on the card: the key turns the preview, and again turns it back. A hand card that lifts from under the pointer
  // hides the panel for a moment, and a key pressed then reaches nothing: the key is pressed again until the panel shows the face.
  const turnTo = async (name: string) => {
    await expect(async () => {
      if ((await cardName.count()) === 0) {
        await hoverCard();
        await expect(cardName).toBeVisible({ timeout: 1000 });
      }
      if ((await cardName.textContent()) !== name) await page.keyboard.press('t');
      await expect(cardName).toHaveText(name, { timeout: 1000 });
    }).toPass();
  };
  await turnTo('Ridge Pass');
  // The panel can hide for a moment as above: the face is turned to again until its type line shows.
  await expect(async () => {
    await turnTo('Ridge Pass');
    await expect(preview.locator('.board-preview-card .board-card-type')).toHaveText('Land', {
      timeout: 1000,
    });
  }).toPass();
  await expect(flip).toHaveText('Show front face (T)');
  await turnTo('Ridge Drake');

  // The button does the same (the panel can be reached where there is no hover, such as a touch screen); a tap on it does not close the panel.
  await expect(async () => {
    if ((await cardName.count()) === 0) {
      await hoverCard();
      await expect(cardName).toBeVisible({ timeout: 1000 });
    }
    if ((await cardName.textContent()) !== 'Ridge Pass') {
      await flip.dispatchEvent('click', undefined, { timeout: 1000 });
    }
    await expect(cardName).toHaveText('Ridge Pass', { timeout: 1000 });
    // A tap on the button does not close the panel (checked in the same attempt, so a lift of the hand card in between cannot hide it).
    await expect(preview).toBeVisible({ timeout: 1000 });
  }).toPass();

  // Another card of the hand takes the panel; the double-faced card is face up again when it comes back.
  // Each hover is made again from outside the hand until the panel answers (see above).
  await expect(async () => {
    await page.mouse.move(0, 0);
    await page
      .locator('.board-hand-card')
      .filter({ hasNotText: 'Ridge Drake' })
      .first()
      .hover({ position: { x: 6, y: 30 } });
    await expect(cardName).toBeVisible({ timeout: 1500 });
    await expect(cardName).not.toHaveText(/Ridge/, { timeout: 1500 });
  }).toPass();
  await expect(async () => {
    await hoverCard();
    await expect(cardName).toHaveText('Ridge Drake', { timeout: 1500 });
  }).toPass();
  expect(errors).toEqual([]);
});
