/**
 * Lowering of The War in Heaven, chapter III: "Choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with
 * a necrodermis counter on it. They're artifacts in addition to their other types." (CR 115.1, 202.3, 122.6, 205.1b, 613.1d): the engine's `moveToZone` of the targets of the slot with
 * `withCounters`, and an additive `setTypes` of what was moved, with no end.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

export const RETURN_TARGETS_WITH_COUNTER_ARTIFACTS: Lowering<IrClause, Effects> = {
  head: 'returnTargetsWithCounterArtifacts',
  id: 'lower.return-targets-with-counter-artifacts',
  needs: [
    'effect:moveToZone',
    'effect:setTypes',
    'selector:moved',
    'selector:totalManaValueAtMost',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'targets');
    const counter = arg(clause, 'counter');
    if (noun?.kind !== 'noun' || noun.det !== 'target' || counter?.kind !== 'name') {
      return failure(clause);
    }
    const ref = objectRefOf(noun, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: ref.value,
          to: 'battlefield',
          withCounters: { counter: counter.name, count: 1 },
        },
        {
          kind: 'setTypes',
          objects: { kind: 'moved' },
          types: ['artifact'],
          additive: true,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};
