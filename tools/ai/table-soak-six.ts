// The soak for 6 seats on the real precons (issue 753, step 5): the largest table the engine takes (SPEC section 2). It protects what
// only a full table uses: five defending players, leaving the game (CR 800.4a) several times in one game, APNAP around six seats.
// Each of the two seeds is a test file of its own (`table-soak-six-1.test.ts`, `-2`), apart from the 3 and 4 seat soak (`table-soak.test.ts`):
// vitest runs files at the same time but the games of one file one by one, and both seeds in one file held a nightly shard past its limit. Each seat
// keeps its own precon (`tableSets`); casual agents with two different seeds alternate (two kinds, so the six rotations of a seed are six different
// games; the heuristic agent takes about two minutes a six-seat game on a laptop, too slow for a nightly shard). The default logical
// clock keeps the result independent of the machine.
// Skipped in the pull request tier like the other soaks; `pnpm test` and the nightly `Full` workflow run it.
import { AGENT_FACTORIES, type AgentFactory, playTable } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { newLostSeatCounters, watchedFactory } from './lost-seat-counters.ts';
import { loadPreconDecks, tableSets } from './precons.ts';

// CI runs games 4 to 5 times slower than a laptop.
const TIMEOUT_MS = 1_800_000;
const soakDescribe = process.env.TEST_TIER === 'pr' ? describe.skip : describe;
const SEATS = 6;
const GAMES = 6; // one seed, six rotations: two to four minutes on a laptop
const LIMITS = { maxTurns: 600, maxActions: 60_000 };

/** The soak of one seed (1 or 2); each seed plays the next set of precons, as consecutive seeds of one `playTable` do. */
export function soakSixSeats(seed: number): void {
  soakDescribe(`the 6 seat precon soak, seed ${seed}`, () => {
    test(
      '6 seats: every game finishes with no fallback, no rejected action and nothing left under a seat that left',
      async () => {
        const { decks } = await loadPreconDecks();
        const counters = newLostSeatCounters();
        const second: AgentFactory = {
          label: 'casual-b',
          create: (s) => AGENT_FACTORIES.casual.create(s + 1000),
        };
        const kinds = [AGENT_FACTORIES.casual, second];
        const agents = Array.from({ length: SEATS }, (_, k) =>
          watchedFactory(kinds[k % kinds.length] ?? AGENT_FACTORIES.casual, counters),
        );
        const result = await playTable({
          agents,
          decks: tableSets(decks, SEATS).slice(seed - 1),
          games: GAMES,
          baseSeed: seed,
          limits: LIMITS,
        });
        expect(result.games).toBe(GAMES);
        expect(
          result.unfinished,
          JSON.stringify(result.log.filter((g) => g.end !== 'result')),
        ).toBe(0);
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
}
