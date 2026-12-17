/**
 * Lowering of `effect.exile-pile-shuffle-back` (Triumph of Saint Katherine; CR 406.3, 701.24, 401.4, 603.10a, ruling 2024-01-12): the engine's `exilePileShuffleBack`. "It" is the card
 * the permanent became in the graveyard, which is only read in a trigger about the permanent itself dying or leaving (`ctx.itIsCard`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg } from './clauses';
import type { Lowering } from './types';

/**
 * "Exile it and the top card of your library in a face-down pile, shuffle that pile, then manifest those cards." (Jeskai Infiltrator; CR 406.3, 701.24, 701.40): the engine's
 * `exilePileManifest` of the permanent the ability is on. Only in an ability of a permanent about itself ("it" is this creature), in a trigger about its own combat damage.
 */
export const EXILE_PILE_MANIFEST: Lowering<IrClause, readonly Effect[]> = {
  head: 'exilePileManifest',
  id: 'lower.exile-pile-manifest',
  needs: ['effect:exilePileManifest', 'selector:this'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability')
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [{ kind: 'exilePileManifest', objects: { kind: 'this' } }],
      rule: clause.rule,
    };
  },
};

export const EXILE_PILE_SHUFFLE_BACK: Lowering<IrClause, readonly Effect[]> = {
  head: 'exilePileShuffleBack',
  id: 'lower.exile-pile-shuffle-back',
  needs: ['effect:exilePileShuffleBack', 'selector:thisCard'],
  lower(clause, ctx) {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number' || count.value < 1 || !ctx.itIsCard) {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    return {
      ok: true,
      value: [{ kind: 'exilePileShuffleBack', objects: { kind: 'thisCard' }, count: count.value }],
      rule: clause.rule,
    };
  },
};
