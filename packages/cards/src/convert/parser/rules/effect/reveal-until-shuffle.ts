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

const ITS_SPAN = { start: 0, end: 0 } as const;

/** The controllers of the creatures the instruction before exiled: a `controllerOf` of "those creatures", left to the binding pass. */
const THEIR_CONTROLLERS: IrNoun = {
  kind: 'noun',
  det: 'controllerOf',
  filter: { raw: 'its controller' },
  upTo: false,
  plural: false,
  other: false,
  of: {
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: 'those creatures' },
    upTo: false,
    plural: true,
    other: false,
    span: ITS_SPAN,
    rule: 'effect.each-exiled-controller-reveals-until-puts',
  },
  span: ITS_SPAN,
  rule: 'effect.each-exiled-controller-reveals-until-puts',
};

const ID_EACH = 'effect.each-exiled-controller-reveals-until-puts';

/**
 * `effect.each-exiled-controller-reveals-until-puts`: "for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts
 * that card onto the battlefield, then puts the rest on the bottom of their library in a random order" (Chaos Mutation, CR 701.20, 401.4, 401.5, 110.2a, 608.2h: the controller of each
 * creature the instruction before exiled, as it last was on the battlefield, does it for themselves; the card found enters under their control). The engine's `forEachPlayer` of the
 * controllers of the creatures (`runsAs: 'each'`) of a `revealUntil` of that player's own library. Not read: another kind of permanent, another place for the card, another place or order for
 * the rest, "target", another player than the controller.
 */
export const EFFECT_EACH_EXILED_CONTROLLER_REVEALS_UNTIL_PUTS = defineRule<Clauses>({
  id: ID_EACH,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 401.4 (Library)',
    'CR 401.5 (Library)',
    'CR 110.2a (Permanents)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card',
    'for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card into their hand, then puts the rest on the bottom of their library in a random order',
    'for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then puts the rest on the bottom of their library in any order',
    'for each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library',
    'for each permanent exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order',
    'for each creature exiled this way, you reveal cards from the top of your library until you reveal a creature card, put that card onto the battlefield, then put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    ID_EACH,
    sequence(
      literal('for each creature exiled this way, '),
      literal('its controller'),
      literal(' reveals cards from the top of their library until they reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal(
        ', puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order',
      ),
    ),
    ([, , , card]) => ({
      verb: 'eachExiledControllerRevealsUntilPuts',
      // "Its controller" says each creature of the group the instruction before named ("those creatures", which the binding pass finds), not one of them.
      args: { player: THEIR_CONTROLLERS, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

export const REVEAL_UNTIL_SHUFFLE_EFFECT_RULES = [
  EFFECT_REVEAL_UNTIL_SHUFFLE_REST,
  EFFECT_EACH_EXILED_CONTROLLER_REVEALS_UNTIL_PUTS,
];
