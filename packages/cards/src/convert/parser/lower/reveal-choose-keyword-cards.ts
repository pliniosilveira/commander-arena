/**
 * Lowering of Selective Adaptation (issue 200): "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike, and so on for ... Put one of the
 * chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard." (CR 701.20a, 608.2d, 401.2, 404.1).
 */
import type { ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { kindsOfFamilies } from '../rules/keyword/same-is-true';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * The engine's `lookAtTop` of a reveal (`revealAll`) with `take.kinds`, one filter for each keyword in the order written ("a card with flying" is a card whose printed or granted keywords have
 * flying), `take.min` of 1 (a card is chosen for a keyword whenever one can be, and each is a different card), the chosen cards split by `take.otherChosenToHand`, and the rest into the graveyard.
 * A family that is no one keyword (landwalk, protection) is not lowered.
 */
export const REVEAL_CHOOSE_KEYWORD_CARDS: Lowering<IrClause, Effects> = {
  head: 'revealChooseKeywordCards',
  id: 'lower.reveal-choose-keyword-cards',
  needs: ['effect:lookAtTop', 'ability:lookTakeKinds', 'ability:lookTakeChosenSplit'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const words = arg(clause, 'keywords');
    if (words?.kind !== 'keywordList' || words.names.length < 2) return failure(clause);
    const kinds = kindsOfFamilies(words.names);
    if (kinds === null || words.names.some((n) => n === 'landwalk' || n === 'protection')) {
      return failure(clause);
    }
    const filters: ObjectFilter[] = kinds.map((kind) => ({ keywords: [kind] }));
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: {
            filter: {},
            max: filters.length,
            min: 1,
            to: 'battlefield',
            kinds: filters,
            otherChosenToHand: true,
          },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_CHOOSE_KEYWORD_CARDS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_CHOOSE_KEYWORD_CARDS,
];
