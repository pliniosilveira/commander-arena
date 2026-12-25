/**
 * Lowering of "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard."
 * (Fact or Fiction, D-303, CR 700.3): the engine's `revealAndSeparate`. The wording fixes who separates (an opponent, so the controller chooses the pile) and where the pile
 * chosen goes (the hand; the other pile goes to the graveyard). Steam Augury is the other way round: the controller separates (`separator` "you") and an opponent chooses.
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const REVEAL_AND_SEPARATE: Lowering<IrClause, Effects> = {
  head: 'revealAndSeparate',
  id: 'lower.reveal-and-separate',
  needs: ['effect:revealAndSeparate'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'revealAndSeparate',
          count: count.value,
          separator: arg(clause, 'own')?.kind === 'flag' ? 'you' : 'opponent',
          chosenTo: 'hand',
          otherTo: arg(clause, 'bottom')?.kind === 'flag' ? 'libraryBottom' : 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Each opponent separates the creatures they control into two piles. ..." (Make an Example, CR 700.3, 701.21). */
const OPPONENTS_SACRIFICE_PILE: Lowering<IrClause, Effects> = {
  head: 'opponentsSacrificePile',
  id: 'lower.opponents-sacrifice-pile',
  needs: ['effect:opponentsSacrificePile'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'opponentsSacrificePile' }], rule: clause.rule };
  },
};

/**
 * "An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners' graveyards."
 * (Boneyard Parley, CR 700.3): the engine's `separateMovedPiles` of the cards the effect before it exiled (`moved`), which has to be an `exile`.
 */
const SEPARATE_MOVED_PILES: Lowering<IrClause, Effects> = {
  head: 'separateMovedPiles',
  id: 'lower.separate-moved-piles',
  needs: ['effect:separateMovedPiles'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'exile') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'separateMovedPiles', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen cards into
 * your hand and the rest on the bottom of your library in a random order." (Manifold Insights, CR 101.4, 608.2d): the engine's `revealOpponentsChoose` of nonland cards.
 */
const REVEAL_OPPONENTS_CHOOSE: Lowering<IrClause, Effects> = {
  head: 'revealOpponentsChoose',
  id: 'lower.reveal-opponents-choose',
  needs: ['effect:revealOpponentsChoose'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        { kind: 'revealOpponentsChoose', count: count.value, filter: { notTypes: ['land'] } },
      ],
      rule: clause.rule,
    };
  },
};

/** Murmurs from Beyond (CR 608.2d): the engine's `revealOpponentsChoose` with one opponent, the chosen card to the graveyard and the rest to the hand. */
const REVEAL_OPPONENT_CHOOSES_ONE: Lowering<IrClause, Effects> = {
  head: 'revealOpponentChoosesOne',
  id: 'lower.reveal-opponent-chooses-one',
  needs: ['effect:revealOpponentsChoose'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'revealOpponentsChoose',
          count: count.value,
          filter: {},
          picker: 'oneOpponent',
          chosenTo: 'graveyard',
          restTo: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PILES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_OPPONENT_CHOOSES_ONE,
  REVEAL_AND_SEPARATE,
  REVEAL_OPPONENTS_CHOOSE,
  SEPARATE_MOVED_PILES,
  OPPONENTS_SACRIFICE_PILE,
];
