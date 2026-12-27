/**
 * Lowering of "Put your choice of a +1/+1, first strike, or trample counter on that creature" (CR 122.6, 608.2d): the engine's `chooseOne`, one option for each kind, whose effect is the same
 * `addCounters` of the same object as "put a first strike counter on that creature" lowers to. The choice is the controller's, as the effect resolves.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { REMOVE_COUNTERS_SELF } from './quandrix-g';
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

/**
 * "That player may put a doom counter on ~ or remove a doom counter from it." (Lavabrink Floodgates; CR 122.1, 608.2d; ruling: the player whose upkeep it is may put one, remove one, or do
 * nothing): the engine's `chooseOne` that is `optional` (one more answer, "Do nothing") and chosen by the player of the trigger, whose two options are the `addCounters` and the
 * `removeCounters` of the permanent with the ability, each lowered as the one-instruction sentence is. Only where the trigger has a player the text can call "that player".
 */
function playerMayPutOrRemoveCounter(
  addCounters: Lowering<IrClause, Effects>,
): Lowering<IrClause, Effects> {
  return {
    head: 'playerMayPutOrRemoveCounter',
    id: 'lower.player-may-put-or-remove-counter',
    needs: ['effect:chooseOne', 'effect:addCounters', 'effect:removeCounters'],
    lower(clause, ctx) {
      const counter = arg(clause, 'counter');
      const count = arg(clause, 'count');
      const objects = arg(clause, 'objects');
      const from = arg(clause, 'from');
      if (
        counter?.kind !== 'counterSpec' ||
        count === undefined ||
        objects === undefined ||
        from === undefined ||
        ctx.thatPlayer === null
      ) {
        return failure(clause);
      }
      const blocked = missingFeatures(ctx.thatPlayer.needs);
      if (blocked.length > 0) return failure(clause, blocked);
      const put = addCounters.lower({ ...clause, args: { objects, count, counter } }, ctx);
      if (!put.ok) return put;
      const take = REMOVE_COUNTERS_SELF.lower({ ...clause, args: { counter, count, from } }, ctx);
      if (!take.ok) return take;
      const [putOnly, ...putMore] = put.value;
      const [takeOnly, ...takeMore] = take.value;
      if (
        putOnly?.kind !== 'addCounters' ||
        takeOnly?.kind !== 'removeCounters' ||
        putMore.length > 0 ||
        takeMore.length > 0
      ) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'chooseOne',
            optional: true,
            chooser: ctx.thatPlayer.selector,
            options: [
              // CR 122.6: the player asked puts it.
              {
                label: `Put a ${counter.name} counter on it`,
                effect: { ...putOnly, by: ctx.thatPlayer.selector },
              },
              { label: `Remove a ${counter.name} counter from it`, effect: takeOnly },
            ],
          },
        ],
        rule: clause.rule,
      };
    },
  };
}

/**
 * "Put a plague counter on ~ or remove a plague counter from it." (Plague Boiler; CR 122.1, 608.2d): the controller's choice as the effect resolves, the engine's `chooseOne` of the
 * two one-instruction effects. CR 608.2d: with no such counter on the permanent the removal cannot be chosen, so the choice is made only when it has one and otherwise the counter
 * is just put.
 */
function putOrRemoveCounter(addCounters: Lowering<IrClause, Effects>): Lowering<IrClause, Effects> {
  return {
    head: 'putOrRemoveCounter',
    id: 'lower.put-or-remove-counter',
    needs: [
      'effect:chooseOne',
      'effect:conditional',
      'condition:amountIs',
      'amount:countersOn',
      'effect:addCounters',
      'effect:removeCounters',
    ],
    lower(clause, ctx) {
      const counter = arg(clause, 'counter');
      const count = arg(clause, 'count');
      const objects = arg(clause, 'objects');
      const from = arg(clause, 'from');
      if (
        counter?.kind !== 'counterSpec' ||
        count === undefined ||
        objects === undefined ||
        from === undefined
      ) {
        return failure(clause);
      }
      const put = addCounters.lower({ ...clause, args: { objects, count, counter } }, ctx);
      if (!put.ok) return put;
      const take = REMOVE_COUNTERS_SELF.lower({ ...clause, args: { counter, count, from } }, ctx);
      if (!take.ok) return take;
      const [putOnly, ...putMore] = put.value;
      const [takeOnly, ...takeMore] = take.value;
      if (
        putOnly?.kind !== 'addCounters' ||
        takeOnly?.kind !== 'removeCounters' ||
        putMore.length > 0 ||
        takeMore.length > 0
      ) {
        return failure(clause);
      }
      return {
        ok: true,
        value: [
          {
            kind: 'conditional',
            condition: {
              kind: 'amountIs',
              amount: { kind: 'countersOn', of: { kind: 'this' }, counter: counter.name },
              compare: { cmp: 'atLeast', value: 1 },
            },
            effect: {
              kind: 'chooseOne',
              options: [
                { label: `Put a ${counter.name} counter on it`, effect: putOnly },
                { label: `Remove a ${counter.name} counter from it`, effect: takeOnly },
              ],
            },
            else: putOnly,
          },
        ],
        rule: clause.rule,
      };
    },
  };
}

export const counterYourChoiceLowerings = (
  addCounters: Lowering<IrClause, Effects>,
): readonly Lowering<IrClause, Effects>[] => [
  putCounterChoice(addCounters),
  putOrRemoveCounter(addCounters),
  playerMayPutOrRemoveCounter(addCounters),
];
