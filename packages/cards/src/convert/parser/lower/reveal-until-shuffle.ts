/**
 * Lowering of `rules/effect/reveal-until-shuffle.ts` (Aspiring Champion). Same contract as effects.ts: it declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library." (CR 701.20, 701.24, 110.2a):
 * the engine's `revealUntil` with the rest left in the library (`rest: 'stay'`), then a `shuffle` of the controller's library. The card found is `moved` for what follows. The kind
 * describes a card in a library: no zone, controller or owner.
 */
const REVEAL_UNTIL_SHUFFLE_REST: Lowering<IrClause, Effects> = {
  head: 'revealUntilShuffleRest',
  id: 'lower.reveal-until-shuffle-rest',
  needs: ['effect:revealUntil', 'effect:shuffle'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    // CR 400.7j, 608.2c: "that creature" and "it" of the sentences after it are the card found, the engine's `moved`.
    ctx.searched = card.ref ?? null;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'battlefield', rest: 'stay' },
        { kind: 'shuffle', player: { kind: 'you' } },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_UNTIL_SHUFFLE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_SHUFFLE_REST,
];
