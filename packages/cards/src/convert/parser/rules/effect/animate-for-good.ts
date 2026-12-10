/**
 * Effect rule of Druid Class (issue 895): a permanent that becomes a creature for good, with keywords and a quoted characteristic-defining ability, and is still what it was.
 */
import { fail, literal, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrClause, IrNoun, IrQuotedAbility, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, quietly } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

/** A static ability in quotes (the period of the sentence is inside the quotes). */
const QUOTED_STATIC: Parser<IrQuotedAbility> = satisfy(
  (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false, statics: true }),
  (quoted) => quoted.ability.kind === 'static',
);

const ID = 'effect.becomes-creature-with-keywords-gains-static';

/**
 * `effect.becomes-creature-with-keywords-gains-static`: "target land you control becomes a creature with haste and \"~'s power and toughness are each equal to the number of lands you
 * control.\" It's still a land" (Druid Class; CR 613.1d, 613.1f, 613.4a, 205.1b, 611.2a): with no duration the target is a creature as well as the type it is ("It's still a land"), has the
 * keywords and has the quoted characteristic-defining ability, all for as long as it stays on the battlefield. The sentence "It's still a land" is read with it and must name the card type
 * the target is. Not read: a duration, no "It's still a ...", a type other than the target's, a creature type, a base power and toughness, a color, "gains" in place of "with", no
 * keyword, a quoted ability that is not static.
 */
export const EFFECT_BECOMES_CREATURE_WITH_KEYWORDS_GAINS_STATIC = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4a (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'target land you control becomes a creature with haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
    'target land you control becomes a creature with haste and trample and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
  ],
  rejects: [
    'target land you control becomes a creature with haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land.',
    'target land you control becomes a creature with haste and "~\'s power and toughness are each equal to the number of lands you control."',
    'target land you control becomes a creature with haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still an artifact',
    'target land you control becomes a creature with haste until end of turn and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
    'target land you control becomes a 3/3 creature with haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
    'target land you control becomes a Elemental creature with haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
    'target land you control becomes a creature and gains haste and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
    'target land you control becomes a creature with haste and "{T}: You gain 1 life." It\'s still a land',
    'target land you control becomes a creature with banana and "~\'s power and toughness are each equal to the number of lands you control." It\'s still a land',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes a creature with '),
      KEYWORD_WORDS,
      literal(' and '),
      QUOTED_STATIC,
      pattern(/ It['’]s still an? (artifact|enchantment|land)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , keywords, , ability, still] = r.value;
    // CR 205.1b: "It's still a land" names a card type the target is; a target of other types would not be what the sentence says.
    if (subject.filter.types?.length !== 1 || subject.filter.types[0] !== (still[1] ?? '')) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: ['creature'],
      additive: true,
      span,
      rule: ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(ID, 'becomesCreatureForGood', { objects: subject, types }, span),
        connector: 'and' as const,
      },
    ];
    for (const name of keywords) {
      clauses.push({
        ...makeClause(
          ID,
          'lastingKeyword',
          { objects: subject, keyword: { kind: 'keywordName', name, span, rule: ID } },
          span,
        ),
        connector: 'and' as const,
      });
    }
    clauses.push(makeClause(ID, 'gainStaticAbility', { objects: subject, ability }, span));
    return { ok: true, value: clauses, pos: r.pos };
  },
});

export const ANIMATE_FOR_GOOD_EFFECT_RULES = [
  EFFECT_BECOMES_CREATURE_WITH_KEYWORDS_GAINS_STATIC,
].map(quietly);
