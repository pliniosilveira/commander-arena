/**
 * The story campaign in a browser (issue 1175), against the real Worker and a local D1 database (`serve.ts`), with a scripted
 * Claude (`claude-script.ts`) and the real Scryfall for card checks, pictures and the enemy deck builder. Each test signs in as
 * its own SYNTHETIC player, so the four run in parallel on one server.
 *
 * 1. A campaign is planned, played for two scenes and saved on the account: a reload finds it in the list with its story.
 * 2. Cards from the story: a found card and a quest card are given, a card the player already has is refused, the quest card is
 *    put in the deck and the found card swapped in, and the next scene's prompt tells the DM all of it.
 * 3. An ordinary battle: the enemy deck is built (its commander shown), the game starts, the player concedes, and the story goes
 *    on from the loss.
 * 4. A page reloaded during a battle: the battle counts as a loss that never finished, and the story goes on from it.
 */
import { expect, type Page, test } from '@playwright/test';
import { builderReplies, PLAN, scene, scriptClaude } from './claude-script';
import { PLAYER_TOKENS, SESSION_COOKIE } from './serve';

test.describe.configure({ mode: 'parallel' });

/** The player's deck in every test: a precon whose list the card checks below depend on. */
const DECK = '20 Ways to Win';
const ENEMY_COMMANDER = 'Lathril, Blade of the Elves';
const BATTLE = {
  title: 'Ambush on the pier',
  boss: false,
  enemy: 'Elves of the harbor woods, many and quick.',
  commander: ENEMY_COMMANDER,
  storyCards: ['Elvish Mystic'],
};

async function openCampaigns(page: Page, player: number): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ([name, token]) => {
      // biome-ignore lint/suspicious/noDocumentCookie: the test's way to sign a player in
      document.cookie = `${name}=${token}; Path=/; Secure`;
    },
    [SESSION_COOKIE, PLAYER_TOKENS[player] ?? ''] as const,
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Story campaigns' })).toBeVisible();
}

/** Starts a campaign with the test deck and accepts the scripted plan: the first scene follows. */
async function newCampaign(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New campaign' }).click();
  // The start screen's deck dialog: the Precons tab, the search, then the deck.
  await page.getByRole('button', { name: 'Choose your deck' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose your deck' });
  await dialog.getByRole('tab', { name: 'Precons' }).click();
  await dialog.getByLabel('Search decks').fill(DECK);
  await dialog.locator('.scr-deck', { hasText: DECK }).first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.cmp-chosen-deck')).toContainText(DECK);
  await page.getByLabel('The adventure you want').fill('A short sea mystery in a port city.');
  await page.getByRole('button', { name: 'Ask Claude for a plan' }).click();
  await expect(page.getByText(PLAN.pitch)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Accept this plan and begin' }).click();
}

/** Waits for the enemy deck of the battle on screen, which builds itself, and starts its game, up to the opening hand. */
async function prepareAndFight(page: Page): Promise<void> {
  await expect(page.getByText('Enemy deck: Harbor Elves')).toBeVisible({ timeout: 120_000 });
  // The enemy commander is revealed with its real picture from Scryfall.
  await expect(
    page.locator('.cmp-enemy-commander').getByRole('img', { name: ENEMY_COMMANDER }),
  ).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  const keep = page.getByRole('button', { name: 'Keep', exact: true });
  const versus = page.getByRole('dialog', { name: 'Versus' });
  await expect(keep.or(versus)).toBeVisible({ timeout: 60_000 });
  if (await versus.isVisible()) await versus.getByRole('button', { name: 'Start game' }).click();
  await expect(keep).toBeVisible({ timeout: 60_000 });
}

test('a campaign is planned, played and saved on the account', async ({ page }) => {
  const calls = await scriptClaude(page, {
    plans: [PLAN],
    scenes: [
      scene(),
      scene({
        narration:
          'Your Sol Ring hums under the Reliquary Tower. The bell rings once, far below the water.',
        choices: ['Dive', 'Wait'],
        characters: [
          { name: 'The harbor master', card: null, attitude: 'wary', note: 'Rings it.' },
        ],
        mentions: [
          { phrase: 'Reliquary Tower', card: 'Reliquary Tower' },
          { phrase: 'Sol Ring', card: 'Sol Ring' },
          { phrase: 'Not in the text', card: 'Mind Stone' },
        ],
      }),
    ],
  });
  await openCampaigns(page, 0);
  await newCampaign(page);
  await expect(page.getByText('Fog rolls over Sea Gate.')).toBeVisible();
  await page.getByRole('button', { name: 'Ask about the bell' }).click();
  await expect(page.getByText(/The bell rings once, far below the water\./)).toBeVisible();
  expect(calls.map((c) => c.kind)).toEqual(['plan', 'scene', 'scene']);
  // A card the story names is highlighted, with its real picture on hover; words not in the text are dropped.
  const mention = page.locator('.cmp-mention', { hasText: 'Sol Ring' });
  await expect(mention).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.cmp-mention')).toHaveCount(2);
  await mention.hover();
  await expect(mention.getByRole('img', { name: 'Sol Ring' })).toBeVisible();
  expect(calls[2]?.text).toContain('Ask about the bell');
  // The scene opens with the art of its place, and the codex files each card by its type.
  await expect(page.locator('.cmp-scene-art figcaption')).toContainText('Reliquary Tower');
  const codex = page.getByRole('complementary', { name: 'Codex' });
  await expect(codex.locator('section', { hasText: 'Places' })).toContainText('Reliquary Tower');
  await expect(codex.locator('section', { hasText: 'Items' })).toContainText('Sol Ring');
  await expect(codex.locator('section', { hasText: 'People' })).toContainText('Wary');
  await codex.getByRole('button', { name: /Reliquary Tower/ }).click();
  await expect(codex.getByRole('img', { name: 'Reliquary Tower' })).toBeVisible();

  // Saved on the account: a fresh page lists the campaign and opens its story.
  await openCampaigns(page, 0);
  const card = page.locator('.cmp-card', { hasText: PLAN.title });
  await expect(card).toContainText('2 scenes');
  await card.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Fog rolls over Sea Gate.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dive' })).toBeVisible();
});

test('cards from the story are checked, placed and told to the DM', async ({ page }) => {
  const calls = await scriptClaude(page, {
    plans: [PLAN],
    scenes: [
      scene({
        cards: [
          { name: 'Mind Stone', kind: 'found', reason: 'A smooth stone in a net.' },
          { name: 'Llanowar Elves', kind: 'quest', reason: 'An elf guide joins you.' },
          { name: 'Lightning Greaves', kind: 'found', reason: 'Boots on the dock.' },
        ],
      }),
      scene({ narration: 'The guide points at the lighthouse.' }),
    ],
  });
  await openCampaigns(page, 1);
  await newCampaign(page);
  const story = page.locator('.cmp-scene-cards');
  await expect(story).toContainText('You found: Mind Stone (in your inventory)');
  await expect(story).toContainText('Quest card: Llanowar Elves');
  await expect(story).toContainText('Lightning Greaves could not be given: the player already has');

  const quest = page.locator('.cmp-quest', { hasText: 'Llanowar Elves' });
  await quest.getByLabel('In place of').selectOption('Augur of Autumn');
  await quest.getByRole('button', { name: 'Put it in my deck' }).click();
  await expect(quest).toHaveCount(0);
  // Nothing waits any more, so the panel folds itself away: open it again.
  await page.getByRole('button', { name: /^Your inventory/ }).click();
  // By its picture: the name is text only until Scryfall's picture takes its place.
  const inventory = page.locator('.cmp-inventory');
  const picture = (name: string) => page.getByRole('img', { name, exact: true });
  const found = inventory.locator('li').filter({ has: picture('Mind Stone') });
  await found.getByLabel('In place of').selectOption('Azorius Guildgate');
  await found.getByRole('button', { name: 'Swap into my deck' }).click();
  await expect(inventory.getByRole('img', { name: 'Azorius Guildgate' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('.cmp-deck')).toContainText('until its quest ends: Llanowar Elves');

  // The campaign's own deck opens on the deck screen, by type, and the way back finds the story as it was. Scryfall is cut off
  // meanwhile: the parallel tests share its rate limit, and a full deck of lookups starves them. The cards already looked up are
  // drawn, and the screen says that the others are missing.
  await page.route('https://api.scryfall.com/**', (route) => route.abort());
  await page.getByRole('button', { name: 'View your deck' }).click();
  const deck = page.getByTestId('deck-screen');
  await expect(
    deck.getByRole('region', { name: 'Creature' }).getByRole('img', { name: 'Llanowar Elves' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(deck.getByRole('alert')).toContainText('could not be looked up right now');
  await expect(page.locator('.cmp-screen')).toBeHidden();
  await deck.getByRole('button', { name: 'Back to the campaign' }).click();
  await expect(inventory).toBeInViewport();
  await page.unroute('https://api.scryfall.com/**');

  await page.getByRole('button', { name: 'Walk to the pier' }).click();
  await expect(page.getByText('The guide points at the lighthouse.')).toBeVisible();
  const told = calls.at(-1)?.text ?? '';
  expect(told).toContain('Azorius Guildgate');
  expect(told).toContain('Llanowar Elves');
  expect(told).toContain('Lightning Greaves');
});

test('an ordinary battle is built, fought and lost, and the story goes on', async ({ page }) => {
  const calls = await scriptClaude(page, {
    plans: [PLAN],
    scenes: [
      scene({ choices: [], battle: BATTLE }),
      scene({ narration: 'You limp back to the inn, bruised but alive.' }),
    ],
    builder: builderReplies(ENEMY_COMMANDER, 'Harbor Elves'),
  });
  await openCampaigns(page, 2);
  await newCampaign(page);
  await expect(page.getByRole('heading', { name: BATTLE.title })).toBeVisible();
  await prepareAndFight(page);
  // The story's own cards were offered to the deck builder, which uses them only if they fit.
  expect(calls.find((c) => c.kind === 'builder')?.text).toContain(
    'Cards from the story: Elvish Mystic',
  );
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await page.locator('.settings-toggle').click();
  await page.getByRole('button', { name: 'Concede game', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the story' }).click();
  await expect(page.getByText('You limp back to the inn, bruised but alive.')).toBeVisible({
    timeout: 30_000,
  });
  const told = calls.at(-1)?.text ?? '';
  expect(told).toContain(`Battle: ${BATTLE.title}`);
  expect(told).toContain('The player lost on turn');
});

test('a page reloaded during a battle counts as an unfinished loss', async ({ page }) => {
  const calls = await scriptClaude(page, {
    plans: [PLAN],
    scenes: [
      scene({ choices: [], battle: BATTLE }),
      scene({ narration: 'Nobody saw how the fight on the pier ended.' }),
    ],
    builder: builderReplies(ENEMY_COMMANDER, 'Harbor Elves'),
  });
  await openCampaigns(page, 3);
  await newCampaign(page);
  await prepareAndFight(page);

  await openCampaigns(page, 3);
  await page
    .locator('.cmp-card', { hasText: PLAN.title })
    .getByRole('button', { name: 'Continue' })
    .click();
  await expect(page.getByText('Nobody saw how the fight on the pier ended.')).toBeVisible({
    timeout: 30_000,
  });
  expect(calls.at(-1)?.text).toContain('The player lost: the game did not finish.');
});
