/**
 * `effect.countered-source-loses-abilities`: "If an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities for as long as ~ remains on
 * the battlefield." (Tishana's Tidebinder; CR 701.6a, 113.7a, 608.2c, 611.2b, 613.1f): after a counter of an ability, the permanent that was its source loses its abilities if it is an
 * artifact, creature or planeswalker as this is read, for as long as the permanent with the ability stays. The engine's `conditional` of `objectMatches` on `moved` (the sources the
 * counter left there) and `loseAllAbilities`. Not read: another list of types, a spell, another duration, another effect on "that permanent".
 */
import { map, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.countered-source-loses-abilities';

export const EFFECT_COUNTERED_SOURCE_LOSES_ABILITIES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 701.6a (Counter)',
    'CR 113.7a (Abilities)',
    'CR 611.2b (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'if an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities for as long as ~ remains on the battlefield',
  ],
  rejects: [
    'if an ability of an artifact or creature is countered this way, that permanent loses all abilities for as long as ~ remains on the battlefield',
    'if an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities until end of turn',
    'if an ability of an artifact, creature, or planeswalker is countered this way, destroy that permanent',
    'if a spell is countered this way, that permanent loses all abilities for as long as ~ remains on the battlefield',
  ],
  parse: single(
    ID,
    map(
      spanned(
        pattern(
          /if an ability of an artifact, creature, or planeswalker is countered this way, that permanent loses all abilities for as long as ~ remains on the battlefield(?![\p{L}\p{N}])(?!\s+and)/iu,
        ),
      ),
      () => null,
    ),
    () => ({ verb: 'counteredSourceLosesAbilities', args: {} }),
  ),
});
