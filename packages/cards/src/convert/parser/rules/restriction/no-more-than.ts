/**
 * Restriction rule: "Activate no more than twice each turn." (Fire-Belly Changeling). The other count restrictions are `restriction.once-each-turn` and `restriction.once`.
 */
import { choice, literal, map } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule, node } from '../registry';

/**
 * `restriction.no-more-than-each-turn`: "Activate no more than twice each turn." (CR 602.5b: a restriction on how often the ability of this object may be activated; the engine's
 * `timesPerTurn`, the object's own count as `oncePerTurn` is). "Twice" and "three times" are read. Not read: "once" (`restriction.once-each-turn` says it), another number, a second
 * restriction in the same sentence, a missing full stop.
 */
export const RESTRICTION_NO_MORE_THAN_EACH_TURN = defineRule<IrRestriction>({
  id: 'restriction.no-more-than-each-turn',
  family: 'restriction',
  leading: ['activate'],
  cites: ['CR 602.5b (Activating Activated Abilities)'],
  examples: [
    'Activate no more than twice each turn.',
    'activate no more than three times each turn.',
  ],
  rejects: [
    'Activate no more than twice each turn',
    'Activate no more than once each turn.',
    'Activate no more than twice.',
    'Activate no more than twice each turn and only as a sorcery.',
    'Activate only twice each turn.',
  ],
  parse: node<number, IrRestriction>(
    'restriction.no-more-than-each-turn',
    choice(
      map(literal('activate no more than twice each turn.'), () => 2),
      map(literal('activate no more than three times each turn.'), () => 3),
    ),
    (n) => ({ kind: 'restriction', perTurn: n }),
  ),
});

export const NO_MORE_THAN_RESTRICTION_RULES = [RESTRICTION_NO_MORE_THAN_EACH_TURN];
