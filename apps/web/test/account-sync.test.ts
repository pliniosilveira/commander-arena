// The page's deck sync (src/account/) end to end: two devices, each with its own deck store and cookies, against the Worker's routes
// over an in-memory database. A player who never signs in sends nothing but the one `GET /api/me`. SYNTHETIC decks and names.
import { describe, expect, test } from 'vitest';
import { createAccountApi } from '../src/account/api';
import { AccountSync } from '../src/account/sync';
import { DeletionLog, type LogStorage, SyncedDeckStore } from '../src/account/synced-decks';
import { MemoryDeckStore } from '../src/import';
import { createMemoryKv } from '../src/import/stores';
import type { DeckGame, DeckList } from '../src/records/deck-record';
import { DeckRecords, type KeptGame } from '../src/records/record-store';
import { FakeBrowser, fakeProviders, MemoryAccountDb, testConfig } from './account-fakes';

function memoryStorage(): LogStorage & { readonly map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

function world() {
  let time = Date.UTC(2026, 11, 1);
  const now = () => time;
  const db = new MemoryAccountDb();
  const providers = fakeProviders();
  const config = () => testConfig(db, providers.fetch, now);

  function device() {
    const browser = new FakeBrowser(config);
    const requests: string[] = [];
    const timers: (() => void)[] = [];
    const records = new DeckRecords({
      games: createMemoryKv<KeptGame>(),
      lists: createMemoryKv<DeckList>(),
      state: createMemoryKv<number>(),
    });
    const decks = new SyncedDeckStore(
      new MemoryDeckStore(now),
      new DeletionLog(memoryStorage()),
      now,
      (ids) => records.forget(ids),
    );
    const sync = new AccountSync({
      api: createAccountApi((url, init) => {
        requests.push(`${init?.method ?? 'GET'} ${url}`);
        return browser.fetch(url, init);
      }),
      decks,
      records,
      now,
      navigate: () => undefined,
      setTimer: (run) => timers.push(run),
      clearTimer: () => undefined,
    });
    return {
      browser,
      decks,
      records,
      sync,
      /** A finished game of a deck. */
      play: (id: string, deckId: string, extra: Partial<DeckGame> = {}) =>
        records.add({
          game: {
            id,
            deckId,
            listKey: 'a'.repeat(16),
            playedAt: time,
            outcome: 'lose',
            round: 8,
            reason: 'life',
            seats: 2,
            ...extra,
          },
          list: { deckId, key: extra.listKey ?? 'a'.repeat(16), cards: 'M 1 Synthetic Card' },
        }),
      games: async (deckId: string) => (await records.all()).get(deckId)?.games ?? 0,
      requests,
      /** Runs the waiting upload timers and waits for the syncs they start. */
      async settle() {
        for (const run of timers.splice(0)) run();
        await sync.idle();
      },
      async signIn() {
        await browser.signIn('google');
        await sync.start('signed-in');
      },
      names: async () => (await decks.list()).map((deck) => deck.name).sort(),
    };
  }
  return { db, device, tick: (ms = 1000) => (time += ms) };
}

describe('signed out', () => {
  test('the page asks /api/me once and nothing more, whatever the player does with decks', async () => {
    const { device } = world();
    const a = device();
    await a.sync.start();
    await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.decks.remove((await a.decks.list())[0]?.id ?? '');
    await a.settle();
    await a.sync.syncNow();
    expect(a.requests).toEqual(['GET /api/me']);
    expect(a.sync.view().status.user).toBeNull();
    expect(a.sync.view().status.available).toBe(true);
  });

  test('where accounts do not work (the dev server answers its page), the card stays hidden: not available', async () => {
    const page = async () =>
      new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    const sync = new AccountSync({
      api: createAccountApi(page),
      decks: new SyncedDeckStore(new MemoryDeckStore(() => 1), new DeletionLog(null), () => 1),
      now: () => 1,
      navigate: () => undefined,
    });
    await sync.start('signed-in');
    expect(sync.view()).toMatchObject({ loading: false, notice: null });
    expect(sync.view().status.available).toBe(false);
  });
});

describe('two devices', () => {
  test('signing in uploads the decks already on the device; the other device gets them', async () => {
    const { device, tick } = world();
    const a = device();
    await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    tick();
    await a.decks.saveOverride('some-precon', 'Some Precon', '1 Synthetic Card');
    await a.signIn();
    expect(a.sync.view().sync.kind).toBe('synced');

    const b = device();
    let refreshed = 0;
    b.decks.subscribe(() => {
      refreshed += 1;
    });
    await b.signIn();
    expect(await b.names()).toEqual(['Alpha']);
    expect((await b.decks.overrides()).map((d) => d.preconId)).toEqual(['some-precon']);
    expect(refreshed).toBe(1);
  });

  test('a deck saved or deleted on one device follows on the other', async () => {
    const { device, tick } = world();
    const a = device();
    const b = device();
    await a.signIn();
    await b.signIn();

    tick();
    await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.settle();
    await b.sync.syncNow();
    expect(await b.names()).toEqual(['Alpha']);

    tick();
    await b.decks.remove((await b.decks.list())[0]?.id ?? '');
    await b.settle();
    await a.sync.syncNow();
    expect(await a.names()).toEqual([]);
  });

  test('both devices change the same deck: the later change wins on both', async () => {
    const { device, tick } = world();
    const a = device();
    const b = device();
    await a.signIn();
    await b.signIn();
    await a.decks.save({ name: 'Alpha', text: '1 First' });
    await a.settle();
    await b.sync.syncNow();

    // Offline edits: A first, B later. Both reach the server; B's is the newer.
    tick();
    await a.decks.save({ name: 'Alpha', text: '1 Edited on A' });
    tick();
    await b.decks.save({ name: 'Alpha', text: '1 Edited on B' });
    await b.settle();
    await a.settle();
    await b.sync.syncNow();
    for (const side of [a, b]) {
      expect((await side.decks.list()).map((d) => d.text)).toEqual(['1 Edited on B']);
    }
  });

  test('a deck over the size limit stays on its device and the status says so; the others sync', async () => {
    const { device, tick } = world();
    const a = device();
    await a.decks.save({ name: 'Huge', text: 'x'.repeat(40_000) });
    tick();
    await a.decks.save({ name: 'Normal', text: '1 Synthetic Card' });
    await a.signIn();
    expect(a.sync.view().sync).toMatchObject({ kind: 'synced', skipped: 1 });
    const b = device();
    await b.signIn();
    expect(await b.names()).toEqual(['Normal']);
  });
});

describe('leaving', () => {
  test('a session that ended signs the page out without an error', async () => {
    const { device, db } = world();
    const a = device();
    await a.signIn();
    db.sessions.clear();
    await a.sync.syncNow();
    expect(a.sync.view().status.user).toBeNull();
    expect(a.sync.view().sync.kind).toBe('idle');
  });

  test('sign-out and account deletion keep the decks on the device', async () => {
    const { device, db } = world();
    const a = device();
    await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.signIn();
    await a.sync.signOut();
    expect(a.sync.view()).toMatchObject({ notice: 'signed-out', status: { user: null } });
    expect(await a.names()).toEqual(['Alpha']);

    await a.signIn();
    await a.sync.deleteAccount();
    expect(a.sync.view()).toMatchObject({ notice: 'deleted', status: { user: null } });
    expect(db.users.size).toBe(0);
    expect(db.decks.size).toBe(0);
    expect(await a.names()).toEqual(['Alpha']);
  });
});

describe('the records of the decks', () => {
  test('games played on two devices, one of them before signing in, add up on both', async () => {
    const { device, tick } = world();
    const a = device();
    const deck = await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.play('g1', deck.id);
    await a.signIn();
    const b = device();
    await b.signIn();
    expect(await b.games(deck.id)).toBe(1);

    tick();
    await a.play('g2', deck.id);
    tick();
    await b.play('g3', deck.id, { listKey: 'b'.repeat(16) });
    await a.settle();
    await b.settle();
    await a.sync.syncNow();
    for (const side of [a, b]) {
      const record = (await side.records.all()).get(deck.id);
      expect(record?.games).toBe(3);
      expect(record?.versions.map((v) => [v.number, v.games])).toEqual([
        [2, 1],
        [1, 2],
      ]);
    }
    // Nothing new: nothing is sent.
    a.requests.length = 0;
    await a.sync.syncNow();
    expect(a.requests).toEqual(['GET /api/decks', expect.stringMatching(/^GET \/api\/deck-games/)]);
  });

  test('a renamed deck is the same deck on both devices, with its record', async () => {
    const { device, tick } = world();
    const a = device();
    const deck = await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.play('g1', deck.id);
    await a.signIn();
    const b = device();
    await b.signIn();
    tick();
    await a.decks.save({ id: deck.id, name: 'Omega', text: '1 Synthetic Card' });
    await a.settle();
    await b.sync.syncNow();
    expect((await b.decks.list()).map((d) => [d.id, d.name])).toEqual([[deck.id, 'Omega']]);
    expect(await b.games(deck.id)).toBe(1);
  });

  test('deleting a deck deletes its record everywhere; resetting a precon keeps its record', async () => {
    const { db, device, tick } = world();
    const a = device();
    const deck = await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.decks.saveOverride('p', 'P', '1 Synthetic Card');
    await a.play('g1', deck.id);
    await a.play('g2', 'precon:p');
    await a.signIn();
    const b = device();
    await b.signIn();
    tick();
    await a.decks.remove(deck.id);
    await a.decks.removeOverride('p');
    await b.play('g3', deck.id);
    await a.settle();
    await b.settle();
    await a.sync.syncNow();
    for (const side of [a, b]) {
      expect(await side.games(deck.id)).toBe(0);
      expect(await side.games('precon:p')).toBe(1);
    }
    expect(db.games.map((g) => g.game.id)).toEqual(['g2']);
    expect(db.lists).toHaveLength(1);
  });

  test('signed out or with the account deleted, the record stays here, and the next sign-in sends it whole', async () => {
    const { db, device } = world();
    const a = device();
    await a.play('g1', 'precon:p');
    await a.signIn();
    expect(db.games).toHaveLength(1);
    await a.sync.deleteAccount();
    expect(db.games).toHaveLength(0);
    expect(await a.games('precon:p')).toBe(1);
    await a.signIn();
    expect(db.games).toHaveLength(1);
    expect(await a.games('precon:p')).toBe(1);
  });

  test('when only the records cannot sync, the decks still do and the status says so', async () => {
    const { db, device } = world();
    db.listDeckGames = async () => {
      throw new Error('no such table');
    };
    const a = device();
    await a.decks.save({ name: 'Alpha', text: '1 Synthetic Card' });
    await a.signIn();
    expect(a.sync.view().sync).toMatchObject({
      kind: 'synced',
      recordProblem: 'the account service is not available right now',
    });
    expect([...db.decks.values()][0]?.size).toBe(1);
  });
});
