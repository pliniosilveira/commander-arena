/**
 * The effects that put cards from the top of your own library somewhere and keep the rest together with them in one instruction: "reveal the top five cards of your library. Put a land
 * card from among them onto the battlefield and the rest into your graveyard" (Cavalier of Thorns), "look at the top X cards of your library, where X is that creature's power. If you
 * do, put one of those cards on top of your library and the rest on the bottom of your library in any order" (Cream of the Crop) and "look at the top card of your library. If it's a
 * land card, you may put it onto the battlefield tapped. If you don't put the card onto the battlefield, put it into your hand" (Risen Reef). All three are the engine's `lookAtTop`;
 * the sentences are kept together by `splitSentences` (`segment.ts`).
 */
import { choice, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrArg } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { TAKEN_CARD } from './library';
import { type Clauses, single } from './operands';

/** A number of cards: digits or a word from one to ten (X is not read). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/**
 * `effect.reveal-put-one-battlefield`: "reveal the top five cards of your library. Put a land card from among them onto the battlefield and the rest into your graveyard" (CR 701.20a:
 * every one of the cards is shown to all players, 701.20b: they stay in the library until they move, 608.2c: a card that must be put is put whenever one matches, so there is no "you
 * may"; with none of the kind among them everything goes into the graveyard). The engine's `lookAtTop` with `revealAll` and a `take` of one card (`min` 1) onto the battlefield
 * untapped. The kind is what `effect.look-take` reads. Not read: a count of fewer than two cards or X, another library, a card "you may" put, the card put tapped, more than one card,
 * another place for the card or for the rest.
 */
export const EFFECT_REVEAL_PUT_ONE_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.reveal-put-one-battlefield',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Reveal the top five cards of your library. Put a land card from among them onto the battlefield and the rest into your graveyard',
    'reveal the top four cards of your library. put a creature card from among them onto the battlefield and the rest into your graveyard',
    'reveal the top three cards of your library. put a permanent card from among them onto the battlefield and the rest into your graveyard',
  ],
  rejects: [
    'reveal the top five cards of your library. put a land card from among them onto the battlefield',
    'reveal the top five cards of your library. you may put a land card from among them onto the battlefield and the rest into your graveyard',
    'reveal the top five cards of your library. put a land card from among them onto the battlefield tapped and the rest into your graveyard',
    'reveal the top five cards of your library. put a land card from among them into your hand and the rest into your graveyard',
    'reveal the top five cards of your library. put a land card from among them onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal the top five cards of your library. put two land cards from among them onto the battlefield and the rest into your graveyard',
    'reveal the top one card of your library. put a land card from among them onto the battlefield and the rest into your graveyard',
    'reveal the top x cards of your library. put a land card from among them onto the battlefield and the rest into your graveyard',
    'reveal the top five cards of target player’s library. put a land card from among them onto the battlefield and the rest into your graveyard',
  ],
  parse: single(
    'effect.reveal-put-one-battlefield',
    sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' cards of your library. put '),
      TAKEN_CARD,
      pattern(
        new RegExp(
          ` from among them onto the battlefield and the rest into your graveyard${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, count, , take]) => ({ verb: 'revealPutOneBattlefield', args: { count, take } }),
  ),
});

/**
 * `effect.look-top-x-one-on-top`: "look at the top X cards of your library, where X is that creature's power. If you do, put one of those cards on top of your library and the rest on
 * the bottom of your library in any order" (CR 401.2: the order of a library is hidden, 401.4: the owner arranges cards put on the bottom at the same time, 701.20a: nothing says
 * reveal, so nothing is shown). The "you may" before it is the offer of the ability. The engine's `lookAtTop`: exactly one card of any kind stays on top, the rest go on the bottom in
 * the order the owner chooses; X is read as the effect resolves (the definition at the end of the sentence is the count). Not read: a plain number of cards (the wording of a fixed
 * count differs), another library, another number kept, another place for either group, a rest put on top.
 */
export const EFFECT_LOOK_TOP_X_ONE_ON_TOP = defineRule<Clauses>({
  id: 'effect.look-top-x-one-on-top',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 401.4 (Library)',
    'CR 701.20a (Reveal)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    "look at the top X cards of your library, where X is that creature's power. If you do, put one of those cards on top of your library and the rest on the bottom of your library in any order",
    'look at the top X cards of your library, where X is the number of creatures you control. if you do, put one of those cards on top of your library and the rest on the bottom of your library in any order',
  ],
  rejects: [
    "look at the top X cards of your library, where X is that creature's power",
    "look at the top X cards of your library, where X is that creature's power. if you do, put one of those cards on top of your library and the rest on the bottom of your library in a random order",
    "look at the top X cards of your library, where X is that creature's power. if you do, put two of those cards on top of your library and the rest on the bottom of your library in any order",
    "look at the top X cards of your library, where X is that creature's power. if you do, put one of those cards into your hand and the rest on the bottom of your library in any order",
    "look at the top X cards of your library, where X is that creature's power. if you do, put one of those cards on top of your library and the rest into your graveyard",
    "look at the top X cards of target player’s library, where X is that creature's power. if you do, put one of those cards on top of your library and the rest on the bottom of your library in any order",
    'look at the top three cards of your library. if you do, put one of those cards on top of your library and the rest on the bottom of your library in any order',
  ],
  parse: single(
    'effect.look-top-x-one-on-top',
    sequence(
      literal('look at the top x cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      pattern(
        new RegExp(
          `\\. if you do, put one of those cards on top of your library and the rest on the bottom of your library in any order${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, count]) => ({ verb: 'lookTopXOneOnTop', args: { count } }),
  ),
});

/**
 * `effect.look-top-land-else-hand`: "look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. If you don't put the card onto the
 * battlefield, put it into your hand" (CR 608.2c, 701.20a: nothing says reveal, so the card is not shown, and a card that is not of the kind goes to the hand too). The engine's
 * `lookAtTop` of one card with `take.elseAnyToHand` (the card of the kind put onto the battlefield tapped, or else into the hand unrevealed). The kind is what `effect.look-take`
 * reads. Not read: the card put untapped, "reveal it", another place for either branch, a second card, another library, a card left on top or on the bottom instead.
 */
export const EFFECT_LOOK_TOP_LAND_ELSE_HAND = defineRule<Clauses>({
  id: 'effect.look-top-land-else-hand',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
    'CR 401.2 (Library)',
  ],
  examples: [
    "Look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. If you don't put the card onto the battlefield, put it into your hand",
    'look at the top card of your library. if it’s a creature card, you may put it onto the battlefield tapped. if you don’t put the card onto the battlefield, put it into your hand',
    // N'Yami-Class Mother Ship (CR 608.2c, 110.4a): a permanent card put onto the battlefield untapped, the card named again as "it".
    "look at the top card of your library. If it's a permanent card, you may put it onto the battlefield. If you don't put it onto the battlefield, put it into your hand",
    "look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. If you don't put it onto the battlefield, put it into your hand",
    // Fecund Greenshell (CR 608.2c): "Otherwise" covers a card of another kind and a declined offer alike.
    "look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. Otherwise, put it into your hand",
  ],
  rejects: [
    "look at the top card of your library. if it's a land card, you may put it onto the battlefield tapped",
    "look at the top card of your library. if it's a land card, you may reveal it and put it onto the battlefield tapped. if you don't put the card onto the battlefield, put it into your hand",
    "look at the top card of your library. if it's a land card, you may reveal it and put it onto the battlefield. if you don't put it onto the battlefield, put it into your hand",
    "look at the top card of your library. if it's a land card, put it onto the battlefield. if you don't put it onto the battlefield, put it into your hand",
    "look at the top card of your library. if it's a land card, you may put it onto the battlefield untapped. if you don't put it onto the battlefield, put it into your hand",
    "look at the top card of your library. if it's a land card, you may put it onto the battlefield tapped. if you don't put the card onto the battlefield, put it on the bottom of your library",
    "look at the top card of your library. if it's a land card, you may put it into your hand. if you don't put the card onto the battlefield, put it into your hand",
    "look at the top two cards of your library. if it's a land card, you may put it onto the battlefield tapped. if you don't put the card onto the battlefield, put it into your hand",
    "look at the top card of target player’s library. if it's a land card, you may put it onto the battlefield tapped. if you don't put the card onto the battlefield, put it into your hand",
  ],
  parse: single(
    'effect.look-top-land-else-hand',
    sequence(
      pattern(/look at the top card of your library\. if it['’]s /iu),
      TAKEN_CARD,
      pattern(
        new RegExp(
          `, you may put it onto the battlefield( tapped)?\\. (?:if you don['’]t put (?:the card|it) onto the battlefield|otherwise), put it into your hand${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, take, tail]) => ({
      verb: tail[1] === undefined ? 'lookTopElseHandUntapped' : 'lookTopElseHand',
      args: { take },
    }),
  ),
});

/**
 * `effect.look-top-land-may-battlefield`: "look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped" (Explorer's Scope; CR 608.2c, 701.20a:
 * nothing says reveal, so the card is not shown while it stays, 401.2: a card not put onto the battlefield stays on top of the library). The engine's `lookAtTop` of one card with a
 * `take` of the kind onto the battlefield tapped, the rest left on top. The kind is what `effect.look-take` reads. Not read: the card put untapped, "reveal it", a second branch ("If you
 * don't ..."), another place, a second card, another library.
 */
export const EFFECT_LOOK_TOP_LAND_MAY_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.look-top-land-may-battlefield',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
    'CR 401.2 (Library)',
  ],
  examples: [
    "Look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped",
    'look at the top card of your library. if it’s a creature card, you may put it onto the battlefield tapped',
  ],
  rejects: [
    "look at the top card of your library. if it's a land card, you may put it onto the battlefield",
    "look at the top card of your library. if it's a land card, put it onto the battlefield tapped",
    "look at the top card of your library. if it's a land card, you may reveal it and put it onto the battlefield tapped",
    "look at the top card of your library. if it's a land card, you may put it into your hand",
    "look at the top two cards of your library. if it's a land card, you may put it onto the battlefield tapped",
    "look at the top card of target player’s library. if it's a land card, you may put it onto the battlefield tapped",
    "look at the top card of your library. if it's a land card, you may put it onto the battlefield tapped. if you don't put the card onto the battlefield, put it into your hand",
  ],
  parse: single(
    'effect.look-top-land-may-battlefield',
    sequence(
      pattern(/look at the top card of your library\. if it['’]s /iu),
      TAKEN_CARD,
      pattern(new RegExp(`, you may put it onto the battlefield tapped${BOUNDARY}`, 'iu')),
    ),
    ([, take]) => ({ verb: 'lookTopMayBattlefield', args: { take } }),
  ),
});

/**
 * `effect.reveal-that-many-take-hand`: "reveal that many cards from the top of your library. Put an artifact card revealed this way into your hand and the rest into your graveyard"
 * (Glint Raker; CR 701.20a: every one of the cards is shown to all players, 608.2c: a card that must be put is put whenever one matches, so with none of the kind among them everything
 * goes into the graveyard, 404.1). "That many" is the damage of the combat damage event that triggered the ability (the lowering reads it only there). The engine's `lookAtTop` with
 * `revealAll`, a `take` of one card (`min` 1) into the hand and the rest into the graveyard. The "you may" before it is the offer of the ability. Not read: a number of cards, X, another
 * library, a card "you may" put, more than one card, another place for the card or for the rest.
 */
export const EFFECT_REVEAL_THAT_MANY_TAKE_HAND = defineRule<Clauses>({
  id: 'effect.reveal-that-many-take-hand',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'reveal that many cards from the top of your library. Put an artifact card revealed this way into your hand and the rest into your graveyard',
    'reveal that many cards from the top of your library. put a creature card revealed this way into your hand and the rest into your graveyard',
  ],
  rejects: [
    'reveal that many cards from the top of your library',
    'reveal that many cards from the top of your library. put an artifact card revealed this way into your hand',
    'reveal that many cards from the top of your library. put an artifact card revealed this way onto the battlefield and the rest into your graveyard',
    'reveal that many cards from the top of your library. you may put an artifact card revealed this way into your hand and the rest into your graveyard',
    'reveal that many cards from the top of your library. put an artifact card revealed this way into your hand and the rest on the bottom of your library',
    'reveal the top five cards from the top of your library. put an artifact card revealed this way into your hand and the rest into your graveyard',
    'reveal that many cards from the top of target player’s library. put an artifact card revealed this way into your hand and the rest into your graveyard',
  ],
  parse: single(
    'effect.reveal-that-many-take-hand',
    sequence(
      literal('reveal that many cards from the top of your library. put '),
      TAKEN_CARD,
      pattern(
        new RegExp(
          ` revealed this way into your hand and the rest into your graveyard${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, take]) => ({ verb: 'revealThatManyTakeHand', args: { take } }),
  ),
});

/**
 * `effect.look-top-x-may-put-battlefield-rest-bottom`: "look at the top X cards of your library, where X is the greatest mana value among artifacts you control. You may put an artifact
 * card from among them onto the battlefield. Put the rest on the bottom of your library in any order" (Muzzio, Visionary Architect; CR 401.2: the order of a library is hidden, 401.4: the
 * owner arranges cards put on the bottom at the same time, 701.20a: nothing says reveal, so nothing is shown but the card put onto the battlefield, 107.3c: X is what the sentence defines
 * it as). The engine's `lookAtTop` with a `take` of up to one card of the kind onto the battlefield and `rest` `bottomChosen`; X is read as the effect resolves. Not read: a plain
 * number of cards, another library, a card put into the hand or tapped, more than one card, another place for the rest.
 */
export const EFFECT_LOOK_TOP_X_MAY_PUT_BATTLEFIELD_REST_BOTTOM = defineRule<Clauses>({
  id: 'effect.look-top-x-may-put-battlefield-rest-bottom',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 401.4 (Library)',
    'CR 701.20a (Reveal)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. You may put an artifact card from among them onto the battlefield. Put the rest on the bottom of your library in any order',
    'look at the top X cards of your library, where X is its power. You may put a permanent card with mana value X or less from among them onto the battlefield. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of creatures you control. you may put a creature card from among them onto the battlefield. put the rest on the bottom of your library in any order',
    "look at the top X cards of your library, where X is that creature's mana value. you may put a creature card from among them onto the battlefield. put the rest on the bottom of your library in a random order",
  ],
  rejects: [
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them onto the battlefield',
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them onto the battlefield tapped. put the rest on the bottom of your library in any order',
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them into your hand. put the rest on the bottom of your library in any order',
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them onto the battlefield. put the rest on top of your library in a random order',
    'look at the top X cards of your library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them onto the battlefield. put the rest into your graveyard',
    'look at the top three cards of your library. you may put an artifact card from among them onto the battlefield. put the rest on the bottom of your library in any order',
    'look at the top X cards of target player’s library, where X is the greatest mana value among artifacts you control. you may put an artifact card from among them onto the battlefield. put the rest on the bottom of your library in any order',
  ],
  parse: single(
    'effect.look-top-x-may-put-battlefield-rest-bottom',
    sequence(
      literal('look at the top x cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('. you may put '),
      TAKEN_CARD,
      // Emergent Woodwurm (CR 202.3): "with mana value X or less", the limit being the same X as the number of cards.
      optional(spanned(map(pattern(/ with mana value x or less/iu), () => true)), null),
      pattern(
        / from among them onto the battlefield\. put the rest on the bottom of your library in /iu,
      ),
      // "in any order" (CR 401.4: the owner chooses): `bottomChosen`; "in a random order" (CR 401.4, 701.24): `bottomRandom` from the seeded generator.
      spanned(
        choice(
          map(pattern(new RegExp(`any order${BOUNDARY}`, 'iu')), () => 'chosen' as const),
          map(pattern(new RegExp(`a random order${BOUNDARY}`, 'iu')), () => 'random' as const),
        ),
      ),
    ),
    ([, count, , take, limit, , order]) => ({
      verb: 'lookTopXMayPutBattlefield',
      args: {
        count,
        take,
        ...(limit === null
          ? {}
          : {
              atMostCount: {
                kind: 'flag' as const,
                value: true,
                span: limit.span,
                rule: 'effect.look-top-x-may-put-battlefield-rest-bottom',
              },
            }),
        ...(order.value === 'random'
          ? {
              randomOrder: {
                kind: 'flag' as const,
                value: true,
                span: order.span,
                rule: 'effect.look-top-x-may-put-battlefield-rest-bottom',
              },
            }
          : {}),
      },
    }),
  ),
});

/**
 * `effect.look-top-x-up-to-one-on-top-win-if-library-small`: "look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the
 * rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game" (Thassa's Oracle; CR 401.2, 401.4, 104.2b:
 * the three sentences are one instruction, and X is the amount of the first). The engine's `lookAtTop` (up to one card of any kind stays on top, unrevealed, the rest go on the bottom in a
 * random order) and then a `conditional` `winGame` when no more than X cards are in the library, X read again as the second sentence is followed (nothing in between changes it). Not read:
 * another number of cards kept, another place for either group, another comparison or another result.
 */
export const EFFECT_LOOK_TOP_X_UP_TO_ONE_ON_TOP_WIN = defineRule<Clauses>({
  id: 'effect.look-top-x-up-to-one-on-top-win-if-library-small',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 401.4 (Library)',
    'CR 104.2b (Ending the Game)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game',
  ],
  rejects: [
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is your devotion to blue. Put one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to two of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in any order. If X is greater than or equal to the number of cards in your library, you win the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest into your graveyard. If X is greater than or equal to the number of cards in your library, you win the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than the number of cards in your library, you win the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you lose the game',
    'look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game and draw a card',
  ],
  parse: single(
    'effect.look-top-x-up-to-one-on-top-win-if-library-small',
    sequence(
      literal('look at the top x cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      pattern(
        new RegExp(
          `\\. put up to one of them on top of your library and the rest on the bottom of your library in a random order\\. if x is greater than or equal to the number of cards in your library, you win the game${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, count]) => ({ verb: 'lookTopXUpToOneOnTopWin', args: { count } }),
  ),
});

/**
 * `effect.look-pay-life-each-rest-hand`: "look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your
 * hand" (CR 701.20e: the cards are seen by that player alone, 119.4: life is paid only as far as the life total allows, 608.2c: the cards not paid for go first, then the rest go
 * together). The engine's `lookAtTop` of that many cards with `take.payLife` (every card kept is paid for with that much life, one loss each; the cards kept go into the hand unrevealed
 * and the others into the graveyard). Not read: a count of fewer than two cards or X, another library, another cost, another place for either group, a card kept without paying.
 */
export const EFFECT_LOOK_PAY_LIFE_EACH_REST_HAND = defineRule<Clauses>({
  id: 'effect.look-pay-life-each-rest-hand',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 701.20e (Reveal)',
    'CR 119.4 (Life)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand',
    'look at the top three cards of your library. for each card, put that card into your graveyard unless you pay 1 life. then put the rest into your hand',
  ],
  rejects: [
    'look at the top five cards of your library. for each card, put that card into your graveyard unless you pay 2 life',
    'look at the top five cards of your library. for each card, put that card into your graveyard unless you pay 2 life. then put the rest on top of your library',
    'look at the top five cards of your library. for each card, put that card into your graveyard unless you pay 2 life. then put the rest into your graveyard',
    'look at the top five cards of your library. for each card, put that card into your graveyard unless you pay {2}. then put the rest into your hand',
    'look at the top five cards of your library. for each card, put that card into your graveyard unless you discard a card. then put the rest into your hand',
    'look at the top five cards of target player’s library. for each card, put that card into your graveyard unless you pay 2 life. then put the rest into your hand',
    'look at the top one card of your library. for each card, put that card into your graveyard unless you pay 2 life. then put the rest into your hand',
    'look at the top x cards of your library. for each card, put that card into your graveyard unless you pay 2 life. then put the rest into your hand',
    'look at the top five cards of your library. for each card, put that card into your hand unless you pay 2 life. then put the rest into your graveyard',
  ],
  parse: single(
    'effect.look-pay-life-each-rest-hand',
    sequence(
      literal('look at the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(
        ' cards of your library. for each card, put that card into your graveyard unless you pay ',
      ),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 1),
      pattern(new RegExp(` life\\. then put the rest into your hand${BOUNDARY}`, 'iu')),
    ),
    ([, count, , life]) => ({ verb: 'lookPayLifeEachRestHand', args: { count, life } }),
  ),
});

export const LIBRARY_TOP_EFFECT_RULES = [
  EFFECT_LOOK_TOP_X_UP_TO_ONE_ON_TOP_WIN,
  EFFECT_REVEAL_PUT_ONE_BATTLEFIELD,
  EFFECT_REVEAL_THAT_MANY_TAKE_HAND,
  EFFECT_LOOK_TOP_X_MAY_PUT_BATTLEFIELD_REST_BOTTOM,
  EFFECT_LOOK_TOP_X_ONE_ON_TOP,
  EFFECT_LOOK_PAY_LIFE_EACH_REST_HAND,
  EFFECT_LOOK_TOP_LAND_ELSE_HAND,
  EFFECT_LOOK_TOP_LAND_MAY_BATTLEFIELD,
];
