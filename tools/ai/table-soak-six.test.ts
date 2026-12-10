// The soak for 6 seats on the real precons (issue 753, step 5): the largest table the engine takes (SPEC section 2). It protects what
// only a full table uses: five defending players, leaving the game (CR 800.4a) several times in one game, APNAP around six seats.
// A file of its own, apart from the 3 and 4 seat soak (`table-soak.test.ts`), so the nightly shards can place the two apart. Each seat
// keeps its own precon (`tableSets`); casual and greedy agents alternate (two kinds, so the six rotations of a seed are six different
// games; the heuristic agent takes about two minutes a six-seat game on a laptop, too slow for a nightly shard). The default logical
// clock keeps the result independent of the machine.
// Skipped in the pull request tier like the other soaks; `pnpm test` and the nightly `Full` workflow run it.
import { AGENT_FACTORIES, playTable } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { newLostSeatCounters, watchedFactory } from './lost-seat-counters.ts';
import { loadPreconDecks, tableSets } from './precons.ts';

// CI runs games 4 to 5 times slower than a laptop.
const TIMEOUT_MS = 1_800_000;
const soakDescribe = process.env.TEST_TIER === 'pr' ? describe.skip : describe;
const SEATS = 6;
const GAMES = 12; // two seeds, six rotations each: about two minutes on a laptop
const LIMITS = { maxTurns: 600, maxActions: 60_000 };

soakDescribe('the 6 seat precon soak', () => {
  test(
    '6 seats: every game finishes with no fallback, no rejected action and nothing left under a seat that left',
    async () => {
      const { decks } = await loadPreconDecks();
      const counters = newLostSeatCounters();
      const kinds = [AGENT_FACTORIES.casual, AGENT_FACTORIES.greedy];
      const agents = Array.from({ length: SEATS }, (_, k) =>
        watchedFactory(kinds[k % kinds.length] ?? AGENT_FACTORIES.casual, counters),
      );
      const result = await playTable({
        agents,
        decks: tableSets(decks, SEATS),
        games: GAMES,
        baseSeed: 1,
        limits: LIMITS,
      });
      expect(result.games).toBe(GAMES);
      expect(result.unfinished, JSON.stringify(result.log.filter((g) => g.end !== 'result'))).toBe(
        0,
      );
      expect(result.fallbacks).toBe(0);
      expect(result.rejectedActions).toBe(0);
      expect(result.wins.reduce((a, b) => a + b, 0) + result.draws).toBe(GAMES);
      // CR 800.4j: the active seat that left stays the active seat until its turn ends (a known limit, docs/ROADMAP.md).
      const { activeSeatLost: _known, ...mustBeZero } = counters;
      expect(mustBeZero).toEqual({
        permanentsOfLostPlayer: 0,
        lostSeatAsked: 0,
        stackOfLostPlayer: 0,
      });
    },
    TIMEOUT_MS,
  );
});
