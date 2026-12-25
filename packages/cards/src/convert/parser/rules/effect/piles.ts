/**
 * "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (Fact or Fiction,
 * D-303, CR 700.3, 701.20): the engine's `revealAndSeparate`. The three sentences are one instruction (the second and third only make sense with the cards the first reveals), so
 * `splitSentences` keeps them together (`segment.ts`) and one rule reads the whole.
 */
import { choice, literal, map, type Parser, satisfy, sequence } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/** A number of cards: digits or a word from one to ten ("reveal the top N cards" reads numbers only, not X). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/** At least two cards: with one card there is nothing to separate. */
const TWO_OR_MORE: Parser<IrArg> = satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2);

/**
 * `effect.reveal-separate-piles`: "reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into
 * your graveyard" (CR 700.3, 701.20). The controller reveals the top cards of their own library, an opponent (the first in turn order still in the game, D-303) separates
 * them into two piles, and the controller chooses which pile goes to the hand; the other goes to the graveyard. Not read: one sentence or two of the three, another number
 * than a count of at least two (an X is not read), another library, a separation by the controller ("you separate ... An opponent chooses one of those piles" is another
 * wording of the same effect, which the engine runs but whose Oracle text the repository does not hold), another place for either pile, a pile put anywhere but the
 * controller's hand and graveyard.
 */
export const EFFECT_REVEAL_SEPARATE_PILES = defineRule<Clauses>({
  id: 'effect.reveal-separate-piles',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 700.3 (General)',
    'CR 700.3c (General)',
    'CR 701.20 (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard',
    'reveal the top three cards of your library. an opponent separates those cards into two piles. put one pile into your hand and the other into your graveyard',
  ],
  rejects: [
    'reveal the top five cards of your library. an opponent separates those cards into two piles',
    'reveal the top five cards of your library. put one pile into your hand and the other into your graveyard',
    'reveal the top five cards of your library. an opponent separates those cards into two piles. put one pile into your hand and the other into your library',
    'reveal the top five cards of your library. an opponent separates those cards into two piles. put one pile into your hand and the other into exile',
    'reveal the top five cards of your library. an opponent separates those cards into two piles. put one pile onto the battlefield and the other into your graveyard',
    'reveal the top five cards of your library. you separate those cards into two piles. put one pile into your hand and the other into your graveyard',
    'reveal the top five cards of your library. each opponent separates those cards into two piles. put one pile into your hand and the other into your graveyard',
    'reveal the top five cards of target player’s library. an opponent separates those cards into two piles. put one pile into your hand and the other into your graveyard',
    'reveal the top one card of your library. an opponent separates those cards into two piles. put one pile into your hand and the other into your graveyard',
    'reveal the top x cards of your library. an opponent separates those cards into two piles. put one pile into your hand and the other into your graveyard',
  ],
  parse: single(
    'effect.reveal-separate-piles',
    sequence(
      literal('reveal the top '),
      TWO_OR_MORE,
      literal(
        ' cards of your library. an opponent separates those cards into two piles. put one pile into your hand and the other ',
      ),
      // Jace, Architect of Thought (CR 401.4): the other pile may go on the bottom of the library in any order, where Fact or Fiction puts it into the graveyard.
      choice(
        map(literal('into your graveyard'), () => false),
        map(literal('on the bottom of your library in any order'), () => true),
      ),
    ),
    ([, count, , bottom]) => ({
      verb: 'revealAndSeparate',
      args: {
        count,
        ...(bottom
          ? {
              bottom: {
                kind: 'flag' as const,
                value: true,
                span: count.span,
                rule: 'effect.reveal-separate-piles',
              },
            }
          : {}),
      },
    }),
  ),
});

/**
 * `effect.reveal-separate-own-piles`: "reveal the top five cards of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and
 * the other into your graveyard" (Steam Augury; CR 700.3, 700.3c, 701.20, 608.2d). The controller splits and an opponent picks the pile that goes to the hand: the engine's
 * `revealAndSeparate` with `separator` "you". The three sentences are one instruction, kept together by `segment.ts`. Not read: an opponent who splits, a pile sent elsewhere, another
 * library, one card.
 */
export const EFFECT_REVEAL_SEPARATE_OWN_PILES = defineRule<Clauses>({
  id: 'effect.reveal-separate-own-piles',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 700.3 (General)',
    'CR 700.3c (General)',
    'CR 701.20 (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'Reveal the top five cards of your library and separate them into two piles. An opponent chooses one of those piles. Put that pile into your hand and the other into your graveyard',
    'reveal the top three cards of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and the other into your graveyard',
  ],
  rejects: [
    'reveal the top five cards of your library and separate them into two piles. an opponent chooses one of those piles',
    'reveal the top five cards of your library and separate them into two piles. you choose one of those piles. put that pile into your hand and the other into your graveyard',
    'reveal the top five cards of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your graveyard and the other into your hand',
    'reveal the top five cards of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and the other on the bottom of your library in any order',
    'reveal the top one card of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and the other into your graveyard',
    'reveal the top five cards of target player’s library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and the other into your graveyard',
  ],
  parse: single(
    'effect.reveal-separate-own-piles',
    sequence(
      literal('reveal the top '),
      TWO_OR_MORE,
      literal(
        ' cards of your library and separate them into two piles. an opponent chooses one of those piles. put that pile into your hand and the other into your graveyard',
      ),
    ),
    ([, count]) => ({
      verb: 'revealAndSeparate',
      args: {
        count,
        own: {
          kind: 'flag' as const,
          value: true,
          span: count.span,
          rule: 'effect.reveal-separate-own-piles',
        },
      },
    }),
  ),
});

/**
 * `effect.opponents-separate-creatures-sacrifice`: "each opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent
 * sacrifices the creatures in their chosen pile" (Make an Example; CR 700.3, 701.21, 101.4). The engine's `opponentsSacrificePile`. The three sentences are one instruction, kept
 * together by `segment.ts`. Not read: one sentence or two of the three, "target opponent", "each player", another permanent type, "you choose" replaced by an opponent's choice, a pile
 * put anywhere but sacrificed.
 */
export const EFFECT_OPPONENTS_SEPARATE_CREATURES_SACRIFICE = defineRule<Clauses>({
  id: 'effect.opponents-separate-creatures-sacrifice',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 700.3 (General)',
    'CR 701.21 (Sacrifice)',
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile',
  ],
  rejects: [
    'each opponent separates the creatures they control into two piles',
    'each opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles',
    'each opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent sacrifices the creatures in their chosen pile and',
    'target opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent sacrifices the creatures in their chosen pile',
    'each player separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent sacrifices the creatures in their chosen pile',
    'each opponent separates the artifacts they control into two piles. for each opponent, you choose one of their piles. each opponent sacrifices the artifacts in their chosen pile',
    'each opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent exiles the creatures in their chosen pile',
    'each opponent separates the creatures they control into two piles. for each opponent, each opponent chooses one of their piles. each opponent sacrifices the creatures in their chosen pile',
  ],
  parse: single(
    'effect.opponents-separate-creatures-sacrifice',
    literal(
      'each opponent separates the creatures they control into two piles. for each opponent, you choose one of their piles. each opponent sacrifices the creatures in their chosen pile',
    ),
    () => ({ verb: 'opponentsSacrificePile', args: {} }),
  ),
});

/**
 * `effect.separate-those-cards-piles-battlefield`: "an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and
 * the rest into their owners' graveyards" (Boneyard Parley; CR 700.3, 700.3c, 608.2d, 110.2a). The cards are the ones the effect before it exiled (the lowering insists on an `exile` before it).
 * An opponent (the one the controller chooses with more than one left) separates them, the controller chooses a pile, which enters under their control, and the rest go to the graveyards of their
 * owners. The engine's `separateMovedPiles`. The two sentences are one instruction, kept together by `segment.ts`. Not read: one sentence of the two, "you separate", "each opponent",
 * another place for either pile, "your graveyard" for the rest, "the pile of an opponent's choice", a pile put onto the battlefield under its owner's control.
 */
export const EFFECT_SEPARATE_THOSE_CARDS_PILES_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.separate-those-cards-piles-battlefield',
  family: 'effect',
  leading: ['an'],
  cites: [
    'CR 700.3 (General)',
    'CR 700.3c (General)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners' graveyards",
    'an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners’ graveyards',
  ],
  rejects: [
    'an opponent separates those cards into two piles',
    'put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners’ graveyards',
    'you separate those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners’ graveyards',
    'each opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners’ graveyards',
    'an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into your graveyard',
    'an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield and the rest into their owners’ graveyards',
    'an opponent separates those cards into two piles. put all cards from the pile of your choice into your hand and the rest into their owners’ graveyards',
    'an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under their owners’ control and the rest into their owners’ graveyards',
    'an opponent separates those cards into two piles. put all cards from the pile of their choice onto the battlefield under your control and the rest into their owners’ graveyards',
    'an opponent separates those creatures into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners’ graveyards',
  ],
  parse: single(
    'effect.separate-those-cards-piles-battlefield',
    sequence(
      literal(
        'an opponent separates those cards into two piles. put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners',
      ),
      choice(literal("' graveyards"), literal('’ graveyards')),
    ),
    () => ({ verb: 'separateMovedPiles', args: {} }),
  ),
});

/**
 * `effect.reveal-opponents-choose`: "reveal the top ten cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among
 * them. put the chosen cards into your hand and the rest on the bottom of your library in a random order" (Manifold Insights; CR 701.20a, 101.4, 608.2d, 401.4). The engine's
 * `revealOpponentsChoose`. Not read: one sentence or two of the three, another number than a count of at least two (an X is not read), another library, a different kind of card,
 * "an opponent" or "target opponent" in place of each, another place for the chosen cards or the rest.
 */
export const EFFECT_REVEAL_OPPONENTS_CHOOSE = defineRule<Clauses>({
  id: 'effect.reveal-opponents-choose',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top five cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal the top ten cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them',
    'reveal the top ten cards of your library. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top ten cards of your library. starting with the next opponent in turn order, an opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top ten cards of your library. starting with the next opponent in turn order, each opponent chooses a different creature card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top ten cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest into your graveyard',
    'reveal the top ten cards of target player’s library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top x cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
    'reveal the top one card of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-opponents-choose',
    sequence(
      literal('reveal the top '),
      TWO_OR_MORE,
      literal(
        ' cards of your library. starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. put the chosen cards into your hand and the rest on the bottom of your library in a random order',
      ),
    ),
    ([, count]) => ({ verb: 'revealOpponentsChoose', args: { count } }),
  ),
});

/**
 * `effect.reveal-opponent-chooses-one`: "reveal the top three cards of your library. an opponent chooses one of them. put that card into your graveyard and the rest into your hand"
 * (Murmurs from Beyond; CR 701.20a, 608.2d). The engine's `revealOpponentsChoose` with one opponent. Not read: "target opponent", "each opponent", two cards chosen, another place.
 */
export const EFFECT_REVEAL_OPPONENT_CHOOSES_ONE = defineRule<Clauses>({
  id: 'effect.reveal-opponent-chooses-one',
  family: 'effect',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'reveal the top three cards of your library. an opponent chooses one of them. put that card into your graveyard and the rest into your hand',
    'Reveal the top five cards of your library. An opponent chooses one of them. Put that card into your graveyard and the rest into your hand',
  ],
  rejects: [
    'reveal the top three cards of your library. an opponent chooses one of them',
    'reveal the top three cards of your library. target opponent chooses one of them. put that card into your graveyard and the rest into your hand',
    'reveal the top three cards of your library. each opponent chooses one of them. put that card into your graveyard and the rest into your hand',
    'reveal the top three cards of your library. an opponent chooses two of them. put those cards into your graveyard and the rest into your hand',
    'reveal the top three cards of your library. an opponent chooses one of them. put that card into your hand and the rest into your graveyard',
    'reveal the top three cards of your library. an opponent chooses one of them. put that card into your graveyard and the rest on the bottom of your library',
    'reveal the top x cards of your library. an opponent chooses one of them. put that card into your graveyard and the rest into your hand',
    'reveal the top one card of your library. an opponent chooses one of them. put that card into your graveyard and the rest into your hand',
  ],
  parse: single(
    'effect.reveal-opponent-chooses-one',
    sequence(
      literal('reveal the top '),
      TWO_OR_MORE,
      literal(
        ' cards of your library. an opponent chooses one of them. put that card into your graveyard and the rest into your hand',
      ),
    ),
    ([, count]) => ({ verb: 'revealOpponentChoosesOne', args: { count } }),
  ),
});

export const PILES_EFFECT_RULES = [
  EFFECT_REVEAL_OPPONENT_CHOOSES_ONE,
  EFFECT_REVEAL_SEPARATE_PILES,
  EFFECT_REVEAL_SEPARATE_OWN_PILES,
  EFFECT_REVEAL_OPPONENTS_CHOOSE,
  EFFECT_SEPARATE_THOSE_CARDS_PILES_BATTLEFIELD,
  EFFECT_OPPONENTS_SEPARATE_CREATURES_SACRIFICE,
];
