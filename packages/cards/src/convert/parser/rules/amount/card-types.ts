/**
 * Amounts of the card types among the cards of a zone (CR 205.2a: a card type is one of the words of the card type list, each counted once however many cards have it; a
 * supertype or a subtype is no card type): "the number of card types among cards in your graveyard" (Deluge of Doom's "where X is ...") and "for each card type among cards in
 * your graveyard" (Ursine Monstrosity). The engine's `cardTypesAmong`. The cards are the ones the count phrase names, a zone other than the battlefield.
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { counted } from './count';

/** `<head>card types among <cards in a zone>`: the plural group of cards of a zone, never of the battlefield. */
function cardTypesAmong(rule: string, head: string): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(sequence(literal(head), counted(rule, true)))(ctx, pos);
    if (!r.ok) return r;
    const of = r.value.value[1];
    if (of.filter.card !== true) return fail(ctx, pos);
    return {
      ok: true,
      value: { kind: 'cardTypesAmong', of, span: r.value.span },
      pos: r.pos,
    };
  };
}

/** "the number of card types among cards in your graveyard", read after "where X is" and "equal to" (`amount/value.ts`). */
export const CARD_TYPES_AMONG_VALUE: Parser<IrAmount> = cardTypesAmong(
  'amount.where-x',
  'the number of card types among ',
);

/**
 * `amount.for-each-card-type`: "for each card type among cards in your graveyard" (CR 205.2a, 608.2c): how many card types the cards of a zone have between them. The engine's
 * `cardTypesAmong`, the count of "gets +1/+1 for each ...". Not read: "for each type", "for each card type" with no cards, "among permanents you control", "among cards on the
 * battlefield", "for each card type among the cards in your graveyard".
 */
export const AMOUNT_FOR_EACH_CARD_TYPE = defineRule<IrAmount>({
  id: 'amount.for-each-card-type',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 205.2a (Card Types)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each card type among cards in your graveyard',
    'for each card type among creature cards in your graveyard',
  ],
  rejects: [
    'for each card type',
    'for each type among cards in your graveyard',
    'for each card type among permanents you control',
    'for each card type among cards on the battlefield',
    'for each card type among the cards in your graveyard',
    'for each card types among cards in your graveyard',
  ],
  parse: cardTypesAmong('amount.for-each-card-type', 'for each card type among '),
});

/** `<head>card types among those cards`: the cards the batch trigger of the ability saw (CR 603.2c), never a zone. */
function cardTypesAmongThoseCards(head: string): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`${head} among those cards(?![\\p{L}\\p{N}])`, 'iu')))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'cardTypesAmongThoseCards', span: r.value.span },
      pos: r.pos,
    };
  };
}

/** "the number of card types among those cards", read after "where X is" and "equal to" (`amount/value.ts`). */
export const CARD_TYPES_AMONG_THOSE_VALUE: Parser<IrAmount> = cardTypesAmongThoseCards(
  'the number of card types',
);

/**
 * `amount.for-each-card-type-among-those-cards`: "for each card type among those cards" (CR 205.2a, 603.2c, 608.2c): how many card types the cards that caused a batch trigger have
 * between them (Polluted Cistern: "each opponent loses 1 life for each card type among those cards"). The engine's `cardTypesAmongTriggerCards`. Not read: "for each card type", "for
 * each type among those cards", "among the cards", "among that card", "among those creature cards".
 */
export const AMOUNT_FOR_EACH_CARD_TYPE_AMONG_THOSE_CARDS = defineRule<IrAmount>({
  id: 'amount.for-each-card-type-among-those-cards',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 205.2a (Card Types)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['for each card type among those cards'],
  rejects: [
    'for each card type',
    'for each type among those cards',
    'for each card type among the cards',
    'for each card type among that card',
    'for each card type among those creature cards',
    'for each card types among those cards',
    'for each card type among those cards in your graveyard',
  ],
  parse: cardTypesAmongThoseCards('for each card type'),
});

/**
 * `amount.for-each-different-mana-value`: "for each different mana value among instant and sorcery cards in your graveyard" (Eris, Roar of the Storm, CR 202.3, 608.2c): how many distinct
 * mana values the cards of a zone have between them, each once. The engine's `differentManaValuesAmong`. Not read: "for each mana value", "among permanents you control", "among cards
 * on the battlefield", "among the cards in your graveyard", the plural "mana values", "for each different power".
 */
export const AMOUNT_FOR_EACH_DIFFERENT_MANA_VALUE = defineRule<IrAmount>({
  id: 'amount.for-each-different-mana-value',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 202.3 (Mana Value)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each different mana value among instant and sorcery cards in your graveyard',
    'for each different mana value among cards in your graveyard',
  ],
  rejects: [
    'for each mana value among cards in your graveyard',
    'for each different mana value among permanents you control',
    'for each different mana value among cards on the battlefield',
    'for each different mana value among the cards in your graveyard',
    'for each different mana values among cards in your graveyard',
    'for each different power among cards in your graveyard',
    'for each different mana value',
  ],
  parse: (ctx, pos) => {
    const rule = 'amount.for-each-different-mana-value';
    const r = spanned(
      sequence(literal('for each different mana value among '), counted(rule, true)),
    )(ctx, pos);
    if (!r.ok) return r;
    const of = r.value.value[1];
    if (of.filter.card !== true) return fail(ctx, pos);
    return {
      ok: true,
      value: { kind: 'differentManaValuesAmong', of, span: r.value.span },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-different-power`: "for each different power among creatures you control" (Golden Ratio, CR 208.1, 608.2c): how many distinct powers the permanents of a group have now,
 * each once however many have it (a negative power is a power too). The engine's `differentPowersAmong`. Not read: "for each power", "for each different power" with no group, "among cards in
 * your graveyard", "among the creatures you control", the plural "powers", "for each different toughness".
 */
export const AMOUNT_FOR_EACH_DIFFERENT_POWER = defineRule<IrAmount>({
  id: 'amount.for-each-different-power',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 208.1 (Power/Toughness)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each different power among creatures you control',
    'for each different power among creatures your opponents control',
  ],
  rejects: [
    'for each power among creatures you control',
    'for each different power',
    'for each different power among cards in your graveyard',
    'for each different power among the creatures you control',
    'for each different powers among creatures you control',
    'for each different toughness among creatures you control',
  ],
  parse: (ctx, pos) => {
    const rule = 'amount.for-each-different-power';
    const r = spanned(sequence(literal('for each different power among '), counted(rule, true)))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const of = r.value.value[1];
    if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: { kind: 'differentPowersAmong', of, span: r.value.span },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-creature-type`: "for each creature type among creatures you control" (Valiant Changeling, CR 205.3m, 608.2c): how many distinct creature types the permanents of a group
 * have between them, each once. The engine's `creatureTypesAmong`. Not read: "for each type", "for each creature type" with no group, "among cards in your graveyard", "among the creatures
 * you control", the plural "creature types".
 */
export const AMOUNT_FOR_EACH_CREATURE_TYPE = defineRule<IrAmount>({
  id: 'amount.for-each-creature-type',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 205.3m (Subtypes)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each creature type among creatures you control',
    'for each creature type among creatures your opponents control',
  ],
  rejects: [
    'for each type among creatures you control',
    'for each creature type',
    'for each creature type among cards in your graveyard',
    'for each creature type among the creatures you control',
    'for each creature types among creatures you control',
  ],
  parse: (ctx, pos) => {
    const rule = 'amount.for-each-creature-type';
    const r = spanned(sequence(literal('for each creature type among '), counted(rule, true)))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const of = r.value.value[1];
    // The permanents of the battlefield only: a card of a graveyard or a hand has creature types too, which the engine's count does not read.
    if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: { kind: 'creatureTypesAmong', of, span: r.value.span },
      pos: r.pos,
    };
  },
});

/** `<head>counters among <permanents>`: the kinds of counter the battlefield permanents of a group have between them (CR 122.1). */
function counterKindsAmong(rule: string, head: string): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(sequence(literal(head), counted(rule, true)))(ctx, pos);
    if (!r.ok) return r;
    const of = r.value.value[1];
    // The permanents of the battlefield only: the engine's count reads no counter of a card in another zone.
    if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: { kind: 'counterKindsAmong', of, span: r.value.span },
      pos: r.pos,
    };
  };
}

/** `<head><lands>`: the basic land types the battlefield permanents of a group have between them (CR 205.3i, Domain). */
function basicLandTypesAmong(rule: string, head: string): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(sequence(literal(head), counted(rule, true)))(ctx, pos);
    if (!r.ok) return r;
    const of = r.value.value[1];
    // The permanents of the battlefield only: the engine's count reads the lands in play.
    if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: { kind: 'basicLandTypesAmong', of, span: r.value.span },
      pos: r.pos,
    };
  };
}

/**
 * "the number of planeswalker types among planeswalkers you control" (Tam, the Possibility; CR 205.3j), read after "where X is" and "equal to" (`amount/value.ts`): the planeswalker
 * types the battlefield permanents of a group have between them, each once. The engine's `planeswalkerTypesAmong`.
 */
export const PLANESWALKER_TYPES_AMONG_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    sequence(literal('the number of planeswalker types among '), counted('amount.where-x', true)),
  )(ctx, pos);
  if (!r.ok) return r;
  const of = r.value.value[1];
  // The permanents of the battlefield only: the engine's count reads the planeswalkers in play.
  if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
    return fail(ctx, pos);
  }
  return {
    ok: true,
    value: { kind: 'planeswalkerTypesAmong', of, span: r.value.span },
    pos: r.pos,
  };
};

/** "the number of basic land types among lands you control", read after "where X is" and "equal to" (`amount/value.ts`). */
export const BASIC_LAND_TYPES_AMONG_VALUE: Parser<IrAmount> = basicLandTypesAmong(
  'amount.where-x',
  'the number of basic land types among ',
);

/**
 * `amount.for-each-basic-land-type`: "for each basic land type among lands you control" (Domain: Leyline Binding, Herd Migration; CR 205.3i, 207.2c, 608.2c): how many of the five basic land
 * types the lands of a group have between them, each once. The engine's `basicLandTypesAmong`. Not read: "for each land type", "for each basic land type" with no group, "among cards in your
 * graveyard", "among the lands you control", the plural "basic land types".
 */
export const AMOUNT_FOR_EACH_BASIC_LAND_TYPE = defineRule<IrAmount>({
  id: 'amount.for-each-basic-land-type',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 205.3i (Land Types)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each basic land type among lands you control',
    'for each basic land type among lands your opponents control',
  ],
  rejects: [
    'for each land type among lands you control',
    'for each basic land type',
    'for each basic land type among cards in your graveyard',
    'for each basic land type among the lands you control',
    'for each basic land types among lands you control',
  ],
  parse: basicLandTypesAmong('amount.for-each-basic-land-type', 'for each basic land type among '),
});

/** "the number of different kinds of counters among permanents you control", read after "where X is" and "equal to" (`amount/value.ts`). */
export const COUNTER_KINDS_AMONG_VALUE: Parser<IrAmount> = counterKindsAmong(
  'amount.where-x',
  'the number of different kinds of counters among ',
);

/**
 * `amount.for-each-counter-kind-among`: "for each kind of counter among permanents you control" (Storm of Forms, CR 122.1, 608.2c): how many distinct kinds of counter the permanents of a group have
 * between them, each once however many permanents or counters have it. The engine's `counterKindsAmong`. Not read: "for each counter", "for each kind of counter" with no group,
 * "among cards in your graveyard", "among the permanents you control", the plural "kinds of counter", "for each kind of counter on" (a loop over the kinds, not a count).
 */
export const AMOUNT_FOR_EACH_COUNTER_KIND_AMONG = defineRule<IrAmount>({
  id: 'amount.for-each-counter-kind-among',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each kind of counter among permanents you control',
    'for each kind of counter among creatures you control',
  ],
  rejects: [
    'for each counter among permanents you control',
    'for each kind of counter',
    'for each kind of counter among cards in your graveyard',
    'for each kind of counter among the permanents you control',
    'for each kinds of counter among permanents you control',
    'for each kind of counter on permanents you control',
  ],
  parse: counterKindsAmong('amount.for-each-counter-kind-among', 'for each kind of counter among '),
});

/** "the number of different powers among creatures you control" (Celebrate the Harvest), read after "where X is" and "equal to" (`amount/value.ts`). */
export const DIFFERENT_POWERS_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const rule = 'amount.number-of-different-powers';
  const r = spanned(
    sequence(literal('the number of different powers among '), counted(rule, true)),
  )(ctx, pos);
  if (!r.ok) return r;
  const of = r.value.value[1];
  if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
    return fail(ctx, pos);
  }
  return {
    ok: true,
    value: { kind: 'differentPowersAmong', of: { ...of, rule }, span: r.value.span },
    pos: r.pos,
  };
};

/**
 * `amount.number-of-different-powers`: "the number of different powers among creatures you control" (Celebrate the Harvest, CR 208.1, 608.2c): how many distinct powers the permanents of a
 * group have now, each once however many have it. The engine's `differentPowersAmong`, worked out as the effect resolves. Not read: "the number of powers", "the number of different
 * powers" with no group, "among cards in your graveyard", "among the creatures you control", "the number of different toughnesses".
 */
export const AMOUNT_NUMBER_OF_DIFFERENT_POWERS = defineRule<IrAmount>({
  id: 'amount.number-of-different-powers',
  family: 'amount',
  leading: ['the'],
  cites: ['CR 208.1 (Power/Toughness)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'the number of different powers among creatures you control',
    'the number of different powers among creatures on the battlefield',
  ],
  rejects: [
    'the number of powers among creatures you control',
    'the number of different powers',
    'the number of different powers among cards in your graveyard',
    'the number of different powers among the creatures you control',
    'the number of different toughnesses among creatures you control',
  ],
  parse: DIFFERENT_POWERS_VALUE,
});

export const CARD_TYPES_AMOUNT_RULES = [
  AMOUNT_NUMBER_OF_DIFFERENT_POWERS,
  AMOUNT_FOR_EACH_COUNTER_KIND_AMONG,
  AMOUNT_FOR_EACH_DIFFERENT_POWER,
  AMOUNT_FOR_EACH_CREATURE_TYPE,
  AMOUNT_FOR_EACH_BASIC_LAND_TYPE,
  AMOUNT_FOR_EACH_CARD_TYPE,
  AMOUNT_FOR_EACH_CARD_TYPE_AMONG_THOSE_CARDS,
  AMOUNT_FOR_EACH_DIFFERENT_MANA_VALUE,
];
