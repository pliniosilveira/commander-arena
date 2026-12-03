/**
 * Effect rule of the Enduring Enchantments deck (issue 131, Cacophony Unleashed): a permanent that is a legendary creature of a stated size, with keywords, until end of turn, and is still
 * what it was.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrBasePt, IrClause, IrDuration, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-becomes-legendary-creature-keywords';

/**
 * `effect.lead-becomes-legendary-creature-keywords`: "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment." (CR
 * 205.4a, 205.1b, 611.2a, 613.1d, 613.1f, 613.4b): the permanent is also a creature of the creature types the text says, with the supertype legendary, the base power and toughness and the
 * keywords, for the turn, its colors unchanged. "It's still an enchantment" says its types are added to, not replaced (CR 205.1b). Only `~` itself. Not read: another duration, another
 * subject, no "legendary", a color, no number for the size, no creature type, no keyword, "that's still", a second sentence about another type, the second sentence left out.
 */
export const EFFECT_LEAD_BECOMES_LEGENDARY_CREATURE_KEYWORDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 205.4a (Supertypes)',
    'CR 205.1b (Card Types)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    "until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    'Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It’s still an enchantment',
    "Until end of turn, ~ becomes a legendary 4/4 Dragon creature with flying. It's still an artifact",
  ],
  rejects: [
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment.",
    'Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch.',
    "Until your next turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, target enchantment becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary black 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still a land",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment and you draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a legendary '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      pattern(/\. It['’]s still an? (artifact|enchantment)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , pt, types, , keywords] = r.value;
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
      supertypes: ['legendary'],
      additive: true,
      span: types.span,
      rule: ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(ID, 'becomes', { objects: subject, types: typeList, basePt }, types.span),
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

export const BECOMES_LEGENDARY_CREATURE_EFFECT_RULES = [
  EFFECT_LEAD_BECOMES_LEGENDARY_CREATURE_KEYWORDS,
];
