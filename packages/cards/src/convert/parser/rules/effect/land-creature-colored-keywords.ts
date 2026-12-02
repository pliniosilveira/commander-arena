/**
 * Effect rule of the Fae Dominion deck (issue 138, Faerie Conclave): a land that becomes a colored creature with keywords until end of turn, the duration after the keywords.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type {
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, quietly, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-land-creature-colored-keywords-trailing';

/**
 * `effect.becomes-land-creature-colored-keywords-trailing`: "~ becomes a 2/1 blue Faerie creature with flying until end of turn. It's still a land." (Faerie Conclave; CR 613.1d,
 * 613.1e, 613.1f, 613.4b, 205.1b, 611.2a): the land itself is also a creature until the end of the turn, with the base power and toughness, the colors, the creature types and the
 * keywords the text says. "It's still a land" says its types are added to, not replaced. Only `~`, with the duration after the keywords. Not read: another duration, another subject,
 * no color (`effect.becomes-land-creature-keywords-trailing` reads that), no creature type, no keyword, "that's still a land", the second sentence left out.
 */
export const EFFECT_BECOMES_LAND_CREATURE_COLORED_KEYWORDS_TRAILING = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    "~ becomes a 2/1 blue Faerie creature with flying until end of turn. It's still a land",
    '~ becomes a 2/1 blue Faerie creature with flying until end of turn. It’s still a land',
    "~ becomes a 3/3 green and white Llama creature with vigilance and trample until end of turn. It's still a land",
  ],
  rejects: [
    '~ becomes a 2/1 blue Faerie creature with flying until end of turn.',
    "~ becomes a 2/1 blue Faerie creature with flying until your next turn. It's still a land",
    "target land becomes a 2/1 blue Faerie creature with flying until end of turn. It's still a land",
    "~ becomes a 2/1 Faerie creature with flying until end of turn. It's still a land",
    "~ becomes a blue Faerie creature with flying until end of turn. It's still a land",
    "~ becomes a 2/1 blue creature with flying until end of turn. It's still a land",
    "~ becomes a 2/1 blue Faerie creature until end of turn. It's still a land",
    "~ becomes a 2/1 blue Faerie creature with flying until end of turn. It's still a land and you draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(
        pattern(
          /(white|blue|black|red|green)(?: and (white|blue|black|red|green))?(?![\p{L}\p{N}]) /iu,
        ),
      ),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      literal(' '),
      family<IrDuration>('duration'),
      pattern(/\. It['’]s still a land(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , pt, colorWords, types, , keywords, , duration] = r.value;
    const colors = [colorWords.value[1], colorWords.value[2]]
      .filter((c): c is string => c !== undefined)
      .map((c) => c.toLowerCase());
    if (new Set(colors).size !== colors.length) return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt.value[1]),
      toughness: Number(pt.value[2]),
      span: pt.span,
      rule: ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: ID,
    };
    const colorSpec: IrColorSpec = { kind: 'colorSpec', colors, span: colorWords.span, rule: ID };
    const clauses: IrClause[] = [
      {
        ...makeClause(
          ID,
          'becomes',
          { objects: subject, types: typeList, colors: colorSpec, basePt },
          types.span,
        ),
        duration,
        connector: 'and' as const,
      },
    ];
    keywords.value.forEach((name, i) => {
      const keyword = { kind: 'keywordName' as const, name, span: keywords.span, rule: ID };
      clauses.push({
        ...makeClause(ID, 'grantKeyword', { objects: subject, keyword }, keywords.span),
        duration,
        ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

export const LAND_CREATURE_COLORED_KEYWORDS_EFFECT_RULES = [
  EFFECT_BECOMES_LAND_CREATURE_COLORED_KEYWORDS_TRAILING,
].map(quietly);
