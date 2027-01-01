/**
 * Lowerings of group 3 of the Galadriel deck (issue 43): "Exchange control of ~ and target nonland permanent", "counter up to one target spell unless its controller pays mana equal to
 * ...", "Draw a card and reveal it. Remove a number of loyalty counters equal to that card's mana value from ~." and "Its activated abilities can't be activated this turn."
 */
import type { Cost, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { lowerAmount } from './amounts';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerCost } from './costs';
import { objectRefOf, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Exchange control of ~ and target nonland permanent." and "exchange control of target creature you control and target creature an opponent controls" (CR 701.12a, 701.12b): the
 * engine's `exchangeControl` of the permanent with the ability and a target, or of two targets (a slot each); whether the two are controlled by two players and still on the
 * battlefield, and whether each target is still legal, is read as the effect resolves.
 */
const EXCHANGE_CONTROL: Lowering<IrClause, Effects> = {
  head: 'exchangeControl',
  id: 'lower.exchange-control',
  needs: ['effect:exchangeControl', 'selector:target'],
  lower(clause, ctx) {
    const first = arg(clause, 'first');
    const second = arg(clause, 'second');
    if (first?.kind !== 'noun' || second?.kind !== 'noun') return failure(clause);
    const a = objectSelectorOf(first, ctx);
    if (!a.ok) return a;
    const b = objectSelectorOf(second, ctx);
    if (!b.ok) return b;
    // The permanent with the ability and a target, or two targets (Chromeshell Crab, CR 115.1): the kinds the engine's validator accepts.
    if (b.value.kind !== 'target' || (a.value.kind !== 'this' && a.value.kind !== 'target')) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [{ kind: 'exchangeControl', first: a.value, second: b.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Exchange control of two target creatures." (Shifting Grift; CR 701.12a, 701.12b, 115.3): the engine's `exchangeControl` without `second`, one target slot of exactly two whose
 * targets are the two sides. If one of them is no longer a legal target as it resolves, the slot names one permanent and no part of the exchange happens.
 */
const EXCHANGE_CONTROL_OF_TWO: Lowering<IrClause, Effects> = {
  head: 'exchangeControlOfTwo',
  id: 'lower.exchange-control-of-two',
  needs: ['effect:exchangeControl', 'selector:target', 'ability:exchangeControlOfTwoTargets'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (
      objects?.kind !== 'noun' ||
      !objects.plural ||
      objects.upTo ||
      objects.count?.kind !== 'number' ||
      objects.count.value !== 2
    ) {
      return failure(clause);
    }
    const pair = objectSelectorOf(objects, ctx);
    if (!pair.ok) return pair;
    if (pair.value.kind !== 'target') return failure(clause);
    return { ok: true, value: [{ kind: 'exchangeControl', first: pair.value }], rule: clause.rule };
  },
};

/**
 * "Counter [up to one] target spell unless its controller pays mana equal to <amount>." (CR 118.12a, 608.2c): the engine's `counterUnlessPays` with the amount of generic mana, read as
 * it resolves. The spell is a target slot of the spell; "up to one" makes the slot optional (a minimum of 0).
 */
const COUNTER_UNLESS_PAYS_AMOUNT: Lowering<IrClause, Effects> = {
  head: 'counterUnlessPaysAmount',
  id: 'lower.counter-unless-pays-amount',
  needs: ['effect:counterUnlessPays', 'selector:target'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const amount = arg(clause, 'amount');
    if (objects?.kind !== 'noun' || amount === undefined) return failure(clause);
    const spell = objectRefOf(objects, ctx);
    if (!spell.ok) return spell;
    if (spell.value.kind !== 'target') return failure(clause);
    const how = (() => {
      switch (amount.kind) {
        case 'aggregate':
        case 'countOf':
        case 'powerOf':
        case 'x': // Spectral Denial (CR 107.3a): the X announced for the counterspell itself.
          return lowerAmount(amount, ctx, clause.rule);
        default:
          return failure(clause);
      }
    })();
    if (!how.ok) return how;
    // Spell Stutter (issue 138): "pays {2} plus an additional {1} for each Faerie you control": the fixed generic cost the counted amount is added to.
    const fixedArg = arg(clause, 'fixed');
    const fixed: Cost[] = [];
    if (fixedArg !== undefined) {
      if (fixedArg.kind !== 'costList') return failure(clause);
      for (const c of fixedArg.costs) {
        const lowered = lowerCost(c);
        if (!lowered.ok) return lowered;
        fixed.push(lowered.value);
      }
    }
    const effect: Effect = {
      kind: 'counterUnlessPays',
      objects: spell.value,
      cost: fixed,
      genericAmount: how.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Draw a card and reveal it. Remove a number of loyalty counters equal to that card's mana value from ~." (CR 701.20a, 400.7j, 202.3, 122.1): the engine's `draw` with `reveal`, then
 * `removeCounters` of the counters of the kind the text names, as many as the mana value of the card drawn (`moved`), from the permanent with the ability.
 */
const DRAW_REVEAL_REMOVE: Lowering<IrClause, Effects> = {
  head: 'drawRevealRemove',
  id: 'lower.draw-reveal-remove',
  needs: ['effect:draw', 'effect:removeCounters', 'amount:manaValueOf', 'selector:moved'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    const from = arg(clause, 'from');
    if (counter?.kind !== 'counterSpec' || from?.kind !== 'noun') return failure(clause);
    const objects = objectSelectorOf(from, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'this') return failure(clause);
    const effects: Effect[] = [
      { kind: 'draw', player: { kind: 'you' }, count: 1, reveal: true },
      {
        kind: 'removeCounters',
        objects: objects.value,
        counter: counter.name,
        count: { kind: 'manaValueOf', of: { kind: 'moved' } },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Its activated abilities can't be activated this turn." (CR 602.5, 605.1a, 611.2): the engine's `restrict` of `cantActivateAbilities` until end of turn, for the permanent an
 * earlier instruction of the text named (a target).
 */
const CANT_ACTIVATE: Lowering<IrClause, Effects> = {
  head: 'cantActivate',
  id: 'lower.cant-activate',
  needs: ['effect:restrict'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'restrict',
      objects,
      restriction: 'cantActivateAbilities',
      duration: 'untilEndOfTurn',
    }));
  },
};

export const GALADRIEL_G3_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXCHANGE_CONTROL,
  EXCHANGE_CONTROL_OF_TWO,
  COUNTER_UNLESS_PAYS_AMOUNT,
  DRAW_REVEAL_REMOVE,
  CANT_ACTIVATE,
];
