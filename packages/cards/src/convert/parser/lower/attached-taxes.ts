/**
 * The taxes an Aura or an Equipment puts on its host (Oppressive Rays, Psemilla deck, issue 1165): "Enchanted creature can't attack or block unless its controller pays {3}." as the
 * engine's `attackTax` (any defender) and `blockTax` of the host (CR 508.1d, 508.1h, 509.1c, 509.1d), and "Activated abilities of enchanted creature cost {3} more to activate." as its
 * `abilityCostIncrease` of the host's abilities, whoever activates them (CR 601.2f, 602.2b, 605.1a). The host is `hostOfSource`, a creature (the noun says "creature").
 */
import type { Ability, Cost, ObjectFilter, StaticEffect } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type AttachedTax = Extract<
  IrStaticEffect,
  { kind: 'attachedCombatTax' | 'attachedAbilityCostIncrease' }
>;

export function isAttachedTax(effect: IrStaticEffect): effect is AttachedTax {
  return effect.kind === 'attachedCombatTax' || effect.kind === 'attachedAbilityCostIncrease';
}

/** What the effect needs from the engine. */
export function attachedTaxNeeds(effect: AttachedTax): FeatureRef[] {
  if (effect.kind === 'attachedAbilityCostIncrease') {
    return ['static:abilityCostIncrease', 'selector:hostOfSource'];
  }
  return [
    ...(effect.attack ? (['static:attackTax'] as const) : []),
    ...(effect.block ? (['static:blockTax'] as const) : []),
    'cost:mana',
    'selector:hostOfSource',
  ];
}

function failure(ability: Static, needs: LowerFailure['needs'] = []): LowerFailure {
  return { ok: false, needs, at: ability.span, rule: ability.rule };
}

/** The abilities of a statement of one such effect, with no condition and nothing else said. */
export function lowerAttachedTax(
  ability: Static,
  effect: AttachedTax,
  more: number,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  if (more > 0 || statement.condition !== undefined || statement.also !== undefined) {
    return failure(ability);
  }
  const det = statement.subject.det;
  if (det !== 'enchanted' && det !== 'equipped') return failure(ability);
  const missing = missingFeatures(['ability:static', ...attachedTaxNeeds(effect)]);
  if (missing.length > 0) return failure(ability, missing);
  const host: ObjectFilter = { hostOfSource: true, types: ['creature'] };
  const statics: StaticEffect[] = [];
  if (effect.kind === 'attachedAbilityCostIncrease') {
    statics.push({
      kind: 'abilityCostIncrease',
      activators: 'anyone',
      objects: host,
      amount: effect.amount,
    });
  } else {
    const cost: Cost[] = [{ kind: 'mana', symbols: [String(effect.amount)] }];
    if (effect.attack) {
      statics.push({ kind: 'attackTax', cost, creatures: host, anyDefender: true });
    }
    if (effect.block) statics.push({ kind: 'blockTax', cost, creatures: host });
  }
  return {
    ok: true,
    value: statics.map((s): Ability => ({ kind: 'static', static: s })),
    rule: ability.rule,
  };
}
