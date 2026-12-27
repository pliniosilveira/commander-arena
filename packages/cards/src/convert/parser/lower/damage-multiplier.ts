/** Lowering of "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead." (Isengard Unleashed, CR 614.1a). */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const MULTIPLY_DAMAGE_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'multiplyDamageThisTurn',
  id: 'lower.multiply-damage-this-turn',
  needs: ['effect:multiplyDamageThisTurn', 'duration:untilEndOfTurn'],
  lower(clause) {
    const factor = clause.args.multiplier;
    if (factor?.kind !== 'number' || !Number.isInteger(factor.value) || factor.value < 2) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'multiplyDamageThisTurn',
          sources: { controller: 'you' },
          multiplier: factor.value,
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Until your next turn, ... to that player or a permanent that player controls, it deals double that damage instead" (Lightning, Army of One): the player of the trigger. */
export const MULTIPLY_DAMAGE_TO_PLAYER: Lowering<IrClause, Effects> = {
  head: 'multiplyDamageToPlayer',
  id: 'lower.multiply-damage-to-player',
  needs: ['effect:multiplyDamageToPlayer', 'selector:triggerPlayer'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'multiplyDamageToPlayer',
        player: { kind: 'triggerPlayer' },
        multiplier: 2,
        duration: 'untilYourNextTurn',
      },
    ],
    rule: clause.rule,
  }),
};

export const DAMAGE_MULTIPLIER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  MULTIPLY_DAMAGE_THIS_TURN,
  MULTIPLY_DAMAGE_TO_PLAYER,
];
