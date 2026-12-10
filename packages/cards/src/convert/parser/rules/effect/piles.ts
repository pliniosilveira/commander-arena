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

export const PILES_EFFECT_RULES = [
  EFFECT_REVEAL_SEPARATE_PILES,
  EFFECT_OPPONENTS_SEPARATE_CREATURES_SACRIFICE,
];
