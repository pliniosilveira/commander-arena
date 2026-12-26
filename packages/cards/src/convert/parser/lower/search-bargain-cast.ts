/**
 * The lowering of what follows a search that exiled its card face down (`effect.cast-exiled-if-bargained`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "If ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. Put the exiled card into your hand if it wasn't cast this way."
 * (CR 702.166b, 608.2g): a `castFree` of the card the search exiled, when bargained, then whatever of it is still in exile goes to the hand. The card cast is a new object on the stack.
 */
const CAST_EXILED_IF_BARGAINED: Lowering<IrClause, Effects> = {
  head: 'castExiledIfBargained',
  id: 'lower.cast-exiled-if-bargained',
  needs: ['effect:castFree', 'effect:moveToZone', 'condition:additionalCostPaid'],
  lower(clause, ctx) {
    const limit = arg(clause, 'limit');
    if (limit?.kind !== 'number') return failure(clause);
    // "The exiled card" is the one a search before this exiled face down, and the spell's own sentence.
    if (ctx.owner !== 'spell' || !ctx.searchedFaceDown) return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'conditional',
        condition: { kind: 'additionalCostPaid' },
        effect: {
          kind: 'castFree',
          objects: { kind: 'moved' },
          // CR 608.2g: the spell cast is the card's front face with X 0, whose mana value is the card's in exile.
          filter: { manaValueAtMost: limit.value },
        },
      },
      { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const SEARCH_BARGAIN_CAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CAST_EXILED_IF_BARGAINED,
];
