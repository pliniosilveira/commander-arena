/**
 * "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead." (Isengard Unleashed, CR 614.1a, 614.5,
 * 120.3, 616.1, 611.2a): resolving the spell records a replacement effect, a continuous effect until end of turn (CR 514.2) of the state's `continuousEffects`. It is read where damage is
 * settled, in `damage-bonus.ts` (`bonusesFor`), with the increases and doublings of permanents, and is ordered by the affected player with the other effects (`damage-order.ts`).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { GameState } from '../state/types';
import type { SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runMultiplyDamageThisTurn(
  state: GameState,
  node: Extract<Effect, { kind: 'multiplyDamageThisTurn' }>,
  ctx: SelectContext,
): StepOutcome {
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
          kind: 'damageMultiplier',
          controller: ctx.controller,
          sources: node.sources,
          multiplier: node.multiplier,
        },
      },
    ],
  });
}
