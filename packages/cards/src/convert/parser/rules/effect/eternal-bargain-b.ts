/**
 * Effect rules of the Eternal Bargain deck, group B: Serene Master's exchange of power, Order of Succession's choices around the table, Lim-Dûl's Vault's look paid for with life and
 * Tempt with Immortality's tempting offer of returns. The segmenter keeps the sentences of each together (`segment-peace-offering.ts`, `segment-look-pay-life.ts`).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const END = '(?![\\p{L}\\p{N}])';

const EXCHANGE_ID = 'effect.exchange-power-until-combat';

/**
 * `effect.exchange-power-until-combat`: "exchange its power and the power of target creature it's blocking until end of combat" (Serene Master; CR 701.12g, 613.4b, 500.5a): the
 * engine's `exchangePower` of the permanent with the ability ("its") and the target, for the combat. Not read: toughness, another creature than the one it blocks, another duration.
 */
export const EFFECT_EXCHANGE_POWER = defineRule<Clauses>({
  id: EXCHANGE_ID,
  family: 'effect',
  leading: ['exchange'],
  cites: ['CR 701.12g (Exchange)', 'CR 613.4b (Layers)', 'CR 500.5a (General)'],
  examples: [
    "exchange its power and the power of target creature it's blocking until end of combat",
    "exchange ~'s power and the power of target creature it's blocking until end of combat",
  ],
  rejects: [
    "exchange its power and the power of target creature it's blocking",
    "exchange its toughness and the toughness of target creature it's blocking until end of combat",
    'exchange its power and the power of target creature until end of combat',
    "exchange its power and the power of target creature it's blocking until end of turn",
    "exchange their power and the power of target creature it's blocking until end of combat",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/exchange (?:its|~['’]s) power and the power of /iu),
      family<IrNoun>('noun', { only: ['noun.target-creature-it-blocks'] }),
      literal(' until end of combat'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(EXCHANGE_ID, 'exchangePower', { objects }, span)],
      pos: r.pos,
    };
  },
});

const ORDER_ID = 'effect.each-player-chooses-next-players-creature';

/**
 * `effect.each-player-chooses-next-players-creature`: Order of Succession's three sentences (CR 101.4, 608.2d, 613.1b): "choose left or right. Starting with you and proceeding in the
 * chosen direction, each player chooses a creature controlled by the next player in that direction. Each player gains control of the creature they chose." The engine's `chooseOne` of
 * the two directions, each an `eachPlayerChoosesFromNext` of a creature. Not read: another kind of permanent, "up to", a duration.
 */
export const EFFECT_ORDER_OF_SUCCESSION = defineRule<Clauses>({
  id: ORDER_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 101.4 (General)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 613.1b (Layers)'],
  examples: [
    'choose left or right. Starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player in that direction. Each player gains control of the creature they chose',
  ],
  rejects: [
    'choose left or right. Starting with you and proceeding in the chosen direction, each player chooses a land controlled by the next player in that direction. Each player gains control of the land they chose',
    'choose left or right. Starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player in that direction',
    'choose left or right',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `choose left or right\\. starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player in that direction\\. each player gains control of the creature they chose${END}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ORDER_ID, 'eachPlayerChoosesFromNext', {}, span)],
      pos: r.pos,
    };
  },
});

const VAULT_ID = 'effect.look-pay-life-redraw';
const COUNT = `(\\d+|${NUMBER_WORDS.join('|')})`;
const VAULT_PATTERN = new RegExp(
  `look at the top ${COUNT} cards of your library\\. as many times as you choose, you may pay ${COUNT} life, put those cards on the bottom of your library in any order, then look at the top \\1 cards of your library\\. then shuffle and put the last cards you looked at this way on top in any order${END}`,
  'iu',
);

/** A number as digits or as a word. */
const numberOf = (word: string): number =>
  /^\d+$/.test(word)
    ? Number(word)
    : (NUMBER_WORDS as readonly string[]).indexOf(word.toLowerCase()) + 1;

/**
 * `effect.look-pay-life-redraw`: Lim-Dûl's Vault (CR 119.4, 701.24, 401.4): "look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those
 * cards on the bottom of your library in any order, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order."
 * The engine's `lookPayLifeRedraw`. Not read: another payment, another number of cards the second time, the graveyard.
 */
export const EFFECT_LOOK_PAY_LIFE_REDRAW = defineRule<Clauses>({
  id: VAULT_ID,
  family: 'effect',
  leading: ['look'],
  cites: ['CR 119.4 (Life)', 'CR 701.24 (Shuffle)', 'CR 401.4 (Library)'],
  examples: [
    'look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those cards on the bottom of your library in any order, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order',
  ],
  rejects: [
    'look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those cards on the bottom of your library in any order, then look at the top four cards of your library. Then shuffle and put the last cards you looked at this way on top in any order',
    'look at the top five cards of your library. You may pay 1 life, put those cards on the bottom of your library in any order, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order',
    'look at the top five cards of your library. As many times as you choose, you may pay 1 life, put those cards into your graveyard, then look at the top five cards of your library. Then shuffle and put the last cards you looked at this way on top in any order',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(VAULT_PATTERN))(ctx, pos);
    if (!r.ok) return r;
    const [, count = '', life = ''] = r.value.value;
    const number = (value: number): IrArg => ({
      kind: 'number',
      value,
      span: r.value.span,
    });
    return {
      ok: true,
      value: [
        makeClause(
          VAULT_ID,
          'lookPayLifeRedraw',
          { count: number(numberOf(count)), life: number(numberOf(life)) },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const TEMPT_ID = 'effect.tempting-offer-return';

/**
 * `effect.tempting-offer-return`: Tempt with Immortality's three sentences (CR 101.4, 608.2d; the rulings of 2013-10-17): "return a creature card from your graveyard to the
 * battlefield. Each opponent may return a creature card from their graveyard to the battlefield. For each opponent who does, return a creature card from your graveyard to the
 * battlefield." The engine's return of one, then each opponent's choice (`eachPlayerMayPutFromHand` of a graveyard), then the return again once for each who did. Not read: another
 * card type, another zone.
 */
export const EFFECT_TEMPTING_OFFER_RETURN = defineRule<Clauses>({
  id: TEMPT_ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 101.4 (General)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'return a creature card from your graveyard to the battlefield. Each opponent may return a creature card from their graveyard to the battlefield. For each opponent who does, return a creature card from your graveyard to the battlefield',
  ],
  rejects: [
    'return a creature card from your graveyard to the battlefield. Each opponent may return a creature card from their graveyard to the battlefield',
    'return a creature card from your graveyard to the battlefield. Each opponent may return a land card from their graveyard to the battlefield. For each opponent who does, return a creature card from your graveyard to the battlefield',
    'return a creature card from your graveyard to the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = map(
      pattern(
        new RegExp(
          `return a creature card from your graveyard to the battlefield\\. each opponent may return a creature card from their graveyard to the battlefield\\. for each opponent who does, return a creature card from your graveyard to the battlefield${END}`,
          'iu',
        ),
      ),
      () => null,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(TEMPT_ID, 'temptingOfferReturn', {}, span)],
      pos: r.pos,
    };
  },
});

export const ETERNAL_BARGAIN_B_EFFECT_RULES = [
  EFFECT_EXCHANGE_POWER,
  EFFECT_ORDER_OF_SUCCESSION,
  EFFECT_LOOK_PAY_LIFE_REDRAW,
  EFFECT_TEMPTING_OFFER_RETURN,
];
