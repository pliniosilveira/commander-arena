/**
 * Effect rule of issue 128 (Tezzeret, Betrayer of Flesh): "Target artifact becomes an artifact creature." with no duration. The engine's `setTypes` with the duration `permanent`; only the
 * words are new.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrBasePt, IrClause, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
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
  leading: ['target', 'it'],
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
    // Butch DeLoria, Tunnel Snake: "It" is the permanent the sentence before named.
    'it becomes a Rogue in addition to its other types',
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
    'it becomes a Rogue',
    'it becomes a Rogue in addition to its other types until end of turn',
  ],
  parse: single(
    TYPES_ID,
    sequence(
      // Looked at first, so that a "becomes" without the words stops where it always did (the diagnostics of `effect.becomes`).
      pattern(/(?=[^.]*? becomes an? [^.]*? in addition to (?:its|his|her|their) other types)/iu),
      family<IrNoun>('noun', {
        only: ['noun.target-permanent-that-isnt-subtype', 'noun.target-permanent', 'noun.it'],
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

const ARTIFACT_ID = 'effect.becomes-artifact-permanently';

/**
 * `effect.becomes-artifact-permanently`: "target permanent becomes an artifact in addition to its other types" (Memnarch; CR 205.1b, 611.2a, 613.1d: it keeps every type it had and is an
 * artifact too; an effect of a resolving ability with no duration lasts for the rest of the game, in layer 4; CR 611.2c: the permanent is the one named as the effect resolves). One
 * target permanent, "it" or "that creature" (the permanent the sentence before named). The engine's `setTypes` of the card type artifact, additive, with the duration `permanent`. Not read:
 * a duration (`effect.becomes`), no "in addition to", a colorless artifact, another card type, a creature type, several permanents, a trailing clause.
 */
export const EFFECT_BECOMES_ARTIFACT_PERMANENTLY = defineRule<Clauses>({
  id: ARTIFACT_ID,
  family: 'effect',
  leading: ['target', 'it', 'that'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'target permanent becomes an artifact in addition to its other types',
    'target creature becomes an artifact in addition to its other types',
    'it becomes an artifact in addition to its other types',
    'that creature becomes an artifact in addition to its other types',
  ],
  rejects: [
    'target permanent becomes an artifact in addition to its other types until end of turn',
    'target permanent becomes an artifact',
    'target creature becomes a colorless artifact in addition to its other types',
    'target creature becomes an artifact creature in addition to its other types',
    'target creature becomes an artifact in addition to its other types and gains flying',
    'target creature becomes an artifact in addition to its other types for as long as you control ~',
    'target creatures become artifacts in addition to their other types',
    'target creature become an artifact in addition to its other types',
    'target creature becomes an enchantment in addition to its other types',
  ],
  parse: single(
    ARTIFACT_ID,
    sequence(
      family<IrNoun>('noun', {
        only: ['noun.target-permanent', 'noun.it', 'noun.that-object'],
      }),
      pattern(
        new RegExp(
          ` becomes an artifact in addition to (?:its|his|her|their) other types${BOUNDARY}(?! (?:until|and|for|with))`,
          'iu',
        ),
      ),
    ),
    ([objects]) => ({ verb: 'becomesArtifactPermanently', args: { objects } }),
  ),
});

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

export const BECOMES_PERMANENTLY_EFFECT_RULES = [
  EFFECT_BECOMES_ARTIFACT_CREATURE_PERMANENTLY,
  EFFECT_HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY,
  EFFECT_BECOMES_CREATURE_TYPE_PERMANENTLY,
  EFFECT_BECOMES_ARTIFACT_PERMANENTLY,
  EFFECT_BECOMES_CREATURE_TYPE_AND_GAINS_PERMANENTLY,
];
