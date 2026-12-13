/**
 * The lowering of `rules/effect/reveal-hand-discard.ts` (Duress, Thoughtseize, Inquisition of Kozilek; CR 701.9, 701.20a, 402.3, 608.2d): the engine's `moveToZone` to the graveyard of a
 * `choose` selector from the revealed hand of the player the noun names (`fromHandOf`, `revealHand`), with `discard`: the controller chooses, that player discards.
 */
import type { IrClause } from '../ir/types';
import { revealHandFilter } from '../reveal-hand-filters';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

export const REVEAL_HAND_CHOOSE_DISCARD: Lowering<IrClause, Effects> = {
  head: 'revealHandChooseDiscard',
  id: 'lower.reveal-hand-choose-discard',
  needs: ['effect:moveToZone', 'ability:chooseRevealedHand', 'selector:target'],
  lower(clause, ctx) {
    const owner = arg(clause, 'player');
    const kind = arg(clause, 'kind');
    if (owner?.kind !== 'noun' || kind?.kind !== 'name') return failure(clause);
    const limit = arg(clause, 'limit');
    const wanted = revealHandFilter(kind.name, limit?.kind === 'name' ? limit.name : undefined);
    if (wanted === undefined) return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { ...wanted, zone: 'hand', controller: 'you', card: true },
            fromHandOf: from.value,
            revealHand: true,
          },
          to: 'graveyard',
          discard: true,
        },
      ],
      rule: clause.rule,
    };
  },
};
