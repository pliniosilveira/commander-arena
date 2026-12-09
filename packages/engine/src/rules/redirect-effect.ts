/**
 * "All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead (if it's still on the battlefield)." (Gideon's Sacrifice, CR 614.9,
 * 614.5, 616.1): resolving the spell records a redirection effect, a continuous effect until end of turn (CR 514.2) of the state's `continuousEffects`. It is read where damage is settled,
 * in `damage-redirect.ts` (`redirectsFor`), with the redirections of creatures that have the ability, and is ordered by the affected player with the other effects (`damage-order.ts`).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, GameState } from '../state/types';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runRedirectDamageTo(
  state: GameState,
  node: Extract<Effect, { kind: 'redirectDamageTo' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // Nothing was chosen (the controller controls no creature or planeswalker), or the permanent is gone: the effect has nothing to redirect to and is not made (CR 614.9).
  const [target] = resolveObjects(state, node.to, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  if (target === undefined) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        until: 'endOfTurn',
        change: {
          kind: 'redirectDamage',
          controller: ctx.controller,
          target,
          ...(node.permanents === undefined ? {} : { permanents: node.permanents }),
        },
      },
    ],
  });
}
