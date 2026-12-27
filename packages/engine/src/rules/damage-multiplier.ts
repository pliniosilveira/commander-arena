/**
 * "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead." (Isengard Unleashed, CR 614.1a, 614.5,
 * 120.3, 616.1, 611.2a): resolving the spell records a replacement effect, a continuous effect until end of turn (CR 514.2) of the state's `continuousEffects`. It is read where damage is
 * settled, in `damage-bonus.ts` (`bonusesFor`), with the increases and doublings of permanents, and is ordered by the affected player with the other effects (`damage-order.ts`).
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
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

/** "Until your next turn, ... to that player or a permanent that player controls, it deals double that damage instead" (Lightning, Army of One; CR 614.1a, 611.2a). */
export function runMultiplyDamageToPlayer(
  state: GameState,
  node: Extract<Effect, { kind: 'multiplyDamageToPlayer' }>,
  ctx: SelectContext,
  players: readonly SeatId[],
): StepOutcome {
  const [player] = players;
  if (player === undefined) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const taken = state.seats[ctx.controller]?.turnsTaken ?? 0;
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        until: { kind: 'turnStart', seat: ctx.controller, turnsTaken: taken + 1 },
        change: {
          kind: 'damageMultiplier',
          controller: ctx.controller,
          toPlayer: player,
          multiplier: node.multiplier,
        },
      },
    ],
  });
}
