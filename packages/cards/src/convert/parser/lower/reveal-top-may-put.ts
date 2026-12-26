/**
 * Lowering of "Reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less. Otherwise, put that card into your hand."
 * (Matter Reshaper, issue 130; CR 701.20a, 608.2c, 608.2d): the engine's `revealTop` of the controller's own library with `optional`, the kind of card (a filter that names no zone,
 * controller or owner) and the hand for what is not put onto the battlefield.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_TOP_MAY_PUT: Lowering<IrClause, Effects> = {
  head: 'revealTopMayPut',
  id: 'lower.reveal-top-may-put',
  needs: ['effect:revealTop'],
  lower(clause) {
    const what = arg(clause, 'what');
    if (what?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    const reveal: Effect = {
      kind: 'revealTop',
      player: { kind: 'you' },
      ifMatches: filter.value,
      to: 'battlefield',
      otherwiseTo: 'hand',
      optional: true,
    };
    return { ok: true, value: [reveal], rule: clause.rule };
  },
};

/** Aid from the Cowl: the permanent card may enter; otherwise, a declined one included, the card may go to the bottom. */
const REVEAL_TOP_PERMANENT_ELSE_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'revealTopPermanentElseBottom',
  id: 'lower.reveal-top-permanent-else-bottom',
  needs: ['effect:revealTop'],
  lower(clause) {
    const reveal: Effect = {
      kind: 'revealTop',
      player: { kind: 'you' },
      ifMatches: { notTypes: ['instant', 'sorcery'] },
      to: 'battlefield',
      otherwiseTo: 'bottom',
      otherwiseOptional: true,
      optional: true,
    };
    return { ok: true, value: [reveal], rule: clause.rule };
  },
};

export const REVEAL_TOP_MAY_PUT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_TOP_MAY_PUT,
  REVEAL_TOP_PERMANENT_ELSE_BOTTOM,
];
