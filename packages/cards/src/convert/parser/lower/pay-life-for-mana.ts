/**
 * Lowering of "For each {B} in a cost, you may pay 2 life rather than pay that mana." (K'rrik, Son of Yawgmoth; CR 107.4f, 118.3): the engine's `payLifeForColoredMana` static ability
 * of the permanent, which gives the permission to its controller. The statement says it of "you" and holds no condition.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

/** The features `lowerPayLifeForColoredMana` names (`static:payLifeForColoredMana` is also in `STATIC_NEEDS`, which the dimension test reads). */
const PAY_LIFE_FOR_MANA_NEEDS: readonly FeatureRef[] = [
  'ability:static',
  'static:payLifeForColoredMana',
];

const failure = (ability: Static, needs: readonly FeatureRef[] = []): LowerFailure => ({
  ok: false,
  needs,
  at: ability.span,
  rule: ability.rule,
});

export function lowerPayLifeForColoredMana(
  ability: Static,
  effect: Extract<IrStaticEffect, { kind: 'payLifeForColoredMana' }>,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  if (
    statement.effects.length !== 1 ||
    statement.also !== undefined ||
    statement.condition !== undefined ||
    statement.subject.det !== 'you'
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(PAY_LIFE_FOR_MANA_NEEDS);
  if (blocked.length > 0) return failure(ability, blocked);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'payLifeForColoredMana', color: effect.color } }],
    rule: ability.rule,
  };
}
