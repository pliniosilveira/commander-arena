// The database of the accounts behind its interface: the same contract checked on the in-memory fake the route tests use and on
// `D1AccountDb` with the real migration (worker/migrations), run by Node's built-in SQLite as a stand-in for D1. SYNTHETIC data.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import type { DeckGame } from '../worker/accounts/deck-game-rules';
import { type AccountDb, D1AccountDb } from '../worker/accounts/store';
import { d1Over, MemoryAccountDb } from './account-fakes';

const T0 = Date.UTC(2026, 11, 1);
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const KEY_A = 'a'.repeat(16);
const KEY_B = 'b'.repeat(16);

const game = (id: string, deckId: string, listKey = KEY_A): DeckGame => ({
  id,
  deckId,
  listKey,
  playedAt: T0,
  outcome: 'lose',
  round: 9,
  reason: 'life',
  seats: 4,
});
const list = (deckId: string, key = KEY_A) => ({ deckId, key, cards: `M 1 Synthetic ${key}` });

const contract: [string, () => AccountDb][] = [
  ['memory', () => new MemoryAccountDb()],
  ['D1 over SQLite', () => new D1AccountDb(d1Over(new DatabaseSync(':memory:')))],
];

describe.each(contract)('AccountDb: %s', (_name, make) => {
  test('a user, their identity and a session', async () => {
    const db = make();
    expect(await db.findIdentity('google', 'sub-1')).toBeNull();
    await db.createUser(
      { id: 'u1', displayName: 'Ada', createdAt: T0 },
      { provider: 'google', providerUserId: 'sub-1' },
    );
    expect(await db.findIdentity('google', 'sub-1')).toBe('u1');
    expect(await db.findIdentity('discord', 'sub-1')).toBeNull();
    await db.renameUser('u1', 'Ada King');
    expect(await db.getUser('u1')).toEqual({
      id: 'u1',
      displayName: 'Ada King',
      provider: 'google',
    });

    await db.createSession(HASH_A, { userId: 'u1', createdAt: T0, expiresAt: T0 + 10 });
    await db.createSession(HASH_B, { userId: 'u1', createdAt: T0, expiresAt: T0 + 100 });
    expect(await db.findSession(HASH_A)).toEqual({ userId: 'u1', expiresAt: T0 + 10 });
    await db.deleteExpiredSessions('u1', T0 + 10);
    expect(await db.findSession(HASH_A)).toBeNull();
    expect(await db.findSession(HASH_B)).not.toBeNull();
    await db.deleteSession(HASH_B);
    expect(await db.findSession(HASH_B)).toBeNull();
  });

  test('decks are written, replaced by id and read back with their precon id and tombstones', async () => {
    const db = make();
    await db.createUser(
      { id: 'u1', displayName: 'Ada', createdAt: T0 },
      { provider: 'discord', providerUserId: '42' },
    );
    await db.putDecks('u1', [
      { id: 'deck-a', name: 'A', text: '1 X', updatedAt: T0, deleted: false },
      {
        id: 'precon:p',
        name: 'P',
        text: '1 Y',
        preconId: 'p',
        updatedAt: T0,
        deleted: false,
      },
    ]);
    await db.putDecks('u1', [
      { id: 'deck-a', name: '', text: '', updatedAt: T0 + 1, deleted: true },
    ]);
    const decks = (await db.listDecks('u1')).sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(decks).toEqual([
      { id: 'deck-a', name: '', text: '', updatedAt: T0 + 1, deleted: true },
      { id: 'precon:p', name: 'P', text: '1 Y', preconId: 'p', updatedAt: T0, deleted: false },
    ]);
    expect(await db.listDecks('someone-else')).toEqual([]);
  });

  test('games are added once, read in pages with their lists, and go with a deleted deck', async () => {
    const db = make();
    for (const id of ['u1', 'u2']) {
      await db.createUser(
        { id, displayName: id, createdAt: T0 },
        { provider: 'google', providerUserId: `sub-${id}` },
      );
    }
    const upload = {
      games: [game('g1', 'deck-a', KEY_A), game('g2', 'deck-a', KEY_B), game('g3', 'precon:p')],
      lists: [list('deck-a', KEY_A), list('deck-a', KEY_B), list('precon:p')],
    };
    await db.addDeckGames('u1', upload);
    await db.addDeckGames('u1', upload);
    await db.addDeckGames('u2', { games: [game('g1', 'deck-a')], lists: [list('deck-a')] });
    expect(await db.countDeckGames('u1')).toEqual({ games: 3, lists: 3 });

    const first = await db.listDeckGames('u1', 0, 1);
    expect(first).toMatchObject({ games: [upload.games[0]], lists: [upload.lists[0]], more: true });
    const rest = await db.listDeckGames('u1', first.cursor, 10);
    expect(rest.games).toEqual(upload.games.slice(1));
    expect(rest.lists).toHaveLength(2);
    expect(rest.more).toBe(false);
    expect(await db.listDeckGames('u1', rest.cursor, 10)).toEqual({
      games: [],
      lists: [],
      cursor: rest.cursor,
      more: false,
    });

    // "Reset to default" of a precon is a tombstone too, and keeps its record.
    await db.putDecks('u1', [
      { id: 'deck-a', name: '', text: '', updatedAt: T0, deleted: true },
      { id: 'precon:p', name: '', text: '', preconId: 'p', updatedAt: T0, deleted: true },
    ]);
    expect((await db.listDeckGames('u1', 0, 10)).games.map((g) => g.id)).toEqual(['g3']);
    expect(await db.countDeckGames('u1')).toEqual({ games: 1, lists: 1 });

    await db.deleteUser('u1');
    expect(await db.countDeckGames('u1')).toEqual({ games: 0, lists: 0 });
    expect(await db.countDeckGames('u2')).toEqual({ games: 1, lists: 1 });
  });

  test('deleting a user removes all of theirs and nothing of another user', async () => {
    const db = make();
    for (const id of ['u1', 'u2']) {
      await db.createUser(
        { id, displayName: id, createdAt: T0 },
        { provider: 'google', providerUserId: `sub-${id}` },
      );
      await db.putDecks(id, [
        { id: 'deck-a', name: 'A', text: '1 X', updatedAt: T0, deleted: false },
      ]);
    }
    await db.createSession(HASH_A, { userId: 'u1', createdAt: T0, expiresAt: T0 + 10 });
    await db.createSession(HASH_B, { userId: 'u2', createdAt: T0, expiresAt: T0 + 10 });
    await db.deleteUser('u1');
    expect(await db.getUser('u1')).toBeNull();
    expect(await db.findIdentity('google', 'sub-u1')).toBeNull();
    expect(await db.findSession(HASH_A)).toBeNull();
    expect(await db.listDecks('u1')).toEqual([]);
    expect(await db.getUser('u2')).not.toBeNull();
    expect(await db.findSession(HASH_B)).not.toBeNull();
    expect(await db.listDecks('u2')).toHaveLength(1);
  });
});

describe('the migrations', () => {
  test('a provider added after 0001 (GitHub) needs no migration of its own', async () => {
    const db = new D1AccountDb(d1Over(new DatabaseSync(':memory:')));
    await db.createUser(
      { id: 'u-github', displayName: 'github', createdAt: T0 },
      { provider: 'github', providerUserId: '1' },
    );
    expect(await db.findIdentity('github', '1')).toBe('u-github');
    expect((await db.getUser('u-github'))?.provider).toBe('github');
  });

  test('0002 keeps the identities 0001 stored', async () => {
    const sqlite = new DatabaseSync(':memory:');
    const dir = new URL('../worker/migrations/', import.meta.url);
    sqlite.exec('PRAGMA foreign_keys = ON');
    sqlite.exec(readFileSync(new URL('0001_accounts.sql', dir), 'utf8'));
    sqlite.exec("INSERT INTO users VALUES ('u1', 'Ada', 1)");
    sqlite.exec("INSERT INTO identities VALUES ('google', 'sub-1', 'u1', 1)");
    sqlite.exec(readFileSync(new URL('0002_any_provider.sql', dir), 'utf8'));
    expect(
      sqlite.prepare('SELECT provider, provider_user_id, user_id FROM identities').all(),
    ).toEqual([{ provider: 'google', provider_user_id: 'sub-1', user_id: 'u1' }]);
  });

  test('the database refuses a deck over the size limit even if the Worker did not', async () => {
    const db = new D1AccountDb(d1Over(new DatabaseSync(':memory:')));
    await db.createUser(
      { id: 'u1', displayName: 'Ada', createdAt: T0 },
      { provider: 'google', providerUserId: 's' },
    );
    await expect(
      db.putDecks('u1', [
        { id: 'deck-a', name: 'A', text: 'x'.repeat(32_769), updatedAt: T0, deleted: false },
      ]),
    ).rejects.toThrow();
    expect(await db.listDecks('u1')).toEqual([]);
  });

  test('the sessions table holds hashes only: a value that is not 64 characters is refused', async () => {
    const db = new D1AccountDb(d1Over(new DatabaseSync(':memory:')));
    await db.createUser(
      { id: 'u1', displayName: 'Ada', createdAt: T0 },
      { provider: 'google', providerUserId: 's' },
    );
    await expect(
      db.createSession('raw-token', { userId: 'u1', createdAt: T0, expiresAt: T0 + 1 }),
    ).rejects.toThrow();
  });
});
