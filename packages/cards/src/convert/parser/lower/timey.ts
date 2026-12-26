/** Lowerings of `rules/effect/timey.ts`: the phasing cards of Doctor Who. */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject } from './clauses';
import type { Lowering } from './types';

/** "It phases out until ~ leaves the battlefield" (CR 702.26a, 610.3): `phaseOut` with `until`. */
const PHASE_OUT_UNTIL_SOURCE_LEAVES: Lowering<IrClause, Effects> = {
  head: 'phaseOutUntilSourceLeaves',
  id: 'lower.phase-out-until-source-leaves',
  needs: ['effect:phaseOut'],
  lower: (clause, ctx) =>
    eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'phaseOut', objects, until: 'sourceLeaves' }),
      'objects',
      {},
    ),
};

/** "Untap all creatures, then those creatures phase out until ~ leaves the battlefield" (Out of Time; CR 702.26a, 610.3). */
const UNTAP_ALL_THEN_PHASE_OUT: Lowering<IrClause, Effects> = {
  head: 'untapAllThenPhaseOut',
  id: 'lower.untap-all-then-phase-out',
  needs: ['effect:untap', 'effect:phaseOut'],
  lower: (clause) => {
    const all = { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } } as const;
    return {
      ok: true,
      value: [
        { kind: 'untap', objects: all },
        { kind: 'phaseOut', objects: all, until: 'sourceLeaves' },
      ],
      rule: clause.rule,
    };
  },
};

export const TIMEY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PHASE_OUT_UNTIL_SOURCE_LEAVES,
  UNTAP_ALL_THEN_PHASE_OUT,
];
