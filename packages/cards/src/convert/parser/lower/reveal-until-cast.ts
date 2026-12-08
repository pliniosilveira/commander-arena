/**
 * Lowering of "Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying its mana cost. Put
 * all revealed cards not cast this way on the bottom of your library in a random order." (Plargg, Dean of Chaos, CR 701.20, 608.2g, 118.9, 401.4): the engine's `revealUntil` that moves nothing (`put: 'none'`, `rest: 'stay'`),
 * the `castFree` of the card found (`moved`), which the controller may decline, then `bottomRevealed`: every card revealed and not cast, the card found included, to the bottom in a random order.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_UNTIL_MAY_CAST: Lowering<IrClause, Effects> = {
  head: 'revealUntilMayCast',
  id: 'lower.reveal-until-may-cast',
  needs: ['effect:revealUntil', 'effect:castFree', 'selector:moved', 'effect:bottomRevealed'],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none', rest: 'stay' },
        { kind: 'castFree', objects: { kind: 'moved' } },
        { kind: 'bottomRevealed' },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_UNTIL_CAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_MAY_CAST,
];
