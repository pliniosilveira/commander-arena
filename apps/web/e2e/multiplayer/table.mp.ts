/**
 * Two browsers at one table (SPEC 4.5, issue 753): a signed-in host makes a table, a guest with no account opens the invite
 * link, both pick decks with the deck dialog, the host fills the empty seats with two AIs and starts, both keep their hands, and the
 * guest's data channel is cut and comes back by itself with the whole game. Card images are not fetched (no Scryfall).
 */
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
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

async function newContext(browser: import('@playwright/test').Browser): Promise<BrowserContext> {
  const context = await browser.newContext();
  await context.route(/scryfall\.(com|io)/, (route) => route.abort());
  await context.addInitScript(recordPeerConnections);
  return context;
}

async function chooseDeck(page: Page, button: string, deck: string): Promise<void> {
  await page.getByRole('button', { name: button }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Precons' }).click();
  await dialog.getByText(deck, { exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function keepHand(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Keep', exact: true }).click({ timeout: 120_000 });
}

test('a host and a guest play at one table with two AIs, and the guest reconnects', async ({
  browser,
}) => {
  const host = await newContext(browser);
  const guest = await newContext(browser);
  const hostPage = await host.newPage();
  const guestPage = await guest.newPage();

  // The host signs in (a session made by serve.ts) and makes a table.
  await hostPage.goto('/');
  await hostPage.evaluate((token) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the test's way to sign the host in
    document.cookie = `__Host-ca_session=${token}; Path=/; Secure`;
  }, HOST_SESSION_TOKEN);
  await hostPage.reload();
  await hostPage.getByRole('button', { name: 'Invite friends' }).click();
  const link = hostPage.getByTestId('invite-link');
  await expect(link).toHaveValue(/\?join=/, { timeout: 30_000 });
  const invite = await link.inputValue();

  // The guest opens the link, names itself, picks a deck and joins.
  await guestPage.goto(new URL(invite).search);
  await guestPage.getByLabel('Your name').fill('Ana');
  await chooseDeck(guestPage, 'Choose your deck', '20 Ways to Win');
  await guestPage.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guestPage.getByTestId('join-status')).toContainText('Press Ready', {
    timeout: 60_000,
  });

  // The host sees the guest with a deck but not ready, and cannot start until the guest presses Ready.
  await expect(hostPage.getByTestId('lobby-guest')).toHaveText(
    'Ana: 20 Ways to Win, not ready yet',
  );
  await expect(hostPage.getByTestId('lobby-waiting')).toContainText('Waiting for Ana');
  await expect(hostPage.getByRole('button', { name: 'Start game' })).toBeDisabled();
  await guestPage.getByTestId('ready-button').click();
  await expect(guestPage.getByTestId('join-status')).toContainText('You are ready');
  await expect(hostPage.getByTestId('lobby-guest')).toHaveText('Ana: ready with 20 Ways to Win');
  // The host picks its deck and fills the empty seats with AIs.
  await chooseDeck(hostPage, 'Choose your deck', 'Abzan Armor');
  await chooseDeck(hostPage, 'Add an AI player', 'Ahoy Mateys');
  // Four seats: the host, Ana and two AIs. The add button goes when no seat is empty.
  await expect(hostPage.getByText('(1 empty seat)')).toBeVisible();
  await chooseDeck(hostPage, 'Add an AI player', 'Animated Army');
  await expect(hostPage.getByRole('button', { name: 'Add an AI player' })).toHaveCount(0);
  await expect(hostPage.getByTestId('lobby-ai')).toHaveCount(2);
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

  await host.close();
  await guest.close();
});
