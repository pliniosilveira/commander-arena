// The real precons as AI test decks (M7d, D-164). The soak plays the HeuristicAgent, at both levels, on
// the five committed precon snapshots, which the arena decks (24 cards) never exercised. It lives in tools/
// because the AI package may not read the web app's snapshots. Games are long (about 100 cards, 25 to 40
// turns), so a run plays 8 games, not the 20 of the convention (D-126); the 100-game and 200-game runs
// are `node tools/ai/arena.ts --precons` (docs/progress/M7.md).
import { AGENT_FACTORIES, MATCH_LIMITS, playMatch } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { crossPairs, loadPreconDecks, mirrorPairs, readSnapshots, tableSets } from './precons.ts';

const GAMES = 8;
const TIMEOUT_MS = 600_000;
// The shared load grows with every precon (127 s for 133 decks on a busy CI shard): leave room.
const LOAD_TIMEOUT_MS = 300_000;
const soakDescribe = process.env.TEST_TIER === 'pr' ? describe.skip : describe;
// Loading the precons through the web pipeline takes about 40 seconds on CI: the tests share one load.
let loading: ReturnType<typeof loadPreconDecks> | undefined;
const loadOnce = () => {
  loading ??= loadPreconDecks();
  return loading;
};

describe('the precon decks of the AI tools', () => {
  test(
    'every committed snapshot becomes a 100-card engine deck through the web pipeline',
    async () => {
      const { snapshots } = readSnapshots();
      expect(snapshots.length).toBeGreaterThanOrEqual(2);
      const loaded = await loadOnce();
      // A precon the web app would refuse would be listed here with its reason.
      expect(loaded.problems).toEqual([]);
      expect(loaded.decks.map((d) => d.id)).toEqual(snapshots.map((s) => s.id));
      for (const entry of loaded.decks) {
        expect(entry.deck.cards, entry.id).toHaveLength(100);
        expect(entry.deck.commanders.length, entry.id).toBeGreaterThanOrEqual(1);
        for (const card of entry.deck.cards)
          expect(card.support, `${entry.id}: ${card.name}`).toBe('supported');
      }
    },
    LOAD_TIMEOUT_MS,
  );

  test(
    'mirror pairs are one deck each; cross pairs are every ordered pair of two different decks',
    async () => {
      const { decks } = await loadOnce();
      expect(mirrorPairs(decks)).toHaveLength(decks.length);
      const cross = crossPairs(decks);
      expect(cross).toHaveLength(decks.length * (decks.length - 1));
      for (const [x, y] of cross) expect(x).not.toBe(y);
    },
    LOAD_TIMEOUT_MS,
  );

  test(
    'table sets give each seat its own precon, every precon starts one set, and too few precons are refused',
    async () => {
      const { decks } = await loadOnce();
      for (const seats of [3, 4]) {
        const sets = tableSets(decks, seats);
        expect(sets).toHaveLength(decks.length);
        for (const [i, set] of sets.entries()) {
          expect(set).toHaveLength(seats);
          expect(new Set(set).size).toBe(seats);
          expect(set[0]).toBe(decks[i]?.deck);
        }
      }
      expect(() => tableSets(decks.slice(0, 2), 3)).toThrow(/needs 3 precons/);
    },
    LOAD_TIMEOUT_MS,
  );
});

soakDescribe('the HeuristicAgent on the real precons soak', () => {
  test(
    'plays whole games between two precons with no fallback, no rejected action and a result',
    async () => {
      const { decks } = await loadOnce();
      const result = await playMatch({
        a: AGENT_FACTORIES.heuristic,
        b: AGENT_FACTORIES.casual,
        decks: crossPairs(decks),
        games: GAMES,
        baseSeed: 1,
        limits: MATCH_LIMITS,
      });
      expect(result.games).toBe(GAMES);
      expect(result.unfinished, JSON.stringify(result.log.filter((g) => g.end !== 'result'))).toBe(
        0,
      );
      expect(result.fallbacks).toBe(0);
      expect(result.rejectedActions).toBe(0);
      expect(result.wins.a + result.wins.b + result.draws).toBe(GAMES);
    },
    TIMEOUT_MS,
  );
});
