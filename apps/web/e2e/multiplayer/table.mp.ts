/**
 * Browsers at one table (SPEC 4.5, issue 753 steps 2 and 3), against the real Worker under `wrangler dev`. Card images are not
 * fetched (no Scryfall).
 *
 * 1. A signed-in host makes a table, a guest with no account opens the invite link, both pick decks with the deck dialog, the host
 *    fills the empty seats with two AIs and starts, both keep their hands, and the guest's data channel is cut and comes back by
 *    itself with the whole game. Then the host leaves the game: both are back in the lobby with the guest still connected, the host
 *    moves the guest later in the turn order, and the rematch starts without a new invite.
 * 2. A guest leaves and joins again, the host removes them, and the pages that cannot join say why: a link to a table that does
 *    not exist, and a table the host closed.
 */
import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { HOST_SESSION_TOKEN } from './serve';

/** Every peer connection the page makes, so the test can cut one. */
function recordPeerConnections(): void {
  const pcs: RTCPeerConnection[] = [];
  (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs = pcs;
  const Original = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Original {
    constructor(config?: RTCConfiguration) {
      super(config);
      pcs.push(this);
    }
  } as typeof RTCPeerConnection;
}

async function newContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext();
  await context.route(/scryfall\.(com|io)/, (route) => route.abort());
  await context.addInitScript(recordPeerConnections);
  return context;
}

/** A page that says yes to every "Are you sure?" (leave, remove, close). */
async function newPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  page.on('dialog', (dialog) => void dialog.accept());
  return page;
}

async function chooseDeck(page: Page, button: string, deck: string): Promise<void> {
  await page.getByRole('button', { name: button }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Precons' }).click();
  await dialog.getByText(deck, { exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function keepHand(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Keep', exact: true }).click({ timeout: 120_000 });
}

/** The host signs in (a session made by serve.ts) and makes a table: its invite link. */
async function openTable(hostPage: Page): Promise<string> {
  await hostPage.goto('/');
  await hostPage.evaluate((token) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the test's way to sign the host in
    document.cookie = `__Host-ca_session=${token}; Path=/; Secure`;
  }, HOST_SESSION_TOKEN);
  await hostPage.reload();
  await hostPage.getByRole('button', { name: 'Invite friends' }).click();
  const link = hostPage.getByTestId('invite-link');
  await expect(link).toHaveValue(/\?join=/, { timeout: 30_000 });
  return link.inputValue();
}

/** A guest opens the link, names itself, picks a deck and joins. */
async function join(page: Page, invite: string, name: string, deck: string): Promise<void> {
  await page.goto(new URL(invite).search);
  await page.getByLabel('Your name').fill(name);
  await chooseDeck(page, 'Choose your deck', deck);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByTestId('join-status')).toContainText('Press Ready', { timeout: 60_000 });
}

test('a host and a guest play at one table with two AIs, the guest reconnects, and they play again', async ({
  browser,
}) => {
  const host = await newContext(browser);
  const guest = await newContext(browser);
  const hostPage = await newPage(host);
  const guestPage = await newPage(guest);

  const invite = await openTable(hostPage);
  await join(guestPage, invite, 'Ana', '20 Ways to Win');

  // The host sees the guest connected with a deck but not ready, and cannot start until the guest presses Ready.
  const ana = hostPage.getByTestId('lobby-guest');
  await expect(ana).toContainText('Ana');
  await expect(ana).toContainText('20 Ways to Win');
  await expect(ana.getByTestId('seat-state')).toContainText('Connected');
  await expect(ana).toHaveAttribute('data-ready', 'false');
  await expect(hostPage.getByTestId('lobby-waiting')).toContainText('Waiting for Ana');
  await expect(hostPage.getByRole('button', { name: 'Start game' })).toBeDisabled();
  await guestPage.getByTestId('ready-button').click();
  await expect(guestPage.getByTestId('join-status')).toContainText('You are ready');
  await expect(ana).toHaveAttribute('data-ready', 'true');
  // The host picks its deck and fills the empty seats with AIs.
  await chooseDeck(hostPage, 'Choose your deck', 'Abzan Armor');
  await chooseDeck(hostPage, 'Add an AI player', 'Ahoy Mateys');
  // Four seats: the host, Ana and two AIs. The add button goes when no seat is empty.
  await expect(hostPage.getByText('(1 empty seat)')).toBeVisible();
  await chooseDeck(hostPage, 'Add an AI player', 'Animated Army');
  await expect(hostPage.getByRole('button', { name: 'Add an AI player' })).toHaveCount(0);
  await expect(hostPage.getByTestId('lobby-ai')).toHaveCount(2);
  // The guest's page shows the same table: four seats, with its own marked.
  await expect(guestPage.getByTestId('lobby-players').locator('li')).toHaveCount(4);
  await expect(guestPage.getByTestId('lobby-guest')).toContainText('(you)');
  await expect(hostPage.getByRole('button', { name: 'Start game' })).toBeEnabled();
  await hostPage.getByRole('button', { name: 'Start game' }).click();

  // Both keep their opening hands, in whatever order the game asks.
  await Promise.all([keepHand(hostPage), keepHand(guestPage)]);
  await expect(guestPage.getByText('Ahoy Mateys (AI)').first()).toBeVisible({ timeout: 60_000 });
  await expect(hostPage.getByText('Ana', { exact: true }).first()).toBeVisible();
  await expect(hostPage.getByText(/Ana \(reconnecting\)/)).toHaveCount(0);

  // The guest's connection drops: a new one is made through the table, and the host marks the guest back.
  const before = await guestPage.evaluate(
    () => (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.length,
  );
  await guestPage.evaluate(() => {
    for (const pc of (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs) pc.close();
  });
  await expect
    .poll(
      () =>
        guestPage.evaluate((before) => {
          const pcs = (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs;
          return pcs.length > before && pcs.at(-1)?.connectionState === 'connected';
        }, before),
      { timeout: 90_000 },
    )
    .toBe(true);
  await expect(hostPage.getByText(/Ana \(reconnecting\)/)).toHaveCount(0, { timeout: 60_000 });
  await expect(guestPage.getByText('Ahoy Mateys (AI)').first()).toBeVisible();

  // The host leaves the game: both pages are back in the lobby, Ana still connected, with no new invite.
  await hostPage.getByRole('button', { name: 'Settings' }).click();
  await hostPage.getByRole('button', { name: 'Leave game' }).click();
  await expect(hostPage.getByTestId('lobby')).toBeVisible({ timeout: 30_000 });
  await expect(guestPage.getByTestId('join-status')).toContainText('The host ended the game', {
    timeout: 30_000,
  });
  await expect(guestPage.getByTestId('join-status')).toContainText('Press Ready');
  await expect(ana.getByTestId('seat-state')).toContainText('Connected');
  await expect(hostPage.getByTestId('invite-link')).toHaveValue(invite);
  // The host moves Ana one seat later: the AI plays before her, on both pages.
  await hostPage.getByRole('button', { name: 'Move Ana later' }).click();
  const thirdSeat = (page: Page) => page.getByTestId('lobby-players').locator('li').nth(2);
  await expect(thirdSeat(hostPage)).toContainText('Ana');
  await expect(thirdSeat(guestPage)).toContainText('Ana');
  await expect(hostPage.getByRole('button', { name: 'Start game' })).toBeDisabled();
  await guestPage.getByTestId('ready-button').click();
  await expect(ana).toHaveAttribute('data-ready', 'true');
  await hostPage.getByRole('button', { name: 'Start game' }).click();
  await Promise.all([keepHand(hostPage), keepHand(guestPage)]);
  await expect(guestPage.getByText('Animated Army (AI)').first()).toBeVisible({ timeout: 60_000 });

  await host.close();
  await guest.close();
});

test('a guest leaves and comes back, the host removes them, and pages that cannot join say why', async ({
  browser,
}) => {
  const host = await newContext(browser);
  const guest = await newContext(browser);
  const late = await newContext(browser);
  const hostPage = await newPage(host);
  const guestPage = await newPage(guest);
  const latePage = await newPage(late);

  // A link to a table that does not exist: the page says so before the player picks anything.
  await latePage.goto('/?join=AAAAAAAAAAAAAAAA');
  await expect(latePage.getByTestId('join-problem')).toContainText('This table is closed', {
    timeout: 30_000,
  });

  const invite = await openTable(hostPage);
  await join(guestPage, invite, 'Ana', '20 Ways to Win');
  const ana = hostPage.getByTestId('lobby-guest');
  await expect(ana.getByTestId('seat-state')).toContainText('Connected');

  // Ana leaves: her page says so and the host's shows her as left.
  await guestPage.getByRole('button', { name: 'Leave the table' }).click();
  await expect(guestPage.getByTestId('join-status')).toHaveText('You left the table.');
  await expect(ana.getByTestId('seat-state')).toHaveText('Left', { timeout: 30_000 });
  // She joins again with the same name and deck.
  await guestPage.getByRole('button', { name: 'Join again' }).click();
  await expect(guestPage.getByTestId('join-status')).toContainText('Press Ready', {
    timeout: 60_000,
  });
  await expect(ana.getByTestId('seat-state')).toContainText('Connected');

  // The host removes her: she is told in plain words, and the seat is gone from the host's lobby.
  await hostPage.getByRole('button', { name: 'Remove Ana' }).click();
  await expect(guestPage.getByTestId('join-problem')).toContainText(
    'You were removed from the table',
    { timeout: 30_000 },
  );
  await expect(hostPage.getByTestId('lobby-guest')).toHaveCount(0);

  // Another friend joins; the host closes the table: the friend's page says the host closed it.
  await join(latePage, invite, 'Bo', 'Animated Army');
  await expect(hostPage.getByTestId('lobby-guest')).toContainText('Bo');
  await hostPage.getByRole('button', { name: 'Close the table' }).click();
  await expect(latePage.getByTestId('join-problem')).toContainText('The host closed the table', {
    timeout: 30_000,
  });

  await host.close();
  await guest.close();
  await late.close();
});
