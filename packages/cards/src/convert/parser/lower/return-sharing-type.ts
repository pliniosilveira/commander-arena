/**
 * The lowering of `effect.return-sharing-permanent-type` (Cloudstone Curio; CR 110.4, 608.2d): only in an ability triggered by a permanent entering, which is the "it" compared with.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

export const RETURN_SHARING_TYPE_LOWERING: Lowering<IrClause, Effects> = {
  head: 'returnSharingPermanentType',
  id: 'lower.return-sharing-permanent-type',
  needs: ['effect:moveToZone', 'selector:choose'],
  lower(clause, ctx) {
    // "it" has to be the permanent the trigger is about.
    const it = operand(clause, 'it');
    if (it?.kind !== 'noun') return failure(clause);
    const subject = objectSelectorOf(it, ctx, { triggerSubject: true });
    if (!subject.ok) return subject;
    if (subject.value.kind !== 'triggerSubject') return failure(clause);
    const effect: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { controller: 'you', sharesPermanentTypeWith: 'triggerSubject' },
      },
      to: 'hand',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};
