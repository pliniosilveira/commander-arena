/**
 * "Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library
 * until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order." (Collision of Realms; CR 701.24 Shuffle,
 * 701.20a Reveal, 110.2a, 401.4, 401.5, 101.4, 111.7, 903.9b, 608.2c): the `shuffleOwnedRevealUntil` effect, run as instructions.
 *
 * 1. `startShuffleOwnedUntil` moves every permanent each player owns that `what` matches into their libraries together (a token ceases to exist there, CR 111.7; a commander may go to the
 *    command zone instead, CR 903.9b), shuffles each of those libraries, and remembers, for each player, the permanents `ifShuffled` matches as they were on the battlefield.
 * 2. `runShuffledRevealUntil` then, in turn order from the active player (CR 101.4), gives each player at least one of whose remembered permanents really went into a library the
 *    `revealUntil` of their own library, done as themselves.
 */
import type { Effect } from '../ast/types';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { moveInstructions } from './effect-support';
import { apnapOrder, matchesFilter, resolvePlayers, type SelectContext } from './select';
import { recordTogether } from './simultaneous';
import { done, type StepOutcome } from './step-outcome';

type RevealUntil = Extract<Instruction, { kind: 'shuffledRevealUntil' }>;

/** The effect as it starts: the permanents go into their owners' libraries, which are shuffled, and the reveals follow. */
export function startShuffleOwnedUntil(
  state: GameState,
  effect: Extract<Effect, { kind: 'shuffleOwnedRevealUntil' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = apnapOrder(
    state,
    resolvePlayers(state, effect.players, ctx, targets).filter(
      (seat) => !getSeat(state, seat).hasLost,
    ),
  );
  // The filters name permanents of the battlefield, read for their owner ("they own"): the owner is "you" of the filter.
  const owned = seats.map((seat) => ({
    seat,
    ids: state.battlefield.filter((id) => {
      const obj = state.objects[id];
      return (
        obj !== undefined &&
        obj.owner === seat &&
        matchesFilter(
          state,
          obj,
          { ...effect.what, zone: 'battlefield' },
          { ...ctx, controller: seat },
        )
      );
    }),
  }));
  const checks = owned.map(({ seat, ids }) => ({
    seat,
    // CR 400.7: a card that changes zones is a new object, so what was shuffled in is remembered by its card (a nontoken permanent is always a card).
    shuffled: ids.flatMap((id) => {
      const obj = state.objects[id];
      return obj?.card != null &&
        matchesFilter(
          state,
          obj,
          { ...effect.ifShuffled, zone: 'battlefield' },
          { ...ctx, controller: seat },
        )
        ? [obj.card]
        : [];
    }),
  }));
  const moves = recordTogether(
    state,
    moveInstructions(
      owned.flatMap((o) => o.ids),
      'library',
      'top',
    ),
  );
  return done(
    moves.state,
    [],
    [
      ...moves.instructions,
      ...owned.map((o): Instruction => ({ kind: 'shuffle', seat: o.seat })),
      { kind: 'shuffledRevealUntil', checks, filter: effect.reveal },
    ],
  );
}

export function runShuffledRevealUntil(
  state: GameState,
  _res: ResolutionContext,
  ins: RevealUntil,
): StepOutcome {
  // CR 701.24, 903.9b: a permanent counts as shuffled into the library only if its card is in its owner's library now (a commander that went to the command zone is not).
  const reveals = ins.checks.filter(({ seat, shuffled }) =>
    getSeat(state, seat).library.some((id) => {
      const card = state.objects[id]?.card;
      return card != null && shuffled.includes(card);
    }),
  );
  return done(
    state,
    [],
    reveals.map(
      ({ seat }): Instruction => ({
        kind: 'effect',
        effect: { kind: 'revealUntil', filter: ins.filter, put: 'battlefield' },
        as: seat,
      }),
    ),
  );
}
