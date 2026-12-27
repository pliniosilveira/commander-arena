/**
 * Lowering of the choice of a kind of counter of the Bedecked Brokers deck (issue 171, group 2; CR 122.1, 608.2c, 608.2d): the engine's `chooseCounterKind` and an `addCounters` with `counterKind`
 * `chosen` (`rules/choose-counter-kind.ts`). "Choose a kind of counter on a creature you control" first has the controller choose the creature (`chooseObjects`), so that the sentence after it,
 * "put a counter of that kind on each other creature you control", leaves that creature out.
 */
import type { CounterKindSource, Effect, ObjectSelector } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** The id the creature that "a kind of counter on a creature you control" is chosen from is remembered under. */
const KIND_SOURCE = 'counterKindSource';

export const CHOOSE_COUNTER_KIND: Lowering<IrClause, Effects> = {
  head: 'chooseCounterKind',
  id: 'lower.choose-counter-kind',
  needs: ['effect:chooseCounterKind', 'effect:chooseObjects', 'selector:chosen'],
  lower(clause, ctx) {
    const form = arg(clause, 'form');
    if (form?.kind !== 'name') return failure(clause);
    if (form.name === 'counterOnPermanent') {
      // "choose a counter on a permanent you control" (Aven Courier): any kind a permanent of the controller has.
      const from: CounterKindSource = { kind: 'among', filter: { controller: 'you' } };
      return {
        ok: true,
        value: [{ kind: 'chooseCounterKind', from }],
        rule: clause.rule,
      };
    }
    if (form.name === 'counterOnTarget') {
      // "choose a counter on target permanent" (Ichormoon Gauntlet, CR 115.1, 608.2d): the target of the ability; with no counter on it nothing is chosen.
      const target = operand(clause, 'objects');
      if (target?.kind !== 'noun') return failure(clause);
      const on = objectSelectorOf(target, ctx);
      if (!on.ok) return on;
      return {
        ok: true,
        value: [{ kind: 'chooseCounterKind', from: { kind: 'on', objects: on.value } }],
        rule: clause.rule,
      };
    }
    if (form.name === 'kindOnCreature') {
      // "choose a kind of counter on a creature you control" (Contractual Safeguard): a creature with a counter, then a kind it has.
      return {
        ok: true,
        value: [
          {
            kind: 'chooseObjects',
            id: KIND_SOURCE,
            filter: { controller: 'you', types: ['creature'], hasCounter: true },
            count: 1,
            exactly: true,
          },
          {
            kind: 'chooseCounterKind',
            from: { kind: 'on', objects: { kind: 'chosen', id: KIND_SOURCE } },
          },
        ],
        rule: clause.rule,
      };
    }
    const kinds = arg(clause, 'kinds');
    const self = operand(clause, 'self');
    if (form.name !== 'random' || kinds?.kind !== 'name' || self?.kind !== 'noun') {
      return failure(clause);
    }
    const missingOn = objectSelectorOf(self, ctx);
    if (!missingOn.ok) return missingOn;
    if (missingOn.value.kind !== 'this') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseCounterKind',
          random: true,
          from: { kind: 'listed', kinds: kinds.name.split(', '), missingOn: missingOn.value },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PUT_COUNTER_OF_CHOSEN_KIND: Lowering<IrClause, Effects> = {
  head: 'putCounterOfChosenKind',
  id: 'lower.put-counter-of-chosen-kind',
  needs: ['effect:addCounters', 'selector:chosen', 'selector:target'],
  lower(clause, ctx) {
    const lacking = arg(clause, 'ifLacking');
    return eachObject(
      clause,
      ctx,
      (objects: ObjectSelector): Effect => ({
        kind: 'addCounters',
        // "each other creature you control" after "choose a kind of counter on a creature you control": the creature the kind was chosen from is the one left out.
        objects:
          objects.kind === 'each' && objects.filter.other === true
            ? {
                ...objects,
                filter: { ...objects.filter, other: false },
                except: { kind: 'chosen', id: KIND_SOURCE },
              }
            : objects,
        counter: '',
        counterKind: { kind: 'chosen' },
        count: 1,
        ...(lacking === undefined ? {} : { ifLacking: true as const }),
      }),
    );
  },
};

export const ADD_CHOSEN_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'addChosenCounters',
  id: 'lower.add-chosen-counters',
  needs: ['effect:addChosenCounters'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects): Effect => ({ kind: 'addChosenCounters', objects }));
  },
};

export const COUNTER_KIND_CHOICE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_COUNTER_KIND,
  PUT_COUNTER_OF_CHOSEN_KIND,
  ADD_CHOSEN_COUNTERS,
];
