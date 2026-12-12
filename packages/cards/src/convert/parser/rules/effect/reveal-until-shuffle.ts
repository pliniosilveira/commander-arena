/**
 * Effect rule of Aspiring Champion: reveal cards until one of a kind, put that card onto the battlefield and shuffle the rest into the library (CR 701.20 Reveal, 701.24 Shuffle,
 * 110.2a). The lowering is in `lower/reveal-until-shuffle.ts`.
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.reveal-until-shuffle-rest';

/**
 * `effect.reveal-until-shuffle-rest`: "reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your
 * library" (CR 701.20, 701.24, 110.2a: the cards are revealed one at a time until one matches, all of them if none does; the card found enters under your control and the other cards,
 * which stay in the library, are shuffled with the rest of it). Two sentences that `splitSentences` keeps together. The engine's `revealUntil` with `rest: 'stay'`, then a `shuffle`. Not
 * read: another place for the card, tapped, a count of cards, another place for the rest, "the revealed cards", a card of a library other than yours.
 */
export const EFFECT_REVEAL_UNTIL_SHUFFLE_REST = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 701.24 (Shuffle)',
    'CR 401.1 (Library)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library',
    'reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield, then shuffle the rest into your library',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield',
    'reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield tapped, then shuffle the rest into your library',
    'reveal cards from the top of your library until you reveal a creature card. Put that card into your hand, then shuffle the rest into your library',
    'reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest of the revealed cards into your library',
    'reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal cards from the top of target player’s library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library',
    'reveal cards from the top of your library until you reveal two creature cards. Put that card onto the battlefield, then shuffle the rest into your library',
  ],
  parse: single(
    ID,
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. put that card onto the battlefield, then shuffle the rest into your library'),
    ),
    ([, card]) => ({
      verb: 'revealUntilShuffleRest',
      args: { card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

export const REVEAL_UNTIL_SHUFFLE_EFFECT_RULES = [EFFECT_REVEAL_UNTIL_SHUFFLE_REST];
