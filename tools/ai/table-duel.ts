// Two agents compared at a table of three to six seats (issue 624): what `benchmark.ts --seats` and `tune.ts --seats` play. The table harness
// (`playTable`) plays one seed once for each rotation of the agents, with a precon for each seat (`tableSets`), so every agent sits in every seat
// on the same shuffles.
//
// THE SCORE of an agent in one game, from the places the seats finished in (1 is the winner, the first out of four is 4, every survivor of a
// game without a winner shares 1): `0.5 + (mean place of its rivals - its place) / seats`, against all the other seats, in [0, 1]. A win
// scores 1, the first out 0, and two seats give the duel's 1 for a win, 0 for a loss and 1/2 for a game without a winner. Over the rotations
// of one seed, an agent scores exactly 1/2 against copies of itself (the places it takes are the places its rivals take), so only the games
// where a decision differs move it.

import type { AgentFactory, TableGame } from '@commander-arena/ai';
import type { DeckConfig } from '@commander-arena/engine';
import type { GameOutcome } from './benchmark-stats.ts';

/** The place agent `k` finished in: agent `k` sat in seat `(k + rotation) % seats`. */
export function placeOf(game: TableGame, k: number, seats: number): number {
  return game.places[(k + game.rotation) % seats] ?? 1;
}

/** The score of agent `k` against the agents `rivals` in one game (see the header). */
export function relativeScore(
  game: TableGame,
  k: number,
  rivals: readonly number[],
  seats: number,
): number {
  if (rivals.length === 0) return 0.5;
  const mine = placeOf(game, k, seats);
  const theirs = rivals.reduce((sum, r) => sum + placeOf(game, r, seats), 0) / rivals.length;
  return Math.min(1, Math.max(0, 0.5 + (theirs - mine) / seats));
}

/** Every agent index of a table but `k`. */
export const othersOf = (k: number, seats: number): number[] =>
  Array.from({ length: seats }, (_, i) => i).filter((i) => i !== k);

/** The outcome of one game for agent `k`: a win, a loss when another agent won, else a draw or a game without a result. */
export function outcomeOf(game: TableGame, k: number): GameOutcome {
  if (game.winner === k) return 'win';
  if (game.winner !== null) return 'loss';
  return game.drew ? 'draw' : 'unfinished';
}

/** One seed at a table: `agents` in seat order of the first rotation, `decks` one per seat, every rotation played. */
export async function playSeed(options: {
  readonly agents: readonly AgentFactory[];
  readonly decks: readonly DeckConfig[];
  readonly seed: number;
  readonly limits: { readonly maxTurns: number; readonly maxActions: number };
}): Promise<readonly TableGame[]> {
  const { playTable } = await import('@commander-arena/ai');
  const result = await playTable({
    agents: options.agents,
    decks: [options.decks],
    games: options.agents.length,
    baseSeed: options.seed,
    limits: options.limits,
  });
  return result.log;
}

/**
 * The scores of agent `a` against agent `b` in the games of one seed, each in [0, 1]: with two seats the two games of `playMatch` with the
 * seats swapped (1 for a win of `a`, 0 for a win of `b`, 1/2 otherwise); at a table `a`, `b` and `fill` in the other seats, every rotation, and
 * `0.5 + (score of a - score of b) / 2`, each against all the other seats (`relativeScore`).
 */
export async function pairScores(options: {
  readonly a: AgentFactory;
  readonly b: AgentFactory;
  readonly fill: AgentFactory;
  readonly seats: number;
  /** One deck for both seats of a duel; one per seat at a table. */
  readonly decks: DeckConfig | readonly DeckConfig[];
  readonly seed: number;
  readonly limits: { readonly maxTurns: number; readonly maxActions: number };
}): Promise<number[]> {
  const { seats } = options;
  if (seats === 2) {
    const { playMatch } = await import('@commander-arena/ai');
    const result = await playMatch({
      a: options.a,
      b: options.b,
      decks: [options.decks as DeckConfig],
      games: 2,
      baseSeed: options.seed,
      limits: options.limits,
    });
    return result.log.map((g) => (g.winner === 'a' ? 1 : g.winner === 'b' ? 0 : 0.5));
  }
  const log = await playSeed({
    agents: [options.a, options.b, ...Array.from({ length: seats - 2 }, () => options.fill)],
    decks: options.decks as readonly DeckConfig[],
    seed: options.seed,
    limits: options.limits,
  });
  return log.map(
    (g) =>
      0.5 +
      (relativeScore(g, 0, othersOf(0, seats), seats) -
        relativeScore(g, 1, othersOf(1, seats), seats)) /
        2,
  );
}
