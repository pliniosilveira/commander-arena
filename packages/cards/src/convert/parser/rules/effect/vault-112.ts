/**
 * Effect rules of Vault 112: Sadistic Simulation, chapter III: "Pay any amount of {E}. If you paid one or more {E} this way, shuffle your library, then exile that many cards from the top.
 * You may play one of those cards without paying its mana cost." (CR 107.14, 701.13, 608.2g, 118.9, 305.1). The payment is `effect.pay-energy-any`, the condition `condition.if-you-paid-energy`.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { BOUNDARY, flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const THAT_MANY_ID = 'effect.exile-that-many-from-top';

/**
 * `effect.exile-that-many-from-top`: "exile that many cards from the top" (CR 701.13, 401.1, 608.2c): the controller exiles from the top of their own library as many cards as the earlier
 * instruction counted ("that many"; the lowering reads it only after a payment of energy). Not read: another library, "of your library" (which says whose it is), "face down", a number.
 */
export const EFFECT_EXILE_THAT_MANY_FROM_TOP = defineRule<Clauses>({
  id: THAT_MANY_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['exile that many cards from the top', 'Exile that many cards from the top'],
  rejects: [
    'exile that many cards',
    'exile that many cards from the bottom',
    'exile that many cards from the top of target player’s library',
    'exile that many cards from the top face down',
    'exile that much cards from the top',
    'exile those cards from the top',
    'exile that many card from the top',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`exile that many cards from the top${BOUNDARY}(?! of\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const count: IrAmount = {
      kind: 'thisWay',
      what: 'sacrificed',
      words: [],
      thatMany: true,
      span,
    };
    return {
      ok: true,
      value: [makeClause(THAT_MANY_ID, 'exileTop', { count }, span)],
      pos: r.pos,
    };
  },
});

const PLAY_ID = 'effect.play-one-of-those-free';

/**
 * `effect.play-one-of-those-free`: "you may play one of those cards without paying its mana cost", "play one of those cards without paying its mana cost" (inside a triggered ability the "you may" is the ability's, which makes the clause optional; CR 608.2g, 118.9, 305.1): as the effect resolves the controller may choose one of the cards
 * the instruction before it exiled and play it (a land as a land play, a spell cast) without paying its mana cost. The engine's `castFree` of `moved` with `play`. Not read: "cast", "this turn" or
 * another duration, another number of cards, a cost, a trailing instruction.
 */
export const EFFECT_PLAY_ONE_OF_THOSE_FREE = defineRule<Clauses>({
  id: PLAY_ID,
  family: 'effect',
  leading: ['you', 'play'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 305.1 (Lands)',
  ],
  examples: [
    'you may play one of those cards without paying its mana cost',
    'play one of those cards without paying its mana cost',
  ],
  rejects: [
    'you may cast one of those cards without paying its mana cost',
    'you may play one of those cards',
    'you may play those cards without paying their mana costs',
    'you may play two of those cards without paying their mana costs',
    'you may play one of those cards without paying its mana cost this turn',
    'you may play one of those cards without paying its mana cost and draw a card',
    'you play one of those cards without paying its mana cost',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:you may )?play one of those cards without paying its mana cost${BOUNDARY}(?! this turn| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    // Said with "you may" the clause is an offer in itself; without, the ability's own "you may" makes it optional and the lowering asks for one of the two.
    const written = /^you may /iu.test(r.value.value[0] ?? '');
    return {
      ok: true,
      value: [
        makeClause(
          PLAY_ID,
          'playOneFree',
          { mayWritten: flag(PLAY_ID, written, r.value.span) },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const VAULT_112_EFFECT_RULES = [
  EFFECT_EXILE_THAT_MANY_FROM_TOP,
  EFFECT_PLAY_ONE_OF_THOSE_FREE,
].map(quietly);
