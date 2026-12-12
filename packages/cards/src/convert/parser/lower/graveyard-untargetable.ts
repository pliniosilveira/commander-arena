/**
 * Lowering of group E1 (Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities." (CR 115.1, 604.1): the engine's static
 * `graveyardCardsCantBeTargeted`.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

export const isGraveyardUntargetable = (effect: IrStaticEffect): boolean =>
  effect.kind === 'graveyardCardsCantBeTargeted';

function failed(node: Static, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** The statement is the one whole sentence: one effect, no condition or second part. */
export function lowerGraveyardUntargetable(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'graveyardCardsCantBeTargeted' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:graveyardCardsCantBeTargeted']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'graveyardCardsCantBeTargeted' } }],
    rule: ability.rule,
  };
}

export const isAttachedUntargetable = (effect: IrStaticEffect): boolean =>
  effect.kind === 'attachedCantBeTargetedByOpponents';

/** Shielding Plax (CR 115.1, 303.4b): one whole sentence, the engine's static of the Aura. */
export function lowerAttachedUntargetable(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'attachedCantBeTargetedByOpponents' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:attachedCantBeTargetedByOpponents']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'attachedCantBeTargetedByOpponents' } }],
    rule: ability.rule,
  };
}

/** Features the lowerings of this file can name, for the dimension test. */
export const GRAVEYARD_UNTARGETABLE_NEEDS: readonly FeatureRef[] = [
  'ability:static',
  'static:graveyardCardsCantBeTargeted',
  'static:attachedCantBeTargetedByOpponents',
];
