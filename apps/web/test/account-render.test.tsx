// The account card of the start screen (src/ui/screens/AccountCard.tsx): hidden where accounts do not work, the sign-in buttons of
// the providers set up, the player's name with the sync status once signed in; the account's name on the player's own strip.
// SYNTHETIC names.
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { type AccountApi, type AccountStatus, NO_ACCOUNTS } from '../src/account/api';
import { AccountSync } from '../src/account/sync';
import { DeletionLog, SyncedDeckStore } from '../src/account/synced-decks';
import { ownSeatLabel } from '../src/game/seat-name';
import { MemoryDeckStore } from '../src/import';
import { AccountProvider, useAccountName } from '../src/ui/account-context';
import { AccountCard } from '../src/ui/screens/AccountCard';
import { syncText } from '../src/ui/screens/account-words';

async function accountFor(
  status: AccountStatus,
  notice: 'signed-in' | null = null,
): Promise<AccountSync> {
  const api: AccountApi = {
    me: async () => status,
    getDecks: async () => [],
    putDecks: async () => [],
    getGames: async (cursor) => ({ games: [], lists: [], cursor, more: false }),
    putGames: async () => undefined,
    signOut: async () => undefined,
    deleteAccount: async () => undefined,
  };
  const account = new AccountSync({
    api,
    decks: new SyncedDeckStore(new MemoryDeckStore(() => 1), new DeletionLog(null), () => 1),
    now: () => Date.UTC(2026, 11, 1),
    navigate: () => undefined,
  });
  await account.start(notice);
  return account;
}

async function cardFor(status: AccountStatus, notice: 'signed-in' | null = null): Promise<string> {
  return renderToStaticMarkup(
    <AccountProvider account={await accountFor(status, notice)}>
      <AccountCard />
    </AccountProvider>,
  );
}

test('without accounts (no provider, the dev server, a preview) the start screen has no account card', async () => {
  expect(renderToStaticMarkup(<AccountCard />)).toBe('');
  expect(await cardFor(NO_ACCOUNTS)).toBe('');
});

test('signed out: one button per provider set up, and the privacy link', async () => {
  const html = await cardFor({ available: true, providers: ['google', 'discord'], user: null });
  expect(html).toContain('Sign in with Google');
  expect(html).toContain('Sign in with Discord');
  expect(html).toContain('href="privacy.html"');
  expect(html).not.toContain('Sign out');
});

test('signed in: the name, the provider, the sync status, Sign out and Delete my account', async () => {
  const html = await cardFor(
    { available: true, providers: ['google'], user: { name: 'Ada', provider: 'discord' } },
    'signed-in',
  );
  expect(html).toContain('Signed in as <strong>Ada</strong> with Discord.');
  expect(html).toContain('Decks synced just now.');
  expect(html).toContain('You are signed in.');
  expect(html).toContain('Sign out');
  expect(html).toContain('Delete my account');
  expect(html).not.toContain('Sign in with');
});

test('the sync status in words', () => {
  const now = Date.UTC(2026, 11, 1);
  expect(syncText({ kind: 'synced', at: now - 5 * 60_000, skipped: 2 }, now)).toBe(
    'Decks synced 5 minutes ago. 2 decks are too large to sync and stay on this device.',
  );
  expect(syncText({ kind: 'failed', message: 'the server could not be reached' }, now)).toContain(
    'Could not sync your decks: the server could not be reached.',
  );
});

test('the own seat shows the account name after "You"; signed out or without accounts it is "You" alone', async () => {
  expect(ownSeatLabel('You', 'Ada')).toBe('You (Ada)');
  expect(ownSeatLabel('You', null)).toBe('You');
  expect(ownSeatLabel('You', '  ')).toBe('You');
  expect(ownSeatLabel('You', 'A'.repeat(40))).toBe(`You (${'A'.repeat(23)}…)`);

  function Name() {
    return <span>{useAccountName() ?? 'none'}</span>;
  }
  expect(renderToStaticMarkup(<Name />)).toBe('<span>none</span>');
  const signedIn = await accountFor({
    available: true,
    providers: ['google'],
    user: { name: 'Ada', provider: 'google' },
  });
  expect(
    renderToStaticMarkup(
      <AccountProvider account={signedIn}>
        <Name />
      </AccountProvider>,
    ),
  ).toBe('<span>Ada</span>');
  const signedOut = await accountFor({ available: true, providers: ['google'], user: null });
  expect(
    renderToStaticMarkup(
      <AccountProvider account={signedOut}>
        <Name />
      </AccountProvider>,
    ),
  ).toBe('<span>none</span>');
});
