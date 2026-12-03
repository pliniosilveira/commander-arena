/**
 * Effect rule of issue 128 (Tezzeret, Betrayer of Flesh): "Target artifact becomes an artifact creature." with no duration. The engine's `setTypes` with the duration `permanent`; only the
 * words are new.
 */
import { pattern, sequence } from '../../combinators';
import type { IrNoun, IrTypeList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, single } from './operands';

const ID = 'effect.becomes-artifact-creature-permanently';

/**
 * `effect.becomes-artifact-creature-permanently`: "target artifact becomes an artifact creature" (CR 205.1b: it keeps every card type and subtype it had and is also a creature; CR 611.2a,
 * 613.1d: an effect of a resolving spell or ability with no duration lasts for the rest of the game, in layer 4; CR 611.2c: the permanent is the one named as the effect resolves). One
 * target permanent. Not read: a duration (`effect.becomes`), numbers (`effect.each-becomes`), another type, a color, "in addition to", several permanents, a trailing clause.
 */
export const EFFECT_BECOMES_ARTIFACT_CREATURE_PERMANENTLY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['target artifact becomes an artifact creature'],
  rejects: [
    'target artifact becomes an artifact creature until end of turn',
    'target artifact becomes a 4/4 artifact creature',
    'target artifact becomes an artifact',
    'target artifact becomes a creature',
    'target artifact becomes an artifact creature in addition to its other types',
    'target artifact become an artifact creature',
    'target artifacts become artifact creatures',
    'target artifact becomes an artifact creature and gains flying',
  ],
  parse: single(
    ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(
        new RegExp(` becomes an artifact creature${BOUNDARY}(?! (?:until|in|and|with|for))`, 'iu'),
      ),
    ),
    ([objects]) => ({ verb: 'becomesArtifactCreaturePermanently', args: { objects } }),
  ),
});

const TYPES_ID = 'effect.becomes-creature-type-permanently';

/**
 * `effect.becomes-creature-type-permanently`: "target attacking Vampire becomes a Demon in addition to its other types" (Clavileño, First of the Blessed; CR 205.3d, 205.1b, 611.2a,
 * 613.1d: it keeps every type it had and has the creature type too; an effect of a resolving ability with no duration lasts for the rest of the game, in layer 4; CR 611.2c: the permanent
 * is the one named as the effect resolves). One target permanent, "a" or "an" and creature types, and "in addition to its other types" said, which is what makes the types added. The
 * engine's `setTypes` of subtypes, additive, with the duration `permanent`. Not read: a duration (`effect.becomes`), no "in addition to", a card type, a color, numbers, several
 * permanents, a trailing clause.
 */
export const EFFECT_BECOMES_CREATURE_TYPE_PERMANENTLY = defineRule<Clauses>({
  id: TYPES_ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 205.3d (Subtypes)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'target creature becomes a Demon in addition to its other types',
    'target attacking Vampire becomes a Demon in addition to its other types',
    "target attacking Vampire that isn't a Demon becomes a Demon in addition to its other types",
    'target creature becomes an Elf Warrior in addition to its other types',
  ],
  rejects: [
    'target creature becomes a Demon in addition to its other types until end of turn',
    'target creature becomes a Demon',
    'target creature becomes a Demon in addition to its other types and gains flying',
    'target creature becomes a Demons in addition to its other types',
    'target creature becomes an artifact creature in addition to its other types',
    'target creature becomes a Banana in addition to its other types',
    'target creature becomes a red Demon in addition to its other types',
    'target creature become a Demon in addition to its other types',
    'target creatures become Demons in addition to their other types',
    'target creature becomes Demon in addition to its other types',
  ],
  parse: single(
    TYPES_ID,
    sequence(
      // Looked at first, so that a "becomes" without the words stops where it always did (the diagnostics of `effect.becomes`).
      pattern(/(?=[^.]*? becomes an? [^.]*? in addition to (?:its|his|her|their) other types)/iu),
      family<IrNoun>('noun', {
        only: ['noun.target-permanent-that-isnt-subtype', 'noun.target-permanent'],
      }),
      pattern(/ becomes an? /iu),
      spanned(CREATURE_TYPE_LIST),
      pattern(
        new RegExp(
          ` in addition to (?:its|his|her|their) other types${BOUNDARY}(?! (?:until|and|for))`,
          'iu',
        ),
      ),
    ),
    ([, objects, , named]) => {
      const types: IrTypeList = {
        kind: 'typeList',
        subtypes: named.value,
        additive: true,
        span: named.span,
        rule: TYPES_ID,
      };
      return { verb: 'becomesCreatureTypePermanently', args: { objects, types } };
    },
  ),
});

export const BECOMES_PERMANENTLY_EFFECT_RULES = [
  EFFECT_BECOMES_ARTIFACT_CREATURE_PERMANENTLY,
  EFFECT_BECOMES_CREATURE_TYPE_PERMANENTLY,
];
