/**
 * Lowering of "Populate" (issue 160, D-627, CR 701.36): the engine's `populate`; "Populate X times" (Full Flowering) is a `repeat` of it; "Populate. The token enters tapped and
 * attacking." (Ghired, Conclave Exile, CR 110.5b, 508.4) is a `populate` with `tapped` and an `enterAttacking` of the token made.
 */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects } from './clauses';
import type { Lowering } from './types';

export const POPULATE: Lowering<IrClause, Effects> = {
  head: 'populate',
  id: 'lower.populate',
  needs: ['effect:populate'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'populate' }], rule: clause.rule };
  },
};

export const POPULATE_TIMES: Lowering<IrClause, Effects> = {
  head: 'populateTimes',
  id: 'lower.populate-times',
  needs: ['effect:populate', 'effect:repeat'],
  lower(clause, ctx) {
    // CR 608.2c, 701.36a: "populate X times": each time the controller chooses a creature token and copies it, one after the other.
    const times = amountArg(clause, 'count', ctx);
    if (!times.ok) return times;
    return {
      ok: true,
      value: [{ kind: 'repeat', times: times.value, effect: { kind: 'populate' } }],
      rule: clause.rule,
    };
  },
};

export const POPULATE_TAPPED_ATTACKING: Lowering<IrClause, Effects> = {
  head: 'populateTappedAttacking',
  id: 'lower.populate-tapped-attacking',
  needs: ['effect:populate', 'effect:enterAttacking', 'ability:populateTapped'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'populate', tapped: true },
        { kind: 'enterAttacking', objects: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const POPULATE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  POPULATE,
  POPULATE_TIMES,
  POPULATE_TAPPED_ATTACKING,
];
