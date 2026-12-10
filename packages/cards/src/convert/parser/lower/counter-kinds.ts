/**
 * Lowering of the kinds-of-counter instructions of the Bedecked Brokers deck (issue 171, group 1; CR 122.1, 608.2c): "for each kind of counter among/on <permanents or a target>, <do something with a
 * counter of that kind>" and "put the same number of each kind of counter on that creature". The engine's `forEachCounterKind` (`rules/counter-kinds.ts`), whose body names the kind with `counterKind`.
 */
import type { CounterKindSource, Effect, ObjectSelector } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const ITERATED = { kind: 'iterated' } as const;

/** One counter of the kind the loop is on, put on `objects`. */
const putOfKind = (objects: ObjectSelector): Effect => ({
  kind: 'addCounters',
  objects,
  counter: '',
  counterKind: ITERATED,
  count: 1,
});

export const FOR_EACH_COUNTER_KIND: Lowering<IrClause, Effects> = {
  head: 'forEachCounterKind',
  id: 'lower.for-each-counter-kind',
  needs: [
    'effect:forEachCounterKind',
    'effect:addCounters',
    'effect:chooseOne',
    'effect:chooseObjects',
    'selector:chosen',
    'selector:target',
  ],
  lower(clause, ctx) {
    const body = arg(clause, 'body');
    if (body?.kind !== 'name') return failure(clause);
    const group = operand(clause, 'group');
    const target = operand(clause, 'target');
    let from: CounterKindSource;
    if (group?.kind === 'noun' && target === undefined) {
      // "among creatures you control", "on permanents you control": the battlefield permanents, as a count of them names them.
      const { zone, ...rest } = group.filter;
      const filter = lowerFilter({
        ...group,
        filter: zone === 'battlefield' || zone === undefined ? rest : group.filter,
      });
      if (!filter.ok) return filter;
      from = { kind: 'among', filter: filter.value };
    } else if (target?.kind === 'noun' && group === undefined) {
      // "on target permanent or player" (Skyship Plunderer): the target the ability declares, a permanent or a player.
      const selector = playerSelectorOf(target, ctx);
      if (!selector.ok) return selector;
      if (selector.value.kind !== 'target') return failure(clause);
      from = { kind: 'onTarget', id: selector.value.id };
    } else {
      return failure(clause);
    }
    if (body.name === 'give') {
      // "give that permanent or player another counter of that kind": the target the loop reads, given one more of each of its kinds.
      if (from.kind !== 'onTarget') return failure(clause);
      const to: ObjectSelector = { kind: 'target', id: from.id };
      return {
        ok: true,
        value: [{ kind: 'forEachCounterKind', from, effect: putOfKind(to) }],
        rule: clause.rule,
      };
    }
    if (from.kind !== 'among') return failure(clause);
    if (body.name === 'putEither') {
      // "put a counter of that kind on either of those tokens" (Exotic Pets, CR 608.2d): the controller chooses one of the objects the instruction before made, for each kind. The engine
      // refuses the card when no instruction before it made objects (`fromMoved`).
      const effect: Effect = {
        kind: 'forEachCounterKind',
        from,
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'chooseObjects',
              id: 'kindToken',
              filter: { controller: 'you' },
              count: 1,
              exactly: true,
              fromMoved: true,
            },
            putOfKind({ kind: 'chosen', id: 'kindToken' }),
          ],
        },
      };
      return { ok: true, value: [effect], rule: clause.rule };
    }
    return eachObject(
      clause,
      ctx,
      (objects): Effect => ({
        kind: 'forEachCounterKind',
        from,
        effect:
          body.name === 'putChoice'
            ? {
                // "you may put your choice of a +1/+1 counter or a counter of that kind on ~" (Bribe Taker, CR 608.2d): a choice for each kind, which may be declined.
                kind: 'chooseOne',
                optional: true,
                options: [
                  {
                    label: 'a +1/+1 counter',
                    effect: { kind: 'addCounters', objects, counter: '+1/+1', count: 1 },
                  },
                  { label: 'a counter of that kind', effect: putOfKind(objects) },
                ],
              }
            : putOfKind(objects),
      }),
      'objects',
    );
  },
};

export const PUT_SAME_NUMBER_EACH_KIND: Lowering<IrClause, Effects> = {
  head: 'putSameNumberEachKind',
  id: 'lower.put-same-number-each-kind',
  needs: ['effect:forEachCounterKind', 'effect:addCounters', 'amount:eachKindCount'],
  lower: (clause, ctx) =>
    eachObject(
      clause,
      ctx,
      // "put the same number of each kind of counter on that creature" (Denry Klin, CR 122.6): for each kind of counter this permanent has, as many counters of it on the creature of the trigger.
      (objects): Effect => ({
        kind: 'forEachCounterKind',
        from: { kind: 'on', objects: { kind: 'this' } },
        effect: {
          kind: 'addCounters',
          objects,
          counter: '',
          counterKind: ITERATED,
          count: { kind: 'eachKindCount' },
        },
      }),
      'objects',
      { triggerSubject: true },
    ),
};

export const COUNTER_KINDS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  FOR_EACH_COUNTER_KIND,
  PUT_SAME_NUMBER_EACH_KIND,
];
