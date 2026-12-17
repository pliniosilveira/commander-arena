/**
 * Effect rules of group 4 of the Troyan deck (issue 337): the body of Rashmi, Eternities Crafter, "reveal the top card of your library. You may cast it without paying its
 * mana cost if it's a spell with lesser mana value. If you don't cast it, put it into your hand." The lowering is in `lower/troyan-g4.ts`.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrFlag, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, quietly, spanned } from '../registry';
import { TAKEN_CARD } from './library';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.reveal-top-cast`: "reveal the top card of your library. You may cast it without paying its mana cost if it's a spell with lesser mana value. If you don't cast it,
 * put it into your hand." (CR 701.20a: the card is revealed and stays on top; CR 608.2g, 118.9: it is cast as the effect resolves, with no timing restriction and no mana cost
 * paid; CR 202.3e: its mana value counts an {X} as 0). The three sentences are one instruction, kept together by the segmenter. "Lesser" is relative to the mana value of the
 * spell that caused the ability to trigger, which the lowering reads from the trigger. Not read: another zone or library, a greater or other comparison, "if it's a
 * creature spell", "you may cast it" without the condition, another fate for the card ("onto the battlefield", "on the bottom").
 */
export const EFFECT_REVEAL_TOP_CAST = defineRule<Clauses>({
  id: 'effect.reveal-top-cast',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Costs)',
    'CR 202.3e (Mana Value)',
  ],
  examples: [
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a spell with lesser mana value. if you don't cast it, put it into your hand",
    'reveal the top card of your library. you may cast it without paying its mana cost if it’s a spell with lesser mana value. if you don’t cast it, put it into your hand',
  ],
  rejects: [
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a spell with lesser mana value",
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a spell with greater mana value. if you don't cast it, put it into your hand",
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a creature spell with lesser mana value. if you don't cast it, put it into your hand",
    "reveal the top card of your library. you may cast it without paying its mana cost. if you don't cast it, put it into your hand",
    "reveal the top card of target player's library. you may cast it without paying its mana cost if it's a spell with lesser mana value. if you don't cast it, put it into your hand",
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a spell with lesser mana value. if you don't cast it, put it on the bottom of your library",
    "reveal the top card of your library. you may cast it without paying its mana cost if it's a spell with lesser mana value. if you don't cast it, put it into your hand and draw a card",
    "reveal the top two cards of your library. you may cast it without paying its mana cost if it's a spell with lesser mana value. if you don't cast it, put it into your hand",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /reveal the top card of your library\. you may cast it without paying its mana cost if it['’]s a spell with lesser mana value\. if you don['’]t cast it, put it into your hand(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause('effect.reveal-top-cast', 'revealTopCast', {}, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-top-put-cast-each-type`: "exile the top eight cards of your library. You may put a land card from among them onto the battlefield. Until end of turn, for each
 * nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost." (CR 701.13: the cards are exiled face up; CR 608.2d: the player
 * chooses as the effect comes up; CR 611.2a, 601.2, 118.9: until the end of the turn each card type lets one spell of that type be cast from among the exiled cards without
 * paying its mana cost, at its normal timing). The three sentences are one instruction, kept together by the segmenter ("them" and "the exiled cards" are the cards the first
 * one exiled). The clauses are written in the order the engine runs them: the permission names the cards the exile moved, which the choice of a land would replace as `moved`; the
 * land chosen is no longer in exile, so it has no permission, and the choice and the permission do not affect each other. Not read: a card that is not the exile of the top of your
 * library, one card, a card put into the hand, another duration or kind of card ("for each card type", "a creature spell"), a mana cost paid.
 */
export const EFFECT_EXILE_TOP_PUT_CAST_EACH_TYPE = defineRule<Clauses>({
  id: 'effect.exile-top-put-cast-each-type',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 611.2a (Continuous Effects)',
    'CR 601.2 (Casting Spells)',
    'CR 118.9 (Costs)',
  ],
  examples: [
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    'exile the top four cards of your library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
  ],
  rejects: [
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield',
    'exile the top eight cards of your library. you may put a land card from among them into your hand. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield. until end of turn, for each card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards',
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield. until your next turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    'exile the top card of your library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    "exile the top eight cards of target player's library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost",
    'exile the top eight cards of your library. you may put two land cards from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost',
    'exile the top eight cards of your library. you may put a land card from among them onto the battlefield. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-top-put-cast-each-type';
    const r = sequence(
      pattern(/exile the top /iu),
      spanned(satisfy(quantity, (n) => n >= 2)),
      pattern(/ cards of your library\. you may put /iu),
      TAKEN_CARD,
      pattern(
        / from among them onto the battlefield\. until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, counted, , objects] = r.value;
    const span = { start: pos, end: r.pos };
    const count: IrAmount = { kind: 'number', value: counted.value, span: counted.span };
    const may: IrFlag = { kind: 'flag', value: true, span, rule: id };
    return {
      ok: true,
      value: [
        makeClause(id, 'exileTop', { count }, span),
        makeClause(id, 'mayCastEachType', {}, span),
        makeClause(id, 'putFromAmongExiled', { objects, may }, span),
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: the words "reveal the top" and "exile the top" start other rules' lines, which must stop where they always did. */
/**
 * `effect.reveal-top-cast-shared-type`: "reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without
 * paying its mana cost. If you don't cast it, put it on the bottom of your library." (Descendants' Path, CR 701.20a, 205.3m, 608.2g, 118.9: the card is revealed and stays on top; when
 * it is a creature card with a creature type in common with a creature of the controller's it may be cast as the effect resolves; otherwise, or when it is not cast, it goes on the bottom).
 * The three sentences are one instruction, kept together by the segmenter. Not read: another kind of card or type, "a creature an opponent controls", another place for the card, a
 * mana cost paid, "if you don't cast it" with any other fate, more instructions after it.
 */
export const EFFECT_REVEAL_TOP_CAST_SHARED_TYPE = defineRule<Clauses>({
  id: 'effect.reveal-top-cast-shared-type',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 205.3m (Subtypes)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Costs)',
  ],
  examples: [
    "reveal the top card of your library. if it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library",
    'reveal the top card of your library. if it’s a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don’t cast it, put it on the bottom of your library',
  ],
  rejects: [
    "reveal the top card of your library. if it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost",
    "reveal the top card of your library. if it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don't cast it, put it into your hand",
    "reveal the top card of your library. if it's an artifact card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library",
    "reveal the top card of your library. if it's a creature card that shares a creature type with a creature an opponent controls, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library",
    "reveal the top card of your library. if it's a creature card, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library",
    "reveal the top card of target player's library. if it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library",
    "reveal the top card of your library. if it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. if you don't cast it, put it on the bottom of your library and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /reveal the top card of your library\. if it['’]s a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost\. if you don['’]t cast it, put it on the bottom of your library(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const flag: IrFlag = {
      kind: 'flag',
      value: true,
      span,
      rule: 'effect.reveal-top-cast-shared-type',
    };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-top-cast-shared-type',
          'revealTopCastSharedType',
          { creatureSharingType: flag },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.reveal-top-cast-at-most-land-draw`: "reveal the top card of your library. You may cast that card without paying its mana cost if that spell's mana value is equal to or less
 * than the number of differently named lands you control. If it's a land card, you may put it onto the battlefield tapped. If that card is still on top of your library, draw a card."
 * (Commander Spock; CR 701.20a: the card is revealed and stays on top; CR 608.2g, 118.9: a spell is cast as the effect resolves; CR 202.3e: an {X} counts as 0; CR 608.2d, 110.2a: a land
 * is put onto the battlefield under the controller's control; CR 121.1: the draw is a draw). The four sentences are one instruction, kept together by the segmenter. The engine's
 * `revealTopCast` with `manaValueAtMost`, `landEntersTapped` and `otherwiseTo` `draw`. Not read: another limit, another count, another library, another fate for a land or for the card.
 */
export const EFFECT_REVEAL_TOP_CAST_AT_MOST_LAND_DRAW = defineRule<Clauses>({
  id: 'effect.reveal-top-cast-at-most-land-draw',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 202.3e (Mana Value)',
    'CR 110.2a (Permanents)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: [
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card",
    'reveal the top card of your library. you may cast that card without paying its mana cost if that spell’s mana value is equal to or less than the number of differently named lands you control. if it’s a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card',
  ],
  rejects: [
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped",
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card",
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card",
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it into your hand. if that card is still on top of your library, draw a card",
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, put it into your hand",
    "reveal the top card of target player's library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card",
    "reveal the top card of your library. you may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you control. if it's a land card, you may put it onto the battlefield tapped. if that card is still on top of your library, draw a card and gain 1 life",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /reveal the top card of your library\. you may cast that card without paying its mana cost if that spell['’]s mana value is equal to or less than /iu,
      ),
      family<IrAmount>('amount', { only: ['amount.number-of-different-names'] }),
      pattern(
        /\. if it['’]s a land card, you may put it onto the battlefield tapped\. if that card is still on top of your library, draw a card(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-top-cast-at-most-land-draw',
          'revealTopCastAtMostLandDraw',
          { limit: r.value[1] },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.reveal-top-cast-odd-draw`: "reveal the top card of your library. You may cast it without paying its mana cost if its mana value is odd. If you don't cast it, draw a card."
 * (Yennett, Cryptic Sovereign; CR 701.20a: the card is revealed and stays on top; CR 608.2g, 118.9: a spell is cast as the effect resolves; CR 202.3: a mana value is odd or even, zero
 * being even, so a land card is never cast; CR 121.1: the draw is a draw). Three sentences that the segmenter keeps together. The engine's `revealTopCast` with `ifMatches` of an odd
 * mana value and `otherwiseTo` `draw` (the card is still on top when it was not cast). Not read: even, another library, another fate, anything after the draw.
 */
export const EFFECT_REVEAL_TOP_CAST_ODD_DRAW = defineRule<Clauses>({
  id: 'effect.reveal-top-cast-odd-draw',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: [
    "reveal the top card of your library. you may cast it without paying its mana cost if its mana value is odd. if you don't cast it, draw a card",
    'reveal the top card of your library. you may cast it without paying its mana cost if its mana value is odd. if you don’t cast it, draw a card',
  ],
  rejects: [
    "reveal the top card of your library. you may cast it without paying its mana cost if its mana value is even. if you don't cast it, draw a card",
    'reveal the top card of your library. you may cast it without paying its mana cost if its mana value is odd',
    "reveal the top card of your library. you may cast it without paying its mana cost if its mana value is odd. if you don't cast it, put it into your hand",
    "reveal the top card of target player's library. you may cast it without paying its mana cost if its mana value is odd. if you don't cast it, draw a card",
    "reveal the top card of your library. you may cast it without paying its mana cost if its mana value is odd. if you don't cast it, draw a card and gain 1 life",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /reveal the top card of your library\. you may cast it without paying its mana cost if its mana value is odd\. if you don['’]t cast it, draw a card(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-top-cast-odd-draw',
          'revealTopCastOddDraw',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.reveal-top-become-copy`: "you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has
 * flying." (Vesuvan Drifter; CR 701.20a: the card is revealed and stays on top; CR 707.2, 707.9b, 613.2a: a layer 1 effect gives the permanent the copiable values of the card, plus the
 * flying the text adds; CR 611.2a). Two sentences that the segmenter keeps together. The engine's `may` of `revealTop` whose `onMatch` is a `becomeCopy` of the card revealed. Not
 * read: another card type, another keyword or none, another duration, another library, a reveal that is not optional.
 */
export const EFFECT_REVEAL_TOP_BECOME_COPY = defineRule<Clauses>({
  id: 'effect.reveal-top-become-copy',
  family: 'effect',
  leading: ['reveal', 'you'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    // The "you may" at the start of a whole ability is the ability's own, read before this rule.
    'reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying',
    'you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying',
  ],
  rejects: [
    'you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn',
    'you may reveal the top card of your library. If you reveal a land card this way, ~ becomes a copy of that card until end of turn, except it has flying',
    'you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has haste',
    'you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card, except it has flying',
    "you may reveal the top card of target player's library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying",
    'you may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(you may )?reveal the top card of your library\. if you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            'effect.reveal-top-become-copy',
            'revealTopBecomeCopy',
            {},
            { start: pos, end: r.pos },
          ),
          ...(r.value[1] === undefined ? {} : { optional: true }),
        },
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exchange-life-create-horror`: "two target players exchange life totals. You create an X/X colorless Horror artifact creature token, where X is the difference between those
 * players' life totals." (Profane Transfusion; CR 119.7, 119.8: exchanging life totals gains or loses the difference for each player; CR 111.4, 208.2: the token's size is read as it is
 * created). Two sentences that the segmenter keeps together. The engine's `exchangeLifeTotals` of two target players and a `createToken` sized by `lifeTotalDifference` of the same two.
 * Not read: one target player, another token, another creator, another difference.
 */
export const EFFECT_EXCHANGE_LIFE_CREATE_HORROR = defineRule<Clauses>({
  id: 'effect.exchange-life-create-horror',
  family: 'effect',
  leading: ['two'],
  cites: [
    'CR 119.7 (Life)',
    'CR 119.8 (Life)',
    'CR 111.4 (Tokens)',
    'CR 208.2 (Power and Toughness)',
  ],
  examples: [
    "two target players exchange life totals. You create an X/X colorless Horror artifact creature token, where X is the difference between those players' life totals",
  ],
  rejects: [
    "target player exchanges life totals with you. You create an X/X colorless Horror artifact creature token, where X is the difference between those players' life totals",
    "two target players exchange life totals. You create an X/X black Horror creature token, where X is the difference between those players' life totals",
    "two target players exchange life totals. You create an X/X colorless Horror artifact creature token, where X is the difference between those players' life totals and draw a card",
    'two target players exchange life totals',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /two target players exchange life totals\. you create an x\/x colorless horror artifact creature token, where x is the difference between those players['’] life totals(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exchange-life-create-horror',
          'exchangeLifeCreateHorror',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.reveal-random-exile-cast-or-return`: "target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it without paying its
 * mana cost for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand." (Planeswalker's Mischief; CR 701.20a, 406.3, 601.2,
 * 118.9, 603.7, 603.7c, 400.7): four sentences that the segmenter keeps together. The engine's `revealRandomFromHand` of the target opponent whose `onMatch` exiles the card, lets the
 * controller cast it free while it stays exiled (`mayPlay`) and returns it to its owner's hand at the next end step (a delayed `moveToZone` of the card as it is now: once cast it is a
 * new object and is not found). Not read: another type, another player, another way to cast it, another step, a card chosen rather than random.
 */
export const EFFECT_REVEAL_RANDOM_EXILE_CAST_OR_RETURN = defineRule<Clauses>({
  id: 'effect.reveal-random-exile-cast-or-return',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 406.3 (Exile)',
    'CR 118.9 (Alternative Costs)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 400.7 (Zone changes)',
  ],
  examples: [
    "target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it without paying its mana cost for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand",
  ],
  rejects: [
    "target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it",
    "target opponent reveals a card at random from their hand. If it's a creature card, exile it. You may cast it without paying its mana cost for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand",
    "target player reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it without paying its mana cost for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand",
    "target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it without paying its mana cost for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand and draw a card",
    "target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it for as long as it remains exiled. At the beginning of the next end step, if you haven't cast it, return it to its owner's hand",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /target opponent reveals a card at random from their hand\. if it['’]s an instant or sorcery card, exile it\. you may cast it without paying its mana cost for as long as it remains exiled\. at the beginning of the next end step, if you haven['’]t cast it, return it to its owner['’]s hand(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-random-exile-cast-or-return',
          'revealRandomExileCastOrReturn',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.guess-mana-value-cast`: "choose a card in your hand. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card
 * without paying its mana cost." (Master of Predicaments; CR 608.2d, 202.3, 608.2g, 118.9): three sentences that the segmenter keeps together, in the trigger about combat damage to a
 * player ("that player" is the player who was damaged). The engine's `chooseObjects` of a card in the controller's hand, then a `chooseOne` the damaged player makes (greater than 4, or
 * not), whose options each do the free cast when the guess was wrong, read from the mana value of the card chosen. Not read: another number, another zone, a guess about something else,
 * a cast with a cost, another player guessing.
 */
export const EFFECT_GUESS_MANA_VALUE_CAST = defineRule<Clauses>({
  id: 'effect.guess-mana-value-cast',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 202.3 (Mana Value)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    "choose a card in your hand. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card without paying its mana cost",
  ],
  rejects: [
    "choose a card in your hand. That player guesses whether the card's mana value is greater than 4",
    "choose a card in your hand. That player guesses whether the card's mana value is greater than 5. If the player guessed wrong, you may cast the card without paying its mana cost",
    "choose a card in your graveyard. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card without paying its mana cost",
    "choose a card in your hand. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card",
    "choose a card in your hand. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card without paying its mana cost and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /choose a card in your hand\. that player guesses whether the card['’]s mana value is greater than 4\. if the player guessed wrong, you may cast the card without paying its mana cost(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.guess-mana-value-cast',
          'guessManaValueCast',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.player-chooses-step-to-skip`: "that player chooses draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase this turn."
 * (Fatespinner; CR 614.10, 500.2, 504.1, 505.1, 506.1): two sentences the segmenter keeps together, in a trigger that names a player ("that player"). The engine's `chooseOne` made by
 * that player, whose options each `skipThisTurn` the draw step, both main phases or the combat phase. Not read: another list of parts, another player choosing, "next turn".
 */
export const EFFECT_PLAYER_CHOOSES_STEP_TO_SKIP = defineRule<Clauses>({
  id: 'effect.player-chooses-step-to-skip',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 614.10 (Skip Effects)',
    'CR 500.2 (Phases and Steps)',
    'CR 504.1 (Draw Step)',
    'CR 505.1 (Main Phase)',
    'CR 506.1 (Combat Phase)',
  ],
  examples: [
    'that player chooses draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase this turn',
  ],
  rejects: [
    'that player chooses draw step, main phase, or combat phase',
    'that player chooses draw step, main phase, or end step. The player skips each instance of the chosen step or phase this turn',
    'you choose draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase this turn',
    'that player chooses draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase next turn',
    'that player chooses draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase this turn and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /that player chooses draw step, main phase, or combat phase\. the player skips each instance of the chosen step or phase this turn(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.player-chooses-step-to-skip',
          'playerChoosesStepToSkip',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exchange-text-boxes`: "choose two target creatures. For as long as ~ remains on the battlefield, exchange the text boxes of those creatures." (Exchange of Words; CR 612.5, 613.1c,
 * 611.2b, 115.1): the two sentences the segmenter keeps together, in a trigger. The engine's `exchangeTextBoxes` of one target slot of two creatures. Not read: another number of
 * creatures, "up to", another duration, "until end of turn", anything after "those creatures".
 */
export const EFFECT_EXCHANGE_TEXT_BOXES = defineRule<Clauses>({
  id: 'effect.exchange-text-boxes',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 612.5 (Text-Changing Effects)',
    'CR 613.1c (Interaction of Continuous Effects)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    'choose two target creatures. For as long as ~ remains on the battlefield, exchange the text boxes of those creatures',
  ],
  rejects: [
    'choose two target creatures',
    'choose up to two target creatures. For as long as ~ remains on the battlefield, exchange the text boxes of those creatures',
    'choose two target creatures. Until end of turn, exchange the text boxes of those creatures',
    'choose two target creatures. For as long as ~ remains on the battlefield, exchange the text boxes of those creatures and draw a card',
  ],
  parse: single(
    'effect.exchange-text-boxes',
    map(
      sequence(
        literal('choose '),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
          (noun) =>
            noun.plural && !noun.upTo && noun.count?.kind === 'number' && noun.count.value === 2,
        ),
        pattern(
          /\. for as long as ~ remains on the battlefield, exchange the text boxes of those creatures(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
        ),
      ),
      ([, objects]) => objects,
    ),
    (objects) => ({ verb: 'exchangeTextBoxes', args: { objects } }),
  ),
});

/**
 * `effect.block-same-sector`: "creatures in each sector can be blocked this turn only by creatures in the same sector" (Space Beleren +1; Space sculptor): the engine's
 * `blockSameSector`, until end of turn. Not read: another duration, a part of the sectors, "can't be blocked".
 */
export const EFFECT_BLOCK_SAME_SECTOR = defineRule<Clauses>({
  id: 'effect.block-same-sector',
  family: 'effect',
  leading: ['creatures'],
  cites: ['CR 509.1b (Declare Blockers Step)'],
  examples: [
    'creatures in each sector can be blocked this turn only by creatures in the same sector',
  ],
  rejects: [
    'creatures in each sector can be blocked only by creatures in the same sector',
    'creatures in each sector can be blocked this turn only by creatures in another sector',
    'creatures in the alpha sector can be blocked this turn only by creatures in the same sector',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /creatures in each sector can be blocked this turn only by creatures in the same sector(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause('effect.block-same-sector', 'blockSameSector', {}, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.counter-each-in-chosen-sector` and `effect.destroy-all-in-chosen-sector`: "put a +1/+1 counter on each creature in the sector of your choice" and "destroy all creatures in the
 * sector of your choice" (Space Beleren -1 and -5; Space sculptor): the sector is chosen as the ability resolves (a `chooseOne` of the three sectors), then every creature in it gets the counter or is
 * destroyed. Not read: another counter, "up to", the sector another player chooses, anything after "your choice".
 */
export const EFFECT_COUNTER_EACH_IN_CHOSEN_SECTOR = defineRule<Clauses>({
  id: 'effect.counter-each-in-chosen-sector',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['put a +1/+1 counter on each creature in the sector of your choice'],
  rejects: [
    'put a +1/+1 counter on each creature in the alpha sector',
    'put a -1/-1 counter on each creature in the sector of your choice',
    'put a +1/+1 counter on each creature in the sector of your choice and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /put a \+1\/\+1 counter on each creature in the sector of your choice(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.counter-each-in-chosen-sector',
          'counterEachInChosenSector',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const EFFECT_DESTROY_ALL_IN_CHOSEN_SECTOR = defineRule<Clauses>({
  id: 'effect.destroy-all-in-chosen-sector',
  family: 'effect',
  leading: ['destroy'],
  cites: ['CR 701.8 (Destroy)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['destroy all creatures in the sector of your choice'],
  rejects: [
    'destroy all creatures in the alpha sector',
    "destroy all creatures in the sector of an opponent's choice",
    'destroy all creatures in the sector of your choice and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /destroy all creatures in the sector of your choice(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.destroy-all-in-chosen-sector',
          'destroyAllInChosenSector',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.reveal-top-highest-changes-targets`: "each player reveals the top card of their library. The player who reveals the card with the greatest mana value may change the target or
 * targets. If two or more cards are tied for greatest, the target or targets remain unchanged. Changing targets this way doesn't trigger abilities of permanents named Psychic Battle."
 * (Psychic Battle; CR 701.20a, 202.3, 115.7d, 603.2): the four sentences the segmenter keeps together, in the trigger about a player choosing targets (the spell or ability is the
 * subject). The engine's `revealTopHighestChangesTargets`; a change of targets never triggers `choosesTargets` abilities, so the last sentence needs no more than the effect.
 * Not read: another comparison, a different tie rule, a different name in the last sentence.
 */
export const EFFECT_REVEAL_TOP_HIGHEST_CHANGES_TARGETS = defineRule<Clauses>({
  id: 'effect.reveal-top-highest-changes-targets',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 202.3 (Mana Value)',
    'CR 115.7d (Changing Targets)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    "each player reveals the top card of their library. The player who reveals the card with the greatest mana value may change the target or targets. If two or more cards are tied for greatest, the target or targets remain unchanged. Changing targets this way doesn't trigger abilities of permanents named Psychic Battle",
  ],
  rejects: [
    'each player reveals the top card of their library',
    "each player reveals the top card of their library. The player who reveals the card with the least mana value may change the target or targets. If two or more cards are tied for greatest, the target or targets remain unchanged. Changing targets this way doesn't trigger abilities of permanents named Psychic Battle",
    "each player reveals the top card of their library. The player who reveals the card with the greatest mana value may change the target or targets. If two or more cards are tied for greatest, the target or targets remain unchanged. Changing targets this way doesn't trigger abilities of permanents named Psychic Battle and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each player reveals the top card of their library\. the player who reveals the card with the greatest mana value may change the target or targets\. if two or more cards are tied for greatest, the target or targets remain unchanged\. changing targets this way doesn['’]t trigger abilities of permanents named (?!(?:and|then)(?![\p{L}\p{N}]))[\p{L}'’~-]+(?:\s+(?!(?:and|then)(?![\p{L}\p{N}]))[\p{L}'’~-]+)*(?![\p{L}\p{N}'’~-])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.reveal-top-highest-changes-targets',
          'revealTopHighestChangesTargets',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const TROYAN_G4_EFFECT_RULES = [
  quietly(EFFECT_REVEAL_TOP_HIGHEST_CHANGES_TARGETS),
  quietly(EFFECT_GUESS_MANA_VALUE_CAST),
  quietly(EFFECT_PLAYER_CHOOSES_STEP_TO_SKIP),
  quietly(EFFECT_EXCHANGE_TEXT_BOXES),
  quietly(EFFECT_BLOCK_SAME_SECTOR),
  quietly(EFFECT_COUNTER_EACH_IN_CHOSEN_SECTOR),
  quietly(EFFECT_DESTROY_ALL_IN_CHOSEN_SECTOR),
  quietly(EFFECT_REVEAL_RANDOM_EXILE_CAST_OR_RETURN),
  quietly(EFFECT_EXCHANGE_LIFE_CREATE_HORROR),
  quietly(EFFECT_REVEAL_TOP_BECOME_COPY),
  quietly(EFFECT_REVEAL_TOP_CAST_ODD_DRAW),
  quietly(EFFECT_REVEAL_TOP_CAST),
  quietly(EFFECT_REVEAL_TOP_CAST_SHARED_TYPE),
  quietly(EFFECT_REVEAL_TOP_CAST_AT_MOST_LAND_DRAW),
  quietly(EFFECT_EXILE_TOP_PUT_CAST_EACH_TYPE),
];
