/**
 * "Exile two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the
 * battlefield, then shuffles the rest into their library." (Divergent Transformations; CR 701.13 Exile, 701.20a Reveal, 701.24 Shuffle, 110.2a, 101.4, 608.2b, 608.2c): the
 * `exileThenControllersRevealUntil` effect. The permanents are exiled together; then the controllers they had, in turn order from the active player, each replace all of theirs, one
 * after the other (rulings of 2016-11-08): a `revealUntil` they do themselves, then a shuffle of their library, for each.
 */
import type { Effect } from '../ast/types';
import type { ChosenTarget, GameState, Instruction } from '../state/types';
import { controllerOf } from './control';
import { apnapOrder, resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function startExileThenReveal(
  state: GameState,
  effect: Extract<Effect, { kind: 'exileThenControllersRevealUntil' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // CR 608.2b: only what is still there is exiled, so only those controllers replace anything; who controlled it is read before it leaves.
  const controllers = resolveObjects(state, effect.objects, ctx, targets).flatMap((id) => {
    const obj = state.objects[id];
    return obj === undefined ? [] : [controllerOf(state, obj)];
  });
  if (controllers.length === 0) return done(state);
  const reveals = apnapOrder(state, [...new Set(controllers)]).flatMap((seat) =>
    controllers
      .filter((c) => c === seat)
      .flatMap((): Instruction[] => [
        {
          kind: 'effect',
          effect: { kind: 'revealUntil', filter: effect.reveal, put: 'battlefield', rest: 'stay' },
          as: seat,
        },
        { kind: 'shuffle', seat },
      ]),
  );
  return done(
    state,
    [],
    [{ kind: 'effect', effect: { kind: 'exile', objects: effect.objects } }, ...reveals],
  );
}
