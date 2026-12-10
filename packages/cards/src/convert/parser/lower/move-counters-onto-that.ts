/**
 * Lowering of "move a counter from ~ onto that creature" (Agent's Toolkit) and "move any number of counters from among creatures you control onto that creature" (Slippery Bogbonder; CR 122.5,
 * 608.2d): the engine's `moveCounter`. The "you may" before it is the controller's choice of none, which the engine asks as it runs (`acceptsOptional`).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

export const MOVE_COUNTERS_ONTO_THAT: Lowering<IrClause, Effects> = {
  head: 'moveCountersOntoThat',
  id: 'lower.move-counters-onto-that',
  needs: ['effect:moveCounter', 'selector:target', 'selector:triggerSubject'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const from = arg(clause, 'from');
    const to = arg(clause, 'to');
    if (to?.kind !== 'noun') return failure(clause);
    const destination = objectRefOf(to, ctx, { triggerSubject: true });
    if (!destination.ok) return destination;
    if (destination.value.kind !== 'target' && destination.value.kind !== 'triggerSubject') {
      return failure(clause);
    }
    if (from === undefined) {
      // "move a counter from ~ onto that creature": one counter of a kind the controller chooses, from the permanent with the ability.
      if (ctx.owner === 'spell') return failure(clause);
      // "move a shield counter from ~ onto target creature" (Diamond City): the kind is named.
      const counter = arg(clause, 'counter');
      return {
        ok: true,
        value: [
          {
            kind: 'moveCounter',
            from: { kind: 'this' },
            to: destination.value,
            ...(counter?.kind === 'counterSpec' ? { counter: counter.name } : {}),
          },
        ],
        rule: clause.rule,
      };
    }
    if (from.kind !== 'noun') return failure(clause);
    const objects = objectSelectorOf(from, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'each') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'moveCounter', from: objects.value, to: destination.value, anyNumber: true }],
      rule: clause.rule,
    };
  },
};

export const MOVE_COUNTERS_ONTO_THAT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  MOVE_COUNTERS_ONTO_THAT,
];
