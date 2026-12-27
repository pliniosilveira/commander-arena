/**
 * Effect rules of changes of type with no duration that `effect.becomes` does not read (CR 611.2a, 205.1b): "you may have ... become a 0/0 artifact creature" (the causative) and
 * "becomes an Angel in addition to its other types and gains flying" (keywords given for good with the types).
 */
import { literal, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrBasePt, IrClause, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause, single } from './operands';

const HAVE_ID = 'effect.have-become-artifact-creature-permanently';

/**
 * `effect.have-become-artifact-creature-permanently`: "have target noncreature artifact you control become a 0/0 artifact creature" after "you may" (Workshop Elders; CR 205.1b,
 * 611.2a, 613.1d, 613.4b, 603.5: the controller chooses whether the target becomes an artifact creature with those base power and toughness, in addition to its types, with no
 * end; the target is the one named as the effect resolves, CR 611.2c). The causative of a becomes with no duration. Not read: a duration, "becomes" after "have", another type, a color,
 * a creature type, "in addition to", base power or toughness that is not two numbers, a source or "it" as the subject, a trailing clause.
 */
export const EFFECT_HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY = defineRule<Clauses>({
  id: HAVE_ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 603.5 (Handling Triggered Abilities)',
  ],
  examples: [
    'have target noncreature artifact you control become a 0/0 artifact creature',
    'have target artifact become a 4/4 artifact creature',
  ],
  rejects: [
    'have target noncreature artifact you control become a 0/0 artifact creature until end of turn',
    'have target noncreature artifact you control becomes a 0/0 artifact creature',
    'have target artifact become an artifact creature',
    'have target artifact become a 0/0 creature',
    'have target artifact become a 0/0 artifact creature in addition to its other types',
    'have target artifact become a 0/0 artifact creature and gain flying',
    'have target artifact become a +1/+1 artifact creature',
    'have it become a 0/0 artifact creature',
    'have ~ become a 0/0 artifact creature',
    'target artifact become a 0/0 artifact creature',
    'have target artifacts become 0/0 artifact creatures',
  ],
  parse: single(
    HAVE_ID,
    sequence(
      literal('have '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) => n.rule === 'noun.target-permanent',
      ),
      pattern(
        new RegExp(
          ` become an? (\\d+)/(\\d+) artifact creature${BOUNDARY}(?! (?:until|in|and|with|for))`,
          'iu',
        ),
      ),
    ),
    ([, objects, pt]) => {
      const basePt: IrBasePt = {
        kind: 'basePt',
        power: Number(pt[1]),
        toughness: Number(pt[2]),
        span: objects.span,
        rule: HAVE_ID,
      };
      return { verb: 'haveBecomeArtifactCreaturePermanently', args: { objects, basePt } };
    },
  ),
});

const GAINS_ID = 'effect.becomes-creature-type-and-gains-permanently';

/**
 * `effect.becomes-creature-type-and-gains-permanently`: "it becomes an Angel in addition to its other types and gains flying" (issue 1052, Archangel Elspeth; CR 205.1b, 205.3d: it
 * keeps every type it had and has the creature types too; CR 611.2a, 613.1d, 613.1f: with no duration both the type, in layer 4, and the keywords, in layer 6, last until the permanent
 * leaves the battlefield; CR 611.2c: the permanent is the one named as the effect resolves). What `effect.becomes-creature-type-permanently` reads, then " and gains " and keywords, a grant
 * of each to the same permanent with no end (the `forGood` flag, as Waker of the Wilds). Not read: a duration, no "in addition to", a card type, an ability in quotes, a trailing clause.
 */
export const EFFECT_BECOMES_CREATURE_TYPE_AND_GAINS_PERMANENTLY = defineRule<Clauses>({
  id: GAINS_ID,
  family: 'effect',
  leading: ['target', 'it'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'it becomes an Angel in addition to its other types and gains flying',
    'target creature becomes a Demon in addition to its other types and gains flying',
    'target creature becomes a Dragon in addition to its other types and gains flying and haste',
  ],
  rejects: [
    'it becomes an Angel in addition to its other types and gains flying until end of turn',
    'it becomes an Angel in addition to its other types',
    'it becomes an Angel and gains flying',
    'it becomes an Angel in addition to its other types and gains',
    'it becomes an Angel in addition to its other types and gains flying and draws a card',
    'it becomes an artifact creature in addition to its other types and gains flying',
    'it becomes an Angel in addition to its other types and has flying',
    'target creatures become Angels in addition to their other types and gain flying',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /(?=[^.]*? becomes an? [^.]*? in addition to (?:its|his|her|their) other types and gains )/iu,
      ),
      family<IrNoun>('noun', { only: ['noun.target-permanent', 'noun.it'] }),
      pattern(/ becomes an? /iu),
      spanned(CREATURE_TYPE_LIST),
      pattern(/ in addition to (?:its|his|her|their) other types and gains /iu),
      spanned(KEYWORD_WORDS),
      pattern(new RegExp(`${BOUNDARY}(?! (?:until|and|for|as|this))`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects, , named, , keywords] = r.value;
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: named.value,
      additive: true,
      span: named.span,
      rule: GAINS_ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(GAINS_ID, 'becomesCreatureTypePermanently', { objects, types }, named.span),
        connector: 'and' as const,
      },
    ];
    keywords.value.forEach((name, i, all) => {
      const grant = makeClause(
        GAINS_ID,
        'grantKeyword',
        {
          objects,
          keyword: { kind: 'keywordName', name, span: keywords.span, rule: GAINS_ID },
          // CR 611.2a: no duration, so the keyword lasts as long as the permanent stays on the battlefield.
          forGood: { kind: 'flag', value: true, span: keywords.span, rule: GAINS_ID },
        },
        keywords.span,
      );
      clauses.push({ ...grant, ...(i < all.length - 1 ? { connector: 'and' as const } : {}) });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const CREATURE_ID = 'effect.becomes-creature-permanently';

/**
 * `effect.becomes-creature-permanently`: "it becomes a 4/4 Ape creature" and "it becomes a 1/1 Bird creature with flying" (Hidden Gibbons, Veil of Birds; CR 205.1a, 611.2a, 613.1d, 613.1f,
 * 613.4b: with no duration the permanent is a creature of those creature types, with those base power and toughness, and has the keywords, until it leaves the battlefield; the card types
 * it had (an enchantment) are replaced). The engine's `setTypes` with the card type creature, the creature types, `basePt` and the duration `permanent`, then a grant of each keyword
 * for good. Not read: a duration, a color, "in addition to", a type before "creature", an ability in quotes, "protection from", a subject other than "it", a trailing clause.
 */
export const EFFECT_BECOMES_CREATURE_PERMANENTLY = defineRule<Clauses>({
  id: CREATURE_ID,
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 205.1a (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    'it becomes a 4/4 Ape creature',
    'it becomes a 1/1 Bird creature with flying',
    'it becomes a 5/5 Angel creature with flying and vigilance',
    'it becomes a 3/5 Spider creature with reach',
  ],
  rejects: [
    'it becomes a 4/4 Ape creature until end of turn',
    'it becomes a 4/4 Ape creature in addition to its other types',
    'it becomes a 4/4 white Ape creature',
    'it becomes a 4/4 artifact Ape creature',
    'it becomes an Ape creature',
    'it becomes a 4/4 creature',
    'it becomes a 4/4 Ape creature with',
    'it becomes a 4/4 Ape creature with flying and draw a card',
    'it becomes a 4/4 Ape creature with protection from red',
    'it becomes a 4/4 Ape creature with "It can\'t attack."',
    'target creature becomes a 4/4 Ape creature',
    'it becomes a +1/+1 Ape creature',
    'it becomes a 4/4 Ape creature for as long as you control ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      pattern(/ becomes an? (\d+)\/(\d+) /iu),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature'),
      optional(sequence(literal(' with '), spanned(KEYWORD_WORDS)), null),
      pattern(new RegExp(`${BOUNDARY}(?! (?:until|and|for|as|in|this))`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, pt, named, , withKeywords] = r.value;
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: named.value,
      additive: false,
      span: named.span,
      rule: CREATURE_ID,
    };
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt[1]),
      toughness: Number(pt[2]),
      span: named.span,
      rule: CREATURE_ID,
    };
    const keywords = withKeywords === null ? null : withKeywords[1];
    const clauses: IrClause[] = [
      {
        ...makeClause(
          CREATURE_ID,
          'becomesCreaturePermanently',
          { objects, types, basePt },
          named.span,
        ),
        ...(keywords === null ? {} : { connector: 'and' as const }),
      },
    ];
    keywords?.value.forEach((name, i, all) => {
      const grant = makeClause(
        CREATURE_ID,
        'grantKeyword',
        {
          objects,
          keyword: { kind: 'keywordName', name, span: keywords.span, rule: CREATURE_ID },
          // CR 611.2a: no duration, so the keyword lasts as long as the permanent stays on the battlefield.
          forGood: { kind: 'flag', value: true, span: keywords.span, rule: CREATURE_ID },
        },
        keywords.span,
      );
      clauses.push({ ...grant, ...(i < all.length - 1 ? { connector: 'and' as const } : {}) });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

export const BECOMES_PERMANENTLY_EFFECT_RULES = [
  EFFECT_HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY,
  EFFECT_BECOMES_CREATURE_TYPE_AND_GAINS_PERMANENTLY,
  EFFECT_BECOMES_CREATURE_PERMANENTLY,
];
