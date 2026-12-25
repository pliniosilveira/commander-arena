/**
 * Lowering of "each other nontoken creature you control becomes a copy of that creature" (Infinite Reflection; CR 707.2, 613.2a, 608.2h): the engine's `becomeCopy` of every other
 * nontoken creature of the controller, of the creature the source entered attached to (`triggerHost`), with no duration.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrClause, IrStaticEffect } from '../ir/types';
import { type Effects, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';

export const EACH_OTHER_NONTOKEN_BECOMES_COPY_OF_HOST: Lowering<IrClause, Effects> = {
  head: 'eachOtherNontokenBecomesCopyOfHost',
  id: 'lower.each-other-nontoken-becomes-copy-of-host',
  needs: ['effect:becomeCopy', 'selector:each', 'selector:triggerHost'],
  lower(clause, ctx) {
    if (ctx.entersAttachedCreature !== true) return failure(clause);
    const blocked = missingFeatures(['selector:triggerHost']);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: {
            kind: 'each',
            filter: { types: ['creature'], token: false, controller: 'you' },
            except: { kind: 'triggerHost' },
          },
          of: { kind: 'triggerHost' },
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

type Static = Extract<IrAbility, { kind: 'static' }>;

export function isEnterAsCopyOfEnchanted(effect: IrStaticEffect): boolean {
  return effect.kind === 'entersAsCopyOfEnchanted';
}

/**
 * "Nontoken creatures you control enter as a copy of enchanted creature." (Infinite Reflection; CR 614.1c, 614.12, 707.2): the engine's `othersEnterAsCopyOfAttached`, a
 * replacement effect of an Aura on creatures. Only an Aura has an enchanted creature, and only creatures are copied onto.
 */
export function lowerEnterAsCopyOfEnchanted(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const fail = (needs: readonly FeatureRef[] = []): LowerFailure => ({
    ok: false,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  const { statement } = ability;
  if (
    statement.effects.length !== 1 ||
    statement.also !== undefined ||
    statement.condition !== undefined ||
    !ctx.faceSubtypes.includes('Aura')
  ) {
    return fail();
  }
  const blocked = missingFeatures([
    'ability:replacement',
    'replacement:othersEnterAsCopyOfAttached',
  ]);
  if (blocked.length > 0) return fail(blocked);
  const { zone: _zone, ...rest } = statement.subject.filter;
  void _zone;
  const what = lowerFilter({ ...statement.subject, filter: rest });
  if (!what.ok) return what;
  if (what.value.types?.includes('creature') !== true) return fail();
  return {
    ok: true,
    value: [
      {
        kind: 'replacement',
        replacement: { kind: 'othersEnterAsCopyOfAttached', what: what.value },
      },
    ],
    rule: ability.rule,
  };
}
