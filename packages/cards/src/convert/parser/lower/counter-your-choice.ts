/**
 * Lowering of "Put your choice of a +1/+1, first strike, or trample counter on that creature" (CR 122.6, 608.2d): the engine's `chooseOne`, one option for each kind, whose effect is the same
 * `addCounters` of the same object as "put a first strike counter on that creature" lowers to. The choice is the controller's, as the effect resolves.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** `addCounters` is the lowering of "put a counter on ..." (`lower/effects.ts` passes it in: importing it here would be a cycle). */
function putCounterChoice(addCounters: Lowering<IrClause, Effects>): Lowering<IrClause, Effects> {
  return {
    head: 'putCounterChoice',
    id: 'lower.put-counter-choice',
    needs: ['effect:chooseOne', 'effect:addCounters'],
    lower(clause, ctx) {
      const list = arg(clause, 'kinds');
      const objects = arg(clause, 'objects');
      if (list?.kind !== 'name' || objects === undefined) return failure(clause);
      const options: { label: string; effect: Effect }[] = [];
      for (const name of list.name.split(',')) {
        // Each option is lowered as the one-kind sentence would be, so the object and what the engine needs are checked as they are for that sentence.
        const single = addCounters.lower(
          {
            ...clause,
            args: {
              objects,
              count: { kind: 'number', value: 1, span: list.span },
              counter: { kind: 'counterSpec', name, span: list.span, rule: list.rule },
            },
          },
          ctx,
        );
        if (!single.ok) return single;
        const [only, ...more] = single.value;
        if (only === undefined || more.length > 0) return failure(clause);
        options.push({ label: `a ${name} counter`, effect: only });
      }
      return { ok: true, value: [{ kind: 'chooseOne', options }], rule: clause.rule };
    },
  };
}

export const counterYourChoiceLowerings = (
  addCounters: Lowering<IrClause, Effects>,
): readonly Lowering<IrClause, Effects>[] => [putCounterChoice(addCounters)];
