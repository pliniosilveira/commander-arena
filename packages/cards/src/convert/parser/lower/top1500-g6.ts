/**
 * Lowerings of the last cards of the top 1,500 (group 6).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "When ~ is put into a graveyard from anywhere, its owner shuffles their graveyard into their library." (CR 108.3, 404.1, 701.24): every card of the owner's graveyard (the card
 * itself, if it is still there) moves to their library, then that library is shuffled. The owner is read from the source as it last was, so the graveyard is shuffled even if the
 * card left it. Only in an ability about the permanent or card itself ("its" is then that card).
 */
const OWNER_SHUFFLES_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'ownerShufflesGraveyard',
  id: 'lower.owner-shuffles-graveyard',
  needs: ['effect:moveToZone', 'effect:shuffle', 'selector:ownerOf', 'selector:this'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability' || !ctx.itIsSelf) return failure(clause);
    const owner = { kind: 'ownerOf', of: { kind: 'this' } } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: { zone: 'graveyard', owner } },
          to: 'library',
        },
        { kind: 'shuffle', player: owner },
      ],
      rule: clause.rule,
    };
  },
};

export const TOP1500_G6_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OWNER_SHUFFLES_GRAVEYARD,
];
