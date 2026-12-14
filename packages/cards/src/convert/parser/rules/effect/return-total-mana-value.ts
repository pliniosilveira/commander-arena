/**
 * Effect rule of Technomancer (issue 162, deck Necron Dynasties): "Return any number of artifact creature cards with total mana value 6 or less from your graveyard to the
 * battlefield." The lowering is in `lower/return-total-mana-value.ts`.
 */
import { fail, map, pattern } from '../../combinators';
import type { IrAmount, IrTypeList } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.return-any-number-total-mana-value';

/** The card types a list of card words may name (CR 205.2a); "permanent" is the six permanent types (CR 110.4a). */
const TYPE_WORDS = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'];

/**
 * `effect.return-any-number-total-mana-value`: "return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield" (Technomancer;
 * CR 608.2d: the controller chooses as the instruction resolves, not a target; CR 202.3: the cards chosen together have a total mana value within the limit; CR 110.2a: the cards enter
 * under the controller's control). The engine's `moveToZone` onto the battlefield of a `choose` selector over the controller's graveyard with `anyNumber`, `optional` and
 * `totalManaValueAtMost`. Not read: a subtype, a number of cards, "target", another limit ("or more", "equal to"), another zone or owner, another destination, "tapped", "under ... control".
 */
export const EFFECT_RETURN_ANY_NUMBER_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 110.4a (Permanents)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield',
    'return any number of creature cards with total mana value 4 or less from your graveyard to the battlefield',
  ],
  rejects: [
    'return any number of artifact creature cards from your graveyard to the battlefield',
    'return any number of artifact creature cards with total mana value 6 or more from your graveyard to the battlefield',
    'return any number of Necron cards with total mana value 6 or less from your graveyard to the battlefield',
    'return any number of target artifact creature cards with total mana value 6 or less from your graveyard to the battlefield',
    'return any number of artifact creature cards with total mana value 6 or less from an opponent’s graveyard to the battlefield',
    'return any number of artifact creature cards with total mana value 6 or less from your graveyard to your hand',
    'return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield tapped',
    'return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      map(
        pattern(
          /return any number of ((?:[a-z]+ )+?)cards with total mana value (\d+) or less from your graveyard to the battlefield(?![\p{L}\p{N}])(?!\s+(?:and|then|under|tapped)(?![\p{L}\p{N}]))/iu,
        ),
        (m) => ({ words: (m[1] ?? '').trim().split(' '), limit: Number(m[2]) }),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { words, limit } = r.value.value;
    const cardTypes = words.map((w) => w.toLowerCase());
    if (
      cardTypes.some((w) => !TYPE_WORDS.includes(w)) ||
      new Set(cardTypes).size !== words.length
    ) {
      return fail(ctx, pos);
    }
    const { span } = r.value;
    const types: IrTypeList = { kind: 'typeList', subtypes: [], cardTypes, span, rule: RULE };
    const total: IrAmount = { kind: 'number', value: limit, span };
    return {
      ok: true,
      value: [makeClause(RULE, 'returnAnyNumberTotalManaValue', { types, total }, span)],
      pos: r.pos,
    };
  },
});

const UP_TO_RULE = 'effect.return-up-to-total-mana-value';

const COUNT_WORDS: Readonly<Record<string, number>> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/**
 * `effect.return-up-to-total-mana-value`: "return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield" (Lively Dirge; CR 608.2d: the
 * controller chooses as the instruction resolves, not a target; CR 202.3: the cards chosen together have a total mana value within the limit; CR 110.2a: the cards enter under the
 * controller's control). The engine's `moveToZone` onto the battlefield of a `choose` selector over the controller's graveyard with `count`, `optional` and `totalManaValueAtMost`.
 * Not read: "up to one", a subtype, "target", another limit ("or more", "equal to"), another zone or owner, another destination, "tapped", "under ... control".
 */
export const EFFECT_RETURN_UP_TO_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: UP_TO_RULE,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 110.4a (Permanents)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield',
    'return up to three artifact creature cards with total mana value 6 or less from your graveyard to the battlefield',
  ],
  rejects: [
    'return up to one creature card with total mana value 4 or less from your graveyard to the battlefield',
    'return up to two creature cards from your graveyard to the battlefield',
    'return up to two creature cards with total mana value 4 or more from your graveyard to the battlefield',
    'return up to two Zombie cards with total mana value 4 or less from your graveyard to the battlefield',
    'return up to two target creature cards with total mana value 4 or less from your graveyard to the battlefield',
    'return up to two creature cards with total mana value 4 or less from an opponent’s graveyard to the battlefield',
    'return up to two creature cards with total mana value 4 or less from your graveyard to your hand',
    'return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield tapped',
    'return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      map(
        pattern(
          /return up to (two|three|four|five|six) ((?:[a-z]+ )+?)cards with total mana value (\d+) or less from your graveyard to the battlefield(?![\p{L}\p{N}])(?!\s+(?:and|then|under|tapped)(?![\p{L}\p{N}]))/iu,
        ),
        (m) => ({
          count: COUNT_WORDS[(m[1] ?? '').toLowerCase()] ?? 0,
          words: (m[2] ?? '').trim().split(' '),
          limit: Number(m[3]),
        }),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { count, words, limit } = r.value.value;
    const cardTypes = words.map((w) => w.toLowerCase());
    if (
      count < 2 ||
      cardTypes.some((w) => !TYPE_WORDS.includes(w)) ||
      new Set(cardTypes).size !== words.length
    ) {
      return fail(ctx, pos);
    }
    const { span } = r.value;
    const types: IrTypeList = { kind: 'typeList', subtypes: [], cardTypes, span, rule: UP_TO_RULE };
    const total: IrAmount = { kind: 'number', value: limit, span };
    const cards: IrAmount = { kind: 'number', value: count, span };
    return {
      ok: true,
      value: [makeClause(UP_TO_RULE, 'returnUpToTotalManaValue', { types, total, cards }, span)],
      pos: r.pos,
    };
  },
});

const POWER_RULE = 'effect.return-any-number-other-total-power';

/**
 * `effect.return-any-number-other-total-power`: "return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s power"
 * (Moorland Rescuer; CR 608.2d: the controller chooses as the instruction resolves, not a target; CR 208.1: the cards chosen together have a total power within the limit; CR 608.2h:
 * X is the power the creature last had; CR 110.2a: the cards enter under the controller's control). The engine's `moveToZone` onto the battlefield of a `choose` selector over the
 * controller's graveyard with `anyNumber`, `optional`, `other` and `totalPowerAtMost` of the power of the permanent with the ability. Not read: another definition of X, a number
 * written instead of X, a subtype, "or more", another zone or owner, another destination, "tapped", "under ... control", a sentence that goes on.
 */
export const EFFECT_RETURN_ANY_NUMBER_OTHER_TOTAL_POWER = defineRule<Clauses>({
  id: POWER_RULE,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 208.1 (Power and Toughness)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    "return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s power",
    "return any number of other creature cards with total power x or less from your graveyard to the battlefield, where x is ~'s power",
  ],
  rejects: [
    "return any number of creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s power",
    "return any number of other creature cards with total power X or more from your graveyard to the battlefield, where X is ~'s power",
    "return any number of other creature cards with total power 4 or less from your graveyard to the battlefield, where X is ~'s power",
    'return any number of other creature cards with total power X or less from your graveyard to the battlefield',
    "return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s toughness",
    "return any number of other Human cards with total power X or less from your graveyard to the battlefield, where X is ~'s power",
    "return any number of other creature cards with total power X or less from an opponent's graveyard to the battlefield, where X is ~'s power",
    "return any number of other creature cards with total power X or less from your graveyard to your hand, where X is ~'s power",
    "return any number of other creature cards with total power X or less from your graveyard to the battlefield tapped, where X is ~'s power",
    "return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is ~'s power and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /return any number of other creature cards with total power x or less from your graveyard to the battlefield, where x is ~['’]s power(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    return {
      ok: true,
      value: [makeClause(POWER_RULE, 'returnAnyNumberOtherTotalPower', {}, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read ("Return target creature card from your graveyard to the battlefield") must stop where it always did. */
export const RETURN_TOTAL_MANA_VALUE_EFFECT_RULES = [
  quietly(EFFECT_RETURN_ANY_NUMBER_TOTAL_MANA_VALUE),
  quietly(EFFECT_RETURN_UP_TO_TOTAL_MANA_VALUE),
  quietly(EFFECT_RETURN_ANY_NUMBER_OTHER_TOTAL_POWER),
];
