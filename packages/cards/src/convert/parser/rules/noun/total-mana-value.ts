/**
 * Noun rule of Rampaging Yao Guai: "any number of target artifacts and/or enchantments with total mana value X or less" (CR 115.1, 601.2c, 202.3, 608.2b).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

/**
 * `noun.any-number-targets-total-mana-value`: "any number of target artifacts and/or enchantments with total mana value X or less" (CR 115.1, 601.2c, 202.3): a slot of targets
 * with none at least and as many as there are at most, whose mana values add up to no more than the number or X (the engine's `totalManaValueAtMost`). The phrase names no
 * controller of its own. Not read: the singular, "other target", "up to", a count, "or more", another total ("total power", `noun.any-number-target-graveyard-cards-total-power`), a stated
 * controller, words after the limit.
 */
export const NOUN_ANY_NUMBER_TARGETS_TOTAL_MANA_VALUE = defineRule<IrNoun>({
  id: 'noun.any-number-targets-total-mana-value',
  family: 'noun',
  leading: ['any'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 202.3 (Mana Value)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    'any number of target artifacts and/or enchantments with total mana value X or less',
    'any number of target artifacts and/or enchantments with total mana value 3 or less',
    'any number of target nonland permanents with total mana value 5 or less',
  ],
  rejects: [
    'any number of target artifacts and/or enchantments',
    'any number of target artifact and/or enchantment with total mana value X or less',
    'any number of artifacts and/or enchantments with total mana value X or less',
    'any number of other target artifacts with total mana value X or less',
    'any number of target artifacts you control with total mana value X or less',
    'any number of target artifacts with total mana value X or more',
    'any number of target artifacts with total mana value Y or less',
    'any number of target artifacts with total power 3 or less',
    'any number of target artifacts with total mana value X or less.',
    'up to two target artifacts with total mana value X or less',
    'target artifacts with total mana value X or less',
    'any number of target with total mana value X or less',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Looked at first, so that "any number of target ..." without the words stops where it always did.
      pattern(
        /(?=any number of target [^.,]*? with total mana value (?:X|\d+) or less(?![\p{L}\p{N}]))/u,
      ),
      pattern(/any number of target /iu),
      permanentPhrase(true, 'all'),
      pattern(new RegExp(` with total mana value (X|\\d+) or less${BOUNDARY}`, 'u')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , filter, limit] = r.value;
    // A stated controller says who controls all of them.
    if (filter.controller !== undefined) return fail(ctx, pos);
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      totalManaValueAtMost: limit[1] === 'X' ? 'x' : Number(limit[1]),
      span: { start: pos, end: r.pos },
      rule: 'noun.any-number-targets-total-mana-value',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.any-number-target-graveyard-cards-total-mana-value`: "any number of target creature cards with total mana value X or less from graveyards" (Ancient Brass Dragon, CR 115.1,
 * 202.3, 404.1): a slot of cards of any graveyards whose mana values add up to at most the X the sentence defines. Not read: a number for X, another zone or owner, another card type.
 */
export const NOUN_ANY_NUMBER_TARGET_GRAVEYARD_CARDS_TOTAL_MANA_VALUE = defineRule<IrNoun>({
  id: 'noun.any-number-target-graveyard-cards-total-mana-value',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.1 (Targets)', 'CR 202.3 (Mana Value)', 'CR 404.1 (Graveyard)'],
  examples: ['any number of target creature cards with total mana value X or less from graveyards'],
  rejects: [
    'any number of target creature cards from graveyards',
    'any number of target creature cards with total mana value 8 or less from graveyards',
    'any number of target creature cards with total mana value X or more from graveyards',
    'any number of creature cards with total mana value X or less from graveyards',
    'target creature card with total mana value X or less from graveyards',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `any number of target creature cards with total mana value X or less from graveyards${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        types: ['creature'],
        zone: 'graveyard',
        card: true,
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      totalManaValueAtMost: 'x',
      span: { start: pos, end: r.pos },
      rule: 'noun.any-number-target-graveyard-cards-total-mana-value',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const TOTAL_MANA_VALUE_NOUN_RULES = [
  NOUN_ANY_NUMBER_TARGETS_TOTAL_MANA_VALUE,
  NOUN_ANY_NUMBER_TARGET_GRAVEYARD_CARDS_TOTAL_MANA_VALUE,
];
