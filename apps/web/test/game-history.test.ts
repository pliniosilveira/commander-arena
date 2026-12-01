/**
 * The local game history: the store hands every finished game to the history, which keeps it compressed and capped, and "Submit my
 * games" builds one file and a GitHub issue address. The hidden test decks are fixtures; the games of the cap tests are SYNTHETIC.
 */
import { gunzipSync } from 'node:zlib';
import {
  type GameRecord,
  HISTORY_FILE_NAME,
  type HistoryGame,
  parseHistoryFileText,
} from '@commander-arena/cards';
import type { GameResult } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  createMemoryHistoryBackend,
  GameHistory,
  type HistoryBackend,
  historyGameOf,
} from '../src/game/game-history';
import { createIdbHistoryBackend } from '../src/game/history-idb';
import {
  HISTORY_LABELS,
  HISTORY_LOCAL_NOTE,
  HISTORY_PUBLIC_WARNING,
  historyIssue,
  historySizeText,
} from '../src/game/history-issue';
import { GameHost } from '../src/game/host';
import { ISSUES_NEW_URL, MAX_ISSUE_URL_LENGTH } from '../src/import/deck-issue';
import { createAppStore } from '../src/store';

const version = { commit: 'abc1234', date: '2026-11-20', engine: 5, parser: 6 };
const options = { seed: 11, humanDeck: 'swamp-forest', aiDeck: 'white-knights' };

const record = (seed: number, actions = 1): GameRecord => ({
  seed,
  freeMulligan: true,
  ai: 'normal',
  decks: [
    { name: 'a', hidden: 'swamp-forest' },
    { name: 'b', hidden: 'white-knights' },
  ],
  emblems: [],
  actions: Array.from({ length: actions }, () => ({ seat: 0, action: { kind: 'pass' } })),
});
const game = (seed: number, actions = 1): HistoryGame =>
  historyGameOf(record(seed, actions), version, { kind: 'win', winner: 1 }, 3);

async function seeds(history: GameHistory): Promise<number[]> {
  return (await history.games()).map((g) => g.seed);
}

describe('the store', () => {
  test('hands a finished game to the history once, with its replay and its end', async () => {
    const ended: { record: GameRecord; result: GameResult; turns: number }[] = [];
    const store = createAppStore({
      client: new GameHost({ clock: () => 0 }),
      onGameEnd: (r, result, turns) => ended.push({ record: r, result, turns }),
    });
    await store.getState().startGame(options);
    await store.getState().act({ kind: 'keepHand' });
    expect(ended).toEqual([]);
    await store.getState().act({ kind: 'concede' });
    await new Promise((r) => setTimeout(r, 0));
    expect(ended).toHaveLength(1);
    const [only] = ended;
    expect(only?.result).toEqual({ kind: 'win', winner: 1 });
    expect(only?.record.actions.at(-1)).toEqual({ seat: 0, action: { kind: 'concede' } });
    expect(only?.record.decks).toEqual([
      { name: 'swamp-forest', hidden: 'swamp-forest' },
      { name: 'white-knights', hidden: 'white-knights' },
    ]);
  });
});

describe('the history', () => {
  test('keeps games compressed and gives them back, oldest first', async () => {
    const history = new GameHistory(createMemoryHistoryBackend());
    await history.save(game(1, 50));
    await history.save(game(2));
    expect(await seeds(history)).toEqual([1, 2]);
    const summary = await history.summary();
    expect(summary.games).toBe(2);
    // Fifty identical actions compress to far less than their JSON.
    expect(summary.bytes).toBeLessThan(JSON.stringify(game(1, 50)).length);
    expect((await history.games())[0]).toEqual(game(1, 50));
  });

  test('drops the oldest games past the game cap', async () => {
    const history = new GameHistory(createMemoryHistoryBackend(), undefined, {
      games: 3,
      bytes: 1e9,
    });
    for (const seed of [1, 2, 3, 4, 5]) await history.save(game(seed));
    expect(await seeds(history)).toEqual([3, 4, 5]);
  });

  test('drops the oldest games past the size cap, but keeps the game just played', async () => {
    const history = new GameHistory(createMemoryHistoryBackend(), undefined, {
      games: 100,
      bytes: 1,
    });
    await history.save(game(1));
    await history.save(game(2));
    expect(await seeds(history)).toEqual([2]);
  });

  test('the file holds every game, and a damaged entry is left out', async () => {
    const backend = createMemoryHistoryBackend();
    const history = new GameHistory(backend);
    await history.save(game(1));
    await backend.add(new Uint8Array([1, 2, 3]));
    await history.save(game(2));
    const file = await history.file();
    expect(file.games).toBe(2);
    const parsed = parseHistoryFileText(gunzipSync(file.bytes).toString('utf8'));
    expect(parsed).toEqual([
      { ok: true, game: game(1) },
      { ok: true, game: game(2) },
    ]);
  });

  test('clear deletes every game', async () => {
    const history = new GameHistory(createMemoryHistoryBackend());
    await history.save(game(1));
    await history.clear();
    expect(await history.summary()).toEqual({ games: 0, bytes: 0 });
  });

  test('without IndexedDB the games of the session are kept in memory', async () => {
    const backends: HistoryBackend[] = [createIdbHistoryBackend(null)];
    const broken = {
      open: () => {
        throw new Error('blocked');
      },
    } as unknown as IDBFactory;
    backends.push(createIdbHistoryBackend(broken));
    for (const backend of backends) {
      const history = new GameHistory(backend);
      await history.save(game(7));
      expect(await seeds(history)).toEqual([7]);
    }
  });
});

describe('Share my games', () => {
  test('opens a labelled new issue that says to attach the downloaded file', () => {
    const issue = historyIssue(12, version);
    expect(issue.url.startsWith(`${ISSUES_NEW_URL}?`)).toBe(true);
    expect(issue.url.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
    const params = new URL(issue.url).searchParams;
    expect(params.get('labels')).toBe(HISTORY_LABELS.join(','));
    expect(params.get('title')).toBe('My games (12 games)');
    expect(params.get('body')).toContain(HISTORY_FILE_NAME);
    expect(params.get('body')).toContain('Build abc1234 (2026-11-20) · Engine 5 · Card parser 6');
    expect(historyIssue(1, version).title).toBe('My games (1 game)');
  });

  test('the page says plainly what becomes public, that GitHub needs an account, and where games are kept', () => {
    expect(HISTORY_PUBLIC_WARNING).toMatch(/public on GitHub/);
    expect(HISTORY_PUBLIC_WARNING).toMatch(/decklist/);
    expect(HISTORY_PUBLIC_WARNING).toMatch(/GitHub account/);
    expect(HISTORY_LOCAL_NOTE).toMatch(/this device only/);
  });

  test('the size reads in KB or MB', () => {
    expect(historySizeText(0, 0)).toBe('No games kept yet.');
    expect(historySizeText(1, 10)).toBe('1 game kept (1 KB).');
    expect(historySizeText(3, 120 * 1024)).toBe('3 games kept (120 KB).');
    expect(historySizeText(200, 9.5 * 1024 * 1024)).toBe('200 games kept (9.5 MB).');
  });
});
