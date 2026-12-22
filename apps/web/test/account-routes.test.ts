// The accounts routes of the Worker (worker/accounts/routes.ts, SPEC 4.4) over an in-memory database and fake providers: sign-in
// with state and PKCE, sessions and their end, the Origin check, the deck merge and its limits, and deleting an account.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { pkceChallenge, sha256Hex } from '../worker/accounts/crypto';
import { SESSION_MS } from '../worker/accounts/http';
import { accountsConfig, handleAccounts, isAccountsPath } from '../worker/accounts/routes';
import { FakeBrowser, fakeProviders, MemoryAccountDb, ORIGIN, testConfig } from './account-fakes';

const T0 = Date.UTC(2026, 11, 1);

function setup() {
  let now = T0;
  const db = new MemoryAccountDb();
  const providers = fakeProviders();
  const config = () => testConfig(db, providers.fetch, () => now);
  const browser = new FakeBrowser(config);
  return {
    db,
    providers,
    config,
    browser,
    newBrowser: () => new FakeBrowser(config),
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

const deck = (id: string, updatedAt: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Deck ${id}`,
  text: `1 Synthetic Card ${id}`,
  updatedAt,
  deleted: false,
  ...extra,
});

const put = (browser: FakeBrowser, decks: unknown[], headers: Record<string, string> = {}) =>
  browser.request('/api/decks', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ decks }),
  });

// Nothing of a sign-in may reach a log: codes, tokens and states are secrets.
const logs = ['log', 'info', 'warn', 'error', 'debug'] as const;
beforeEach(() => {
  for (const level of logs) vi.spyOn(console, level);
});
afterEach(() => {
  for (const level of logs) expect(console[level]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('where accounts work', () => {
  test('the account paths are recognised and nothing else', () => {
    expect(isAccountsPath('/api/me')).toBe(true);
    expect(isAccountsPath('/api/auth/google/start')).toBe(true);
    expect(isAccountsPath('/api/decks')).toBe(true);
    expect(isAccountsPath('/api/account')).toBe(true);
    expect(isAccountsPath('/api/archidekt/deck/1')).toBe(false);
    expect(isAccountsPath('/api/decksx')).toBe(false);
    expect(isAccountsPath('/privacy.html')).toBe(false);
  });

  test('without a database or an origin there are no accounts, and /api/me says so', async () => {
    const fetch = fakeProviders().fetch;
    expect(accountsConfig({ AUTH_ORIGIN: ORIGIN }, fetch, () => T0)).toBeNull();
    const answer = await handleAccounts(new Request(`${ORIGIN}/api/me`), null);
    expect(await answer.json()).toEqual({ available: false, providers: [], user: null });
    expect((await handleAccounts(new Request(`${ORIGIN}/api/decks`), null)).status).toBe(404);
  });

  test('a preview host has no sign-in: the providers would refuse its redirect address', async () => {
    const { config } = setup();
    const preview = 'https://abc123-commander-arena.example.workers.dev';
    const me = await handleAccounts(new Request(`${preview}/api/me`), config());
    expect(await me.json()).toEqual({ available: false, providers: [], user: null });
    const start = await handleAccounts(new Request(`${preview}/api/auth/google/start`), config());
    expect(start.status).toBe(404);
  });

  test('a provider without its id and secret is not offered', async () => {
    const config = accountsConfig(
      { AUTH_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 's' },
      fakeProviders().fetch,
      () => T0,
      new MemoryAccountDb(),
    );
    const me = await handleAccounts(new Request(`${ORIGIN}/api/me`), config);
    expect(await me.json()).toEqual({ available: true, providers: ['google'], user: null });
    const start = await handleAccounts(new Request(`${ORIGIN}/api/auth/discord/start`), config);
    expect(start.status).toBe(404);
  });
});

describe('sign-in', () => {
  test('start sends the browser to Google with the smallest scope, an exact redirect address, a state and an S256 challenge', async () => {
    const { browser } = setup();
    const answer = await browser.request('/api/auth/google/start');
    expect(answer.status).toBe(302);
    const location = new URL(answer.headers.get('location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    const params = location.searchParams;
    expect(params.get('client_id')).toBe('google-client');
    expect(params.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(params.get('response_type')).toBe('code');
    expect(params.get('scope')).toBe('openid profile');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('state')?.length).toBeGreaterThanOrEqual(43);
    const cookie = answer.headers.getSetCookie().join('\n');
    expect(cookie).toMatch(
      /^__Host-ca_login=google\.[\w-]+\.[\w-]+; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
    const [, state, verifier = ''] = (browser.cookies.get('__Host-ca_login') ?? '').split('.');
    expect(state).toBe(params.get('state'));
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(params.get('code_challenge')).toBe(await pkceChallenge(verifier));
  });

  test('Discord asks only for "identify"', async () => {
    const { browser } = setup();
    const answer = await browser.request('/api/auth/discord/start');
    const location = new URL(answer.headers.get('location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe('https://discord.com/oauth2/authorize');
    expect(location.searchParams.get('scope')).toBe('identify');
  });

  test('the callback trades the code with the verifier, creates the user and a session, and stores only the token hash', async () => {
    const { browser, db, providers } = setup();
    await browser.request('/api/auth/google/start');
    const [, state, verifier = ''] = (browser.cookies.get('__Host-ca_login') ?? '').split('.');
    const answer = await browser.request(`/api/auth/google/callback?code=the-code&state=${state}`);
    expect(answer.status).toBe(302);
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=signed-in`);
    expect(answer.headers.get('referrer-policy')).toBe('no-referrer');

    const [token, profile] = providers.calls;
    expect(token?.url).toBe('https://oauth2.googleapis.com/token');
    const sent = new URLSearchParams(token?.body);
    expect(sent.get('code')).toBe('the-code');
    expect(sent.get('code_verifier')).toBe(verifier);
    expect(sent.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(sent.get('grant_type')).toBe('authorization_code');
    expect(profile?.authorization).toBe('Bearer g-access');

    // The sign-in cookie is gone; the session cookie holds a token whose hash, not the token, is stored.
    expect(browser.cookies.has('__Host-ca_login')).toBe(false);
    const session = browser.cookies.get('__Host-ca_session') ?? '';
    expect(session.length).toBeGreaterThanOrEqual(43);
    expect([...db.sessions.keys()]).toEqual([await sha256Hex(session)]);
    expect(JSON.stringify([...db.sessions, ...db.users, ...db.identities])).not.toContain(session);
    expect(answer.headers.getSetCookie().find((c) => c.startsWith('__Host-ca_session'))).toMatch(
      /Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );

    const me = await browser.request('/api/me');
    expect(await me.json()).toEqual({
      available: true,
      providers: ['google', 'discord', 'github'],
      user: { name: 'Ada Lovelace', provider: 'google' },
    });
  });

  test('Discord: the global name is the display name', async () => {
    const { browser } = setup();
    await browser.signIn('discord');
    const me = await (await browser.request('/api/me')).json();
    expect(me.user).toEqual({ name: 'Ada L', provider: 'discord' });
  });

  test('GitHub: no scope (the public profile), PKCE, the login when there is no name, and a User-Agent', async () => {
    const { browser, providers } = setup();
    const start = await browser.request('/api/auth/github/start');
    const location = new URL(start.headers.get('location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(location.searchParams.has('scope')).toBe(false);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/github/callback`);
    const [, state, verifier] = (browser.cookies.get('__Host-ca_login') ?? '').split('.');
    await browser.request(`/api/auth/github/callback?code=c&state=${state}`);
    const sent = new URLSearchParams(providers.calls[0]?.body);
    expect(sent.get('client_secret')).toBe('github-secret');
    expect(sent.get('code_verifier')).toBe(verifier);
    expect(providers.calls.map((call) => call.userAgent)).toEqual([
      'web:commander-arena:1.0',
      'web:commander-arena:1.0',
    ]);
    const me = await (await browser.request('/api/me')).json();
    expect(me.user).toEqual({ name: 'ada-l', provider: 'github' });
  });

  test('a GitHub answer without a numeric id signs no one in', async () => {
    const db = new MemoryAccountDb();
    const providers = fakeProviders({ github: { id: '12', login: 'x' } });
    const browser = new FakeBrowser(() => testConfig(db, providers.fetch, () => T0));
    const answer = await browser.signIn('github');
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=failed`);
    expect(db.users.size).toBe(0);
  });

  test('a state that does not match the cookie is refused before the provider is asked', async () => {
    const { browser, db, providers } = setup();
    await browser.request('/api/auth/google/start');
    const answer = await browser.request('/api/auth/google/callback?code=c&state=forged-state');
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=failed`);
    expect(providers.calls).toEqual([]);
    expect(db.sessions.size).toBe(0);
    expect(browser.cookies.has('__Host-ca_session')).toBe(false);
  });

  test('a callback without the sign-in cookie (another browser, or a page of another site) is refused', async () => {
    const { browser, newBrowser, providers, db } = setup();
    const start = await browser.request('/api/auth/google/start');
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    const victim = newBrowser();
    const answer = await victim.request(`/api/auth/google/callback?code=c&state=${state}`);
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=failed`);
    expect(providers.calls).toEqual([]);
    expect(db.sessions.size).toBe(0);
  });

  test('a sign-in started for one provider cannot finish at the other', async () => {
    const { browser, providers } = setup();
    const start = await browser.request('/api/auth/google/start');
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    const answer = await browser.request(`/api/auth/discord/callback?code=c&state=${state}`);
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=failed`);
    expect(providers.calls).toEqual([]);
  });

  test('the player who says no at the provider comes back with "cancelled"', async () => {
    const { browser, providers } = setup();
    const start = await browser.request('/api/auth/google/start');
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    const answer = await browser.request(
      `/api/auth/google/callback?error=access_denied&state=${state}`,
    );
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=cancelled`);
    expect(providers.calls).toEqual([]);
  });

  test('a provider that refuses the code ends in "failed" with no session', async () => {
    const db = new MemoryAccountDb();
    const config = testConfig(
      db,
      async () => new Response('no', { status: 400 }),
      () => T0,
    );
    const browser = new FakeBrowser(() => config);
    const answer = await browser.signIn('google');
    expect(answer.headers.get('location')).toBe(`${ORIGIN}/?account=failed`);
    expect(db.sessions.size).toBe(0);
  });

  test('signing in again finds the same user and takes the new display name', async () => {
    let now = T0;
    const db = new MemoryAccountDb();
    let name = 'Ada';
    const providers = () => fakeProviders({ google: { sub: 'same-sub', name } });
    const browser = new FakeBrowser(() => testConfig(db, providers().fetch, () => now));
    await browser.signIn('google');
    name = 'Ada King';
    now += 1000;
    await new FakeBrowser(() => testConfig(db, providers().fetch, () => now)).signIn('google');
    expect(db.users.size).toBe(1);
    expect([...db.users.values()][0]?.displayName).toBe('Ada King');
    expect(db.sessions.size).toBe(2);
  });
});

describe('sessions', () => {
  test('a session ends after 30 days: signed out, its row removed', async () => {
    const { browser, db, advance } = setup();
    await browser.signIn('google');
    advance(SESSION_MS - 1);
    expect((await (await browser.request('/api/me')).json()).user).not.toBeNull();
    advance(1);
    expect((await (await browser.request('/api/me')).json()).user).toBeNull();
    expect(db.sessions.size).toBe(0);
    expect((await browser.request('/api/decks')).status).toBe(401);
  });

  test('an unknown token signs no one in', async () => {
    const { browser } = setup();
    browser.cookies.set('__Host-ca_session', 'made-up-token');
    expect((await (await browser.request('/api/me')).json()).user).toBeNull();
    expect((await browser.request('/api/decks')).status).toBe(401);
  });

  test('sign-out removes the session and clears the cookie', async () => {
    const { browser, db } = setup();
    await browser.signIn('google');
    const answer = await browser.request('/api/auth/logout', { method: 'POST' });
    expect(answer.status).toBe(200);
    expect(db.sessions.size).toBe(0);
    expect(browser.cookies.has('__Host-ca_session')).toBe(false);
    expect((await (await browser.request('/api/me')).json()).user).toBeNull();
  });
});

describe('the Origin check', () => {
  test.each([
    ['no Origin', {}],
    ['another site', { origin: 'https://evil.example' }],
    ['a preview host', { origin: 'https://abc-commander-arena.example.workers.dev' }],
  ])('refuses a change from %s', async (_label, headers: Record<string, string>) => {
    const { browser, db } = setup();
    await browser.signIn('google');
    const withOrigin = (init: RequestInit): RequestInit => {
      const h = new Headers(init.headers);
      // `FakeBrowser` adds this site's Origin unless one is set: set the one under test, or a blank one for "no Origin".
      h.set('origin', headers.origin ?? '');
      return { ...init, headers: h };
    };
    const decks = await browser.request(
      '/api/decks',
      withOrigin({
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decks: [deck('deck-a', T0)] }),
      }),
    );
    expect(decks.status).toBe(403);
    expect((await browser.request('/api/account', withOrigin({ method: 'DELETE' }))).status).toBe(
      403,
    );
    expect((await browser.request('/api/auth/logout', withOrigin({ method: 'POST' }))).status).toBe(
      403,
    );
    expect(db.users.size).toBe(1);
    expect(db.sessions.size).toBe(1);
    expect(db.decks.size).toBe(0);
  });
});

describe('decks', () => {
  test('signed out, the decks are not reachable', async () => {
    const { browser } = setup();
    expect((await browser.request('/api/decks')).status).toBe(401);
    expect((await put(browser, [deck('deck-a', T0)])).status).toBe(401);
  });

  test('newest wins per deck; a deletion is kept as a tombstone; the answer is every record', async () => {
    const { browser } = setup();
    await browser.signIn('google');
    expect((await put(browser, [deck('deck-a', T0), deck('deck-b', T0)])).status).toBe(200);
    // An older version of deck-a is ignored; a newer deck-b replaces it; a deletion of deck-a wins only when newer.
    const answer = await put(browser, [
      deck('deck-a', T0 - 1, { name: 'old' }),
      deck('deck-b', T0 + 5, { name: 'renamed' }),
    ]);
    const after = (await answer.json()).decks;
    expect(after).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'deck-a', name: 'Deck deck-a' }),
        expect.objectContaining({ id: 'deck-b', name: 'renamed' }),
      ]),
    );
    await put(browser, [{ id: 'deck-a', name: '', text: '', updatedAt: T0 + 10, deleted: true }]);
    const listed = (await (await browser.request('/api/decks')).json()).decks;
    expect(listed).toContainEqual({
      id: 'deck-a',
      name: '',
      text: '',
      updatedAt: T0 + 10,
      deleted: true,
    });
  });

  test('an edited precon travels with its precon id', async () => {
    const { browser } = setup();
    await browser.signIn('discord');
    const precon = deck('precon:20-ways-to-win', T0, { preconId: '20-ways-to-win' });
    expect((await put(browser, [precon])).status).toBe(200);
    expect((await (await browser.request('/api/decks')).json()).decks).toEqual([precon]);
  });

  test.each([
    ['a list over the size limit', [deck('deck-a', T0, { text: 'x'.repeat(32_769) })]],
    ['a name over the size limit', [deck('deck-a', T0, { name: 'x'.repeat(201) })]],
    ['an id with spaces', [deck('deck a', T0)]],
    ['a stamp from the far future', [deck('deck-a', T0 + 2 * 24 * 3600 * 1000)]],
    ['a stamp before 2020', [deck('deck-a', 1000)]],
    ['a precon id that does not match', [deck('precon:x', T0, { preconId: 'y' })]],
    ['a deletion that keeps a list', [deck('deck-a', T0, { deleted: true })]],
    ['the same deck twice', [deck('deck-a', T0), deck('deck-a', T0 + 1)]],
  ])('refuses %s, and stores nothing of the upload', async (_label, decks) => {
    const { browser, db } = setup();
    await browser.signIn('google');
    const answer = await put(browser, decks);
    expect(answer.status).toBe(400);
    expect(db.decks.size).toBe(0);
  });

  test('refuses more decks than an account keeps', async () => {
    const { browser } = setup();
    await browser.signIn('google');
    const many = Array.from({ length: 250 }, (_, i) => deck(`deck-${i}`, T0));
    expect((await put(browser, many)).status).toBe(200);
    const answer = await put(browser, [deck('deck-one-more', T0)]);
    expect(answer.status).toBe(413);
    expect((await answer.json()).error).toContain('250');
  });

  test('refuses an upload that is not JSON', async () => {
    const { browser } = setup();
    await browser.signIn('google');
    const answer = await browser.request('/api/decks', { method: 'PUT', body: '{"decks":[]}' });
    expect(answer.status).toBe(415);
  });
});

describe('the games of the decks', () => {
  const KEY = 'a'.repeat(16);
  const game = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    deckId: 'deck-a',
    listKey: KEY,
    playedAt: T0,
    outcome: 'lose',
    round: 8,
    reason: 'life',
    seats: 2,
    ...extra,
  });
  const LIST = { deckId: 'deck-a', key: KEY, cards: 'M 1 Synthetic Card' };
  const send = (browser: FakeBrowser, games: unknown[], lists: unknown[] = [LIST]) =>
    browser.request('/api/deck-games', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ games, lists }),
    });

  test('signed out, they are not reachable; signed in, only the own ones are', async () => {
    const { browser, db } = setup();
    expect(isAccountsPath('/api/deck-games')).toBe(true);
    expect((await send(browser, [game('g1')])).status).toBe(401);
    expect((await browser.request('/api/deck-games')).status).toBe(401);
    await browser.signIn('google');
    expect((await send(browser, [game('g1')])).status).toBe(200);
    const page = await (await browser.request('/api/deck-games?after=0')).json();
    expect(page).toMatchObject({ games: [game('g1')], lists: [LIST], more: false });
    const other = new FakeBrowser(() =>
      testConfig(db, fakeProviders({ discord: { id: 'other', username: 'bob' } }).fetch, () => T0),
    );
    await other.signIn('discord');
    expect((await (await other.request('/api/deck-games')).json()).games).toEqual([]);
  });

  test('a request of another site is refused', async () => {
    const { browser } = setup();
    await browser.signIn('google');
    const answer = await browser.request('/api/deck-games', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: 'https://evil.test' },
      body: JSON.stringify({ games: [game('g1')], lists: [LIST] }),
    });
    expect(answer.status).toBe(403);
  });

  test.each([
    ['a game without its list', [game('g1')], []],
    ['a list of no game', [], [LIST]],
    ['a win with a reason', [game('g1', { outcome: 'win' })], [LIST]],
    ['an unknown reason', [game('g1', { reason: 'boredom' })], [LIST]],
    ['a bad deck id', [game('g1', { deckId: 'a b' })], [LIST]],
    ['a time far ahead', [game('g1', { playedAt: T0 + 10 * 86_400_000 })], [LIST]],
    ['a turn that is no number', [game('g1', { round: 'x' })], [LIST]],
    ['a list too long', [game('g1')], [{ ...LIST, cards: 'x'.repeat(16_385) }]],
  ])('refuses %s', async (_what, games, lists) => {
    const { browser, db } = setup();
    await browser.signIn('google');
    expect((await send(browser, games, lists)).status).toBe(400);
    expect(db.games).toEqual([]);
  });

  test('refuses a cursor that is no number and too many games at a time', async () => {
    const { browser } = setup();
    await browser.signIn('google');
    expect((await browser.request('/api/deck-games?after=x')).status).toBe(400);
    const many = Array.from({ length: 101 }, (_, i) => game(`g${i}`));
    expect((await send(browser, many)).status).toBe(413);
  });
});

describe('deleting an account', () => {
  test('removes the user, their identity, every session and every deck; another user is untouched', async () => {
    const { browser, newBrowser, db } = setup();
    await browser.signIn('google');
    const second = newBrowser();
    await second.signIn('google');
    await put(browser, [deck('deck-a', T0)]);
    const other = new FakeBrowser(() =>
      testConfig(db, fakeProviders({ discord: { id: 'other', username: 'bob' } }).fetch, () => T0),
    );
    await other.signIn('discord');
    await put(other, [deck('deck-b', T0)]);

    const answer = await browser.request('/api/account', { method: 'DELETE' });
    expect(answer.status).toBe(200);
    expect(browser.cookies.has('__Host-ca_session')).toBe(false);
    expect(db.users.size).toBe(1);
    expect([...db.identities.keys()]).toEqual(['discord/other']);
    expect(db.sessions.size).toBe(1);
    expect([...db.decks.keys()]).toHaveLength(1);
    // The other browser of the deleted user is signed out too.
    expect((await (await second.request('/api/me')).json()).user).toBeNull();
    expect((await (await other.request('/api/decks')).json()).decks).toHaveLength(1);
  });
});
