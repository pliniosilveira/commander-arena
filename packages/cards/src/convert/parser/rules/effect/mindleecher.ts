/**
 * Effect rule of Mindleecher (Enhanced Evolution deck, issue 198): "exile the top card of each opponent's library face down", the first sentence of "Whenever this creature mutates, exile the
 * top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled." The second sentence is `effect.may-look-and-play`. The lowering is
 * `lower/dragons.ts` (`exileTop`).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-top-of-each-opponent-face-down';

/**
 * `effect.exile-top-of-each-opponent-face-down`: "exile the top card of each opponent's library face down" (Mindleecher; CR 401.1, 406.3, 701.13, 101.4): the controller exiles, face down, the
 * top card of the library of every opponent, one player after the other in the order of CR 101.4, so that nobody may look at them until an effect allows it. The cards belong to those opponents and
 * are what "those cards" names afterwards. The engine's `exileTop` with `faceDown` and `from` `eachOpponent`. Not read: the bottom card, "each player's", "target", more than one card, the cards
 * face up, a second instruction in the same sentence.
 */
export const EFFECT_EXILE_TOP_OF_EACH_OPPONENT_FACE_DOWN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 401.1 (Library)',
    'CR 406.3 (Exile)',
    'CR 101.4 (Handling Simultaneous Choices)',
  ],
  examples: [
    "exile the top card of each opponent's library face down",
    'exile the top card of each opponent’s library face down',
  ],
  rejects: [
    "exile the top card of each opponent's library",
    "exile the bottom card of each opponent's library face down",
    "exile the top card of each player's library face down",
    "exile the top card of target opponent's library face down",
    'exile the top card of your library face down',
    "exile the top two cards of each opponent's library face down",
    "exile the top card of each opponent's graveyard face down",
    "exile the top card of each opponent's library face down and draw a card",
    "exile the top card of each opponent's library face down, then",
    "exile the top card of each opponent's library face up",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `exile the top card of each opponent['’]s library face down${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const owners: IrNoun = {
      kind: 'noun',
      det: 'eachOpponent',
      filter: { raw: 'each opponent' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'exileTop',
          {
            count: { kind: 'number', value: 1, span },
            from: owners,
            faceDown: flag(ID, true, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/** Tried first: "exile the top card of ..." starts like the plain exile rules. */
export const MINDLEECHER_EFFECT_RULES = [EFFECT_EXILE_TOP_OF_EACH_OPPONENT_FACE_DOWN].map(quietly);
