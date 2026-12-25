/**
 * Lowering of the Open Hostility deck (issue 225), group b: Divergent Transformations, "Exile two target creatures. For each of those creatures, its controller reveals cards ...
 * until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library." (CR 701.13, 701.20a, 701.24): the engine's
 * `exileThenControllersRevealUntil`.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const EXILE_TARGETS_CONTROLLERS_REVEAL_UNTIL: Lowering<IrClause, Effects> = {
  head: 'exileThenControllersRevealUntil',
  id: 'lower.exile-targets-controllers-reveal-until',
  needs: ['effect:exileThenControllersRevealUntil', 'effect:exile', 'effect:revealUntil'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const selector = objectSelectorOf(objects, ctx);
    if (!selector.ok) return selector;
    return {
      ok: true,
      value: [
        {
          kind: 'exileThenControllersRevealUntil',
          objects: selector.value,
          reveal: { types: ['creature'] },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const OPEN_HOSTILITY_B_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_TARGETS_CONTROLLERS_REVEAL_UNTIL,
];
