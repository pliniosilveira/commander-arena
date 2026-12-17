/**
 * Lowering of "As ~ enters, turn all other nontoken creatures face down." (Ixidron, CR 614.12, 708.2a, 708.2b): the engine's `asEntersTurnFaceDown`, whose filter is the group of
 * permanents the noun names, on the battlefield, of any player. "Other" is dropped: the entering permanent is not on the battlefield, so it is never one of them.
 */
import type { Ability, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility } from '../ir/types';
import { arg, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerResult } from './types';

type Replacement = Extract<IrAbility, { kind: 'replacement' }>;

export function lowerEntersTurnFaceDown(ability: Replacement): LowerResult<readonly Ability[]> {
  const { event } = ability;
  const what = arg(event, 'what');
  if (what?.kind !== 'noun' || what.det !== 'each') return failure(event);
  const blocked = missingFeatures(['ability:replacement', 'replacement:asEntersTurnFaceDown']);
  if (blocked.length > 0) return failure(event, blocked);
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  // The permanents are those of the battlefield, of any player: the engine reads that from the rule, so the filter names neither the zone nor a controller.
  const { zone, controller, other: _other, ...rest } = filter.value as ObjectFilter;
  if (zone !== 'battlefield' || controller !== undefined) return failure(event);
  return {
    ok: true,
    value: [{ kind: 'replacement', replacement: { kind: 'asEntersTurnFaceDown', filter: rest } }],
    rule: ability.rule,
  };
}
