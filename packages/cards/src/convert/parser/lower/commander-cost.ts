/**
 * Static lowering of Myth Unbound (CR 903.8, 601.2f, 118.7): "Your commander costs {1} less to cast for each time it's been cast from the command zone this game." is the engine's
 * `costReduction` of the spells that are a commander of the controller, by the times that spell was cast from the command zone (`commanderCasts` of `spell`), so each commander counts
 * its own casts and a player with partners is served for each.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { missingFeatures } from './features';
import type { LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

export const isCommanderCostReductionStatic = (e: IrStaticEffect): boolean =>
  e.kind === 'commanderCostReduction';

export function lowerCommanderCostReductionStatic(
  ability: Static,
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
    effect?.kind !== 'commanderCostReduction' ||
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
    'ability:commanderCostReduction',
  ]);
  if (blocked.length > 0) return fail(blocked);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          // CR 903.3, 903.8: a commander its owner designated, whoever casts it (the ruling of 2018-12-07: another player casting it is reduced too).
          spells: { commander: 'yours' },
          amount: { kind: 'commanderCasts', of: 'spell' },
        },
      },
    ],
    rule: ability.rule,
  };
}
