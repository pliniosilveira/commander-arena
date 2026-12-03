/**
 * Effect rule of issue 128 (Tezzeret, Betrayer of Flesh): "Target artifact becomes an artifact creature." with no duration. The engine's `setTypes` with the duration `permanent`; only the
 * words are new.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrTypeList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause, single } from './operands';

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

const SUBTYPE_ID = 'effect.becomes-subtype-permanently';
const IN_ADDITION = new RegExp(
  ` in addition to (?:its|his|her|their) other types${BOUNDARY}(?! (?:until|for|and|with))`,
  'iu',
);

/**
 * `effect.becomes-subtype-permanently`: "target legendary creature becomes a God in addition to its other types" (Tyrite Sanctum; CR 205.3m, 205.1b, 611.2a, 613.1d: one target
 * permanent gets a creature type added to the types it has, with no duration, so for the rest of the game, in layer 4). The engine's additive `setTypes` of the subtype with the
 * duration `permanent`. Not read: a duration, a type that replaces ("becomes a God" alone), several types, a card type, a color, a keyword, a plural target, a trailing clause.
 */
export const EFFECT_BECOMES_SUBTYPE_PERMANENTLY = defineRule<Clauses>({
  id: SUBTYPE_ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    'target legendary creature becomes a God in addition to its other types',
    'target creature becomes an Elf in addition to its other types',
  ],
  rejects: [
    'target legendary creature becomes a God',
    'target legendary creature becomes a God in addition to its other types until end of turn',
    'target legendary creature becomes a God in addition to its other types and gains flying',
    'target legendary creature becomes a Banana in addition to its other types',
    'target legendary creature becomes a god in addition to its other types',
    'target legendary creatures become Gods in addition to their other types',
    'target legendary creature becomes a blue God in addition to its other types',
    'target legendary creature becomes an artifact creature in addition to its other types',
  ],
  parse: (ctx, pos) => {
    // A lookahead, so a line that does not say "in addition to its other types" fails here and leaves its report to `effect.becomes`.
    const ahead = pattern(
      /(?=target [^.]*? becomes an? [^.]*? in addition to (?:its|his|her|their) other types)/iu,
    )(ctx, pos);
    if (!ahead.ok) return ahead;
    const head = sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes '),
      pattern(/an? /iu),
      spanned(CREATURE_TYPE_LIST),
      spanned(pattern(IN_ADDITION)),
    )(ctx, pos);
    if (!head.ok) return head;
    const [objects, , , types, additive] = head.value;
    if (objects.plural) return fail(ctx, pos);
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      additive: true,
      span: types.span,
      rule: SUBTYPE_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          SUBTYPE_ID,
          'becomesSubtypePermanently',
          { objects, types: typeList },
          { start: pos, end: additive.span.end },
        ),
      ],
      pos: head.pos,
    };
  },
});

export const BECOMES_PERMANENTLY_EFFECT_RULES = [
  EFFECT_BECOMES_ARTIFACT_CREATURE_PERMANENTLY,
  EFFECT_BECOMES_SUBTYPE_PERMANENTLY,
];
