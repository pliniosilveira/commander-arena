/** The record of a deck (issue 1222): its card lists, what a finished game adds, and the numbers made of them. SYNTHETIC lists. */
import { RandomLegalAgent } from '@commander-arena/ai';
import type { Action } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { NewGameOptions, Snapshot } from '../src/game/protocol';
import { createMemoryKv } from '../src/import/stores';
import { cardChanges, playedList } from '../src/records/deck-list';
import {
  type DeckGame,
  type DeckList,
  gameOf,
  ownDeckOf,
  recordOf,
} from '../src/records/deck-record';
import { DeckRecords, type KeptGame } from '../src/records/record-store';
import { GameRecorder } from '../src/records/recorder';
import { recordLine, recordRows } from '../src/ui/import/record-words';
import { chooseAction } from './bot';

/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;
const T0 = Date.UTC(2026, 11, 1);
const DAY = 86_400_000;

const LIST = 'Commander\n1 SYNTHETIC Boss\n\nDeck\n1 Sol Ring\n60 Plains';

describe('the cards of a list', () => {
  test('the layout, the order, the case and the printings of a list do not change its key; its cards do', () => {
    const { key } = playedList(LIST);
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    const same =
      'Commander\n1 synthetic boss\n\nDeck\n30 Plains\n1 Sol Ring (C21) 263\n30 Plains (UST) 212';
    expect(playedList(same).key).toBe(key);
    expect(playedList(`${LIST}\n\nSideboard\n1 Mind Stone`).key).toBe(key);
    expect(playedList(LIST.replace('60', '59')).key).not.toBe(key);
    expect(playedList(LIST.replace('Sol Ring', 'Mind Stone')).key).not.toBe(key);
  });

  test('what changed between two lists', () => {
    const next = LIST.replace('Sol Ring', 'Mind Stone').replace('60', '62');
    expect(cardChanges(playedList(LIST).cards, playedList(next).cards)).toEqual({
      added: [
        { name: 'Mind Stone', count: 1 },
        { name: 'Plains', count: 2 },
      ],
      removed: [{ name: 'Sol Ring', count: 1 }],
    });
  });
});

const played = (day: number, listKey: string, extra: Partial<DeckGame> = {}): DeckGame => ({
  id: `g${day}`,
  deckId: 'deck-a',
  listKey,
  playedAt: T0 + day * DAY,
  outcome: 'lose',
  round: 8,
  reason: 'life',
  seats: 2,
  ...extra,
});

describe('the numbers', () => {
  const lists = new Map([
    ['one', 'M 1 Sol Ring'],
    ['two', 'M 1 Mind Stone'],
  ]);
  const record = recordOf(
    [
      played(5, 'one', { reason: 'concede', round: 5 }),
      played(1, 'one'),
      played(3, 'two', { outcome: 'win', reason: null, round: 12 }),
      played(4, 'two'),
      played(2, 'one', { outcome: 'draw', reason: null, round: 9 }),
    ],
    lists,
  );

  test('the whole deck', () => {
    expect(record).toMatchObject({
      games: 5,
      wins: 1,
      draws: 1,
      averageTurn: 8.4,
      commonLoss: { reason: 'life', times: 2, losses: 3 },
    });
    expect(record && recordLine(record)).toBe('5 games, 1 win (20%)');
    expect(record && recordRows(record).at(-1)?.text).toBe('Reduced to 0 life (2 of 3 losses)');
  });

  test('versions are numbered by first play, and an old list played again is its old version', () => {
    expect(record?.versions.map((v) => [v.number, v.games])).toEqual([
      [2, 2],
      [1, 3],
    ]);
    expect(record?.versions[0]).toMatchObject({
      added: [{ name: 'Mind Stone', count: 1 }],
      removed: [{ name: 'Sol Ring', count: 1 }],
    });
    expect(record?.versions[1]).toMatchObject({
      added: [],
      firstPlayed: T0 + DAY,
      lastPlayed: T0 + 5 * DAY,
    });
  });

  test('no games, no record; no losses, no way of losing', () => {
    expect(recordOf([], lists)).toBeNull();
    const won = recordOf([played(1, 'one', { outcome: 'win', reason: null })], lists);
    expect(won?.commonLoss).toBeNull();
  });
});

describe('whose deck it is', () => {
  const options = (extra: Partial<NewGameOptions>): NewGameOptions => ({
    seed: 1,
    humanDeck: 'saved:deck-a',
    aiDeck: 'x',
    replayDecks: [{ name: 'A', decklist: LIST }],
    ...extra,
  });
  const isPrecon = (id: string) => id === 'zombies';

  test('a saved deck, a precon, a guest’s own pick; nothing for any other', () => {
    expect(ownDeckOf(options({}), isPrecon)?.deckId).toBe('deck-a');
    expect(ownDeckOf(options({ humanDeck: 'zombies' }), isPrecon)?.deckId).toBe('precon:zombies');
    expect(ownDeckOf(options({ humanDeck: 'white-knights' }), isPrecon)).toBeNull();
    const guest = options({
      humanDeck: 'A',
      replayDecks: [{ name: 'A' }],
      ownDeck: { pick: 'saved:deck-g', decklist: LIST },
    });
    expect(ownDeckOf(guest, isPrecon)).toEqual({ deckId: 'deck-g', decklist: LIST });
  });
});

const DECK = { deckId: 'deck-a', decklist: LIST };

/** Plays until `stop` says so, then concedes; null plays to the end. */
async function gameUntil(stop: ((snap: Snapshot) => boolean) | null, seats = 2) {
  const host = new GameHost({
    clock: () => 0,
    makeAgent: (seed) => new RandomLegalAgent({ seed }),
  });
  let { snapshot: snap } = await host.newGame({
    seed: 7,
    humanDeck: 'white-knights',
    aiDeck: 'swamp-forest',
    opponents: Array.from({ length: seats - 1 }, () => ({ deck: 'swamp-forest' })),
  });
  while (snap.view.result === null) {
    const { pending } = snap.view;
    if (pending === null) throw new Error('nobody is asked');
    const action: Action = stop?.(snap) ? { kind: 'concede' } : chooseAction(snap.view, pending);
    snap = await host.act(action);
  }
  return { host, snap };
}

describe('what a finished game adds', () => {
  test(
    'a game played to its end: the outcome, the turn and the reason',
    async () => {
      const { snap } = await gameUntil(null);
      const kept = gameOf(snap, DECK, 'g1', T0);
      const won = snap.view.result?.kind === 'win' && snap.view.result.winner === 0;
      expect(kept?.game).toMatchObject({
        outcome: won ? 'win' : 'lose',
        round: snap.recap?.turns.at(-1)?.round,
        seats: 2,
      });
      expect(kept?.game.reason === null).toBe(won);
      expect(kept?.list).toEqual({ deckId: 'deck-a', ...playedList(LIST) });
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'conceding counts from the player’s fourth turn on',
    async () => {
      const from = (turn: number) => (s: Snapshot) =>
        s.view.activeSeat === 0 && s.view.turn >= turn * 2 - 1;
      const early = await gameUntil(from(3));
      expect(gameOf(early.snap, DECK, 'g1', T0)).toBeNull();
      const late = await gameUntil(from(4));
      expect(gameOf(late.snap, DECK, 'g1', T0)?.game).toMatchObject({
        outcome: 'lose',
        reason: 'concede',
        round: 4,
      });
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a game the AI players finish stays the loss it was, at the turn the player went out',
    async () => {
      const { host, snap } = await gameUntil((s) => s.view.turn >= 13, 3);
      const kept = gameOf(snap, DECK, 'g1', T0);
      expect(kept?.game.outcome).toBe('lose');
      let end = snap;
      while (end.playOn !== 'finished') end = await host.playOn();
      expect(end.view.turn).toBeGreaterThan(snap.view.turn);
      expect(gameOf(end, DECK, 'g1', T0)).toEqual(kept);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a table’s game shown again after a reload is one game; two games of the menu are two',
    async () => {
      const { host, snap } = await gameUntil((s) => s.view.turn >= 13, 3);
      let end = snap;
      while (end.playOn !== 'finished') end = await host.playOn();
      const records = memoryRecords();
      const recorder = () =>
        new GameRecorder(
          records,
          () => false,
          () => T0,
        );
      const options: NewGameOptions = {
        seed: 7,
        humanDeck: 'saved:deck-a',
        aiDeck: 'x',
        replayDecks: [{ name: 'A', decklist: LIST }],
      };
      const table = { ...options, seatLabels: ['Ada', 'Bob', 'Cy'] };
      await recorder().ended(table, snap);
      await recorder().ended({ ...table }, end);
      expect((await records.all()).get('deck-a')?.games).toBe(1);

      const menu = recorder();
      await menu.ended(options, snap);
      // The last move taken back and played again.
      await menu.ended(options, snap);
      expect((await records.all()).get('deck-a')?.games).toBe(2);
      await menu.ended({ ...options }, snap);
      expect((await records.all()).get('deck-a')?.games).toBe(3);
    },
    GAME_TIMEOUT_MS,
  );
});

function memoryRecords(): DeckRecords {
  return new DeckRecords({
    games: createMemoryKv<KeptGame>(),
    lists: createMemoryKv<DeckList>(),
    state: createMemoryKv<number>(),
  });
}
