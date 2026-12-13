/**
 * Lowering of "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard." (Mox Diamond, CR 614.12,
 * 701.9): the engine's `asEntersDiscard`, whose filter is the cards the controller may discard from their own hand.
 */
import type { Ability, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility } from '../ir/types';
import { arg, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerResult } from './types';

type Replacement = Extract<IrAbility, { kind: 'replacement' }>;

export function lowerEntersDiscard(ability: Replacement): LowerResult<readonly Ability[]> {
  const { event } = ability;
  const what = arg(event, 'what');
  if (what?.kind !== 'noun') return failure(event);
  const blocked = missingFeatures(['ability:replacement', 'replacement:asEntersDiscard']);
  if (blocked.length > 0) return failure(event, blocked);
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  // The cards are those of the controller's hand: the engine reads that from the rule, so the filter names neither the zone nor the controller.
  const { zone, controller, ...rest } = filter.value as ObjectFilter;
  if (zone !== 'hand' || controller !== 'you') return failure(event);
  return {
    ok: true,
    value: [{ kind: 'replacement', replacement: { kind: 'asEntersDiscard', filter: rest } }],
    rule: ability.rule,
  };
}
