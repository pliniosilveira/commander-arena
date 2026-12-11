/**
 * Static lowering of Henzie "Toolbox" Torre (CR 702.152a, 118.9, 601.2f, 613.1f): "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana
 * cost." is the engine's `grantAlternativeCostToSpells` with a blitz equal to the mana cost, and "Blitz costs you pay cost {1} less for each time you've cast your commander from the
 * command zone this game." its `costReduction` of the spells of the controller, for the blitz cost only.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { lowerAmount } from './amounts';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

export const isSpellBlitzStatic = (e: IrStaticEffect): boolean => e.kind === 'spellBlitz';
export const isBlitzCostReductionStatic = (e: IrStaticEffect): boolean =>
  e.kind === 'blitzCostReduction';

export function lowerSpellBlitzStatic(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: ReturnType<typeof missingFeatures> = []) => ({
    ok: false as const,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect?.kind !== 'spellBlitz' ||
    more.length > 0 ||
    statement.subject.det !== 'each' ||
    statement.subject.filter.controller !== 'you' ||
    statement.condition !== undefined ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:grantAlternativeCostToSpells',
    'castAlternative:blitz',
  ]);
  if (blocked.length > 0) return fail(blocked);
  const what = lowerFilter(statement.subject);
  if (!what.ok) return what;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'grantAlternativeCostToSpells',
          what: what.value,
          from: 'hand',
          alt: { kind: 'blitz', manaCost: true },
        },
      },
    ],
    rule: ability.rule,
  };
}

export function lowerBlitzCostReductionStatic(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  const fail = (needs: ReturnType<typeof missingFeatures> = []) => ({
    ok: false as const,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  if (
    effect?.kind !== 'blitzCostReduction' ||
    more.length > 0 ||
    statement.condition !== undefined ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:costReduction',
    'castAlternative:blitz',
  ]);
  if (blocked.length > 0) return fail(blocked);
  const amount = lowerAmount(effect.amount, ctx, ability.rule);
  if (!amount.ok) return amount;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { controller: 'you' },
          amount: amount.value,
          forAlternative: 'blitz',
        },
      },
    ],
    rule: ability.rule,
  };
}
