// The page's deck sync (src/account/) end to end: two devices, each with its own deck store and cookies, against the Worker's routes
// over an in-memory database. A player who never signs in sends nothing but the one `GET /api/me`. SYNTHETIC decks and names.
import { describe, expect, test } from 'vitest';
import { createAccountApi } from '../src/account/api';
import { AccountSync } from '../src/account/sync';
import { DeletionLog, type LogStorage, SyncedDeckStore } from '../src/account/synced-decks';
import { MemoryDeckStore } from '../src/import';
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
    const decks = new SyncedDeckStore(
      new MemoryDeckStore(now),
      new DeletionLog(memoryStorage()),
      now,
    );
    const sync = new AccountSync({
      api: createAccountApi((url, init) => {
        requests.push(`${init?.method ?? 'GET'} ${url}`);
        return browser.fetch(url, init);
      }),
      decks,
      now,
      navigate: () => undefined,
      setTimer: (run) => timers.push(run),
      clearTimer: () => undefined,
    });
    return {
      browser,
      decks,
      sync,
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
