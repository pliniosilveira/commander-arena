/**
 * "Kicker {G} and/or {1}{U}" (CR 702.33b: "Kicker [cost 1], kicker [cost 2]", Wastescape Battlemage, issue 115): the engine's `kickerAndOr` keyword with its two mana costs in
 * printed order. Each cost is plain mana (no X, no hybrid), which `lowerCost` refuses otherwise.
 */
import type { Ability, Cost } from '@commander-arena/engine';
import type { IrKeyword } from '../ir/types';
import { lowerCost } from './costs';
import { missingFeatures } from './features';
import type { LowerResult } from './types';

export function lowerKickerAndOr(ability: IrKeyword): LowerResult<readonly Ability[]> {
  const fail = (needs: ReturnType<typeof missingFeatures> = []): LowerResult<never> => ({
    ok: false,
    needs,
    at: ability.span,
    rule: ability.rule,
  });
  const costs = ability.cost ?? [];
  if (costs.length !== 2 || ability.params.length > 0) return fail();
  const lowered: Cost[][] = [];
  for (const cost of costs) {
    if (cost.kind !== 'mana') return fail();
    const one = lowerCost(cost);
    if (!one.ok) return one;
    lowered.push([one.value]);
  }
  const missing = missingFeatures(['ability:keyword', 'keyword:kickerAndOr', 'cost:mana']);
  if (missing.length > 0) return fail(missing);
  return {
    ok: true,
    value: [{ kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: lowered } }],
    rule: ability.rule,
  };
}
