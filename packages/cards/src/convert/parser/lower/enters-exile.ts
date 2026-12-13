/**
 * Lowering of "As ~ enters, exile an instant or sorcery card from your graveyard." (Living Lore, CR 614.12, 607.2a, 406.3): the engine's `asEntersExile`, whose filter is the cards the
 * controller may choose among in their own graveyard.
 */
import type { Ability, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility } from '../ir/types';
import { arg, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerResult } from './types';

type Replacement = Extract<IrAbility, { kind: 'replacement' }>;

export function lowerEntersExile(ability: Replacement): LowerResult<readonly Ability[]> {
  const { event } = ability;
  const what = arg(event, 'what');
  if (what?.kind !== 'noun') return failure(event);
  const blocked = missingFeatures(['ability:replacement', 'replacement:asEntersExile']);
  if (blocked.length > 0) return failure(event, blocked);
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  // The cards are those of the controller's graveyard: the engine reads that from the rule, so the filter names neither the zone nor the controller.
  const { zone, controller, ...rest } = filter.value as ObjectFilter;
  if (zone !== 'graveyard' || controller !== 'you') return failure(event);
  return {
    ok: true,
    value: [{ kind: 'replacement', replacement: { kind: 'asEntersExile', filter: rest } }],
    rule: ability.rule,
  };
}
