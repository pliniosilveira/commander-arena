/**
 * Lowerings of the Quandrix Unlimited deck, group G: "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d, 122.6).
 */
import type { Amount } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure, operand } from './clauses';
import { declareDividedTarget, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d, 122.6, 107.3a): the targets slot with `divide` (the total is the X the spell
 * announces, or a number, read as the spell is cast) and the engine's `distributeCounters` to it. A spell's own text only: the validation refuses a division of X in an ability.
 */
export const DISTRIBUTE_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'distributeCounters',
  id: 'lower.distribute-counters',
  needs: ['effect:distributeCounters', 'effect:doubleCounters', 'selector:target'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    const counter = arg(clause, 'counter');
    const count = arg(clause, 'count');
    if (to?.kind !== 'noun' || to.det !== 'target' || counter?.kind !== 'counterSpec') {
      return failure(clause);
    }
    if (count === undefined || (count.kind !== 'number' && count.kind !== 'x')) {
      return failure(clause);
    }
    // Numa, Joraga Chieftain (CR 603.12, 603.3d): in the reflexive ability of "you may pay {X}{X}" the X is the number paid, and the ability divides it as it goes on the stack.
    const reflexivePaid = ctx.owner === 'ability' && ctx.payXReflexive && count.kind === 'x';
    // Broodlord (CR 107.3m, 603.3d): in the enters trigger of the permanent itself, X is the X of the spell it came from, and the ability divides it as it goes on the stack.
    const enteredX = ctx.owner === 'ability' && ctx.entersX && count.kind === 'x';
    // Verdurous Gearhulk (CR 601.2d, 603.3d): a triggered ability divides a fixed number as it is put on the stack; the X an ability has is not announced, so it stays refused.
    const fixedInAbility = ctx.owner === 'ability' && count.kind === 'number';
    // Yannik, Scavenging Sentinel (CR 107.3c, 603.3d, 603.12): "..., where X is the exiled creature's power": an X the sentence itself defines is that amount, read as the ability goes on the stack.
    const definedInAbility = ctx.owner === 'ability' && ctx.xIs !== null && count.kind === 'x';
    if (
      ctx.owner !== 'spell' &&
      !reflexivePaid &&
      !enteredX &&
      !fixedInAbility &&
      !definedInAbility
    ) {
      return failure(clause);
    }
    // Biogenic Upgrade (CR 701.10): ", then double the number of +1/+1 counters on each of those creatures" is of the kind just distributed.
    const doubled = arg(clause, 'doubled');
    if (
      doubled !== undefined &&
      (doubled.kind !== 'counterSpec' || doubled.name !== counter.name)
    ) {
      return failure(clause);
    }
    const amount = lowerAmount(count, ctx, clause.rule);
    if (!amount.ok) return amount;
    const total: Amount = amount.value;
    const id = declareDividedTarget(to, ctx, total);
    if (!id.ok) return id;
    return {
      ok: true,
      value: [
        { kind: 'distributeCounters', to: { kind: 'target', id: id.value }, counter: counter.name },
        ...(doubled === undefined
          ? []
          : [
              {
                kind: 'doubleCounters' as const,
                objects: { kind: 'target' as const, id: id.value },
                counter: counter.name,
              },
            ]),
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "..., if you gained life this turn, distribute up to that many +1/+1 counters among any number of other target creatures" (CR 601.2d, 603.3d, 603.4, 119.3): the slot with
 * `divide` (the total is the life gained this turn, read as the ability is put on the stack, and the controller may give out less) and `distributeCounters` to it. "That many" is read
 * only in a triggered ability whose intervening "if" is "if you gained life this turn" (`ctx.lifeGainedIf`).
 */
export const DISTRIBUTE_COUNTERS_UP_TO_THAT_MANY: Lowering<IrClause, Effects> = {
  head: 'distributeCountersUpToThatMany',
  id: 'lower.distribute-counters-up-to-that-many',
  needs: ['effect:distributeCounters', 'selector:target', 'amount:lifeGainedThisTurn'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    const counter = arg(clause, 'counter');
    if (to?.kind !== 'noun' || to.det !== 'target' || counter?.kind !== 'counterSpec') {
      return failure(clause);
    }
    if (ctx.owner !== 'ability' || !ctx.lifeGainedIf) return failure(clause);
    const total: Amount = { kind: 'lifeGainedThisTurn' };
    const id = declareDividedTarget(to, ctx, total, true);
    if (!id.ok) return id;
    return {
      ok: true,
      value: [
        { kind: 'distributeCounters', to: { kind: 'target', id: id.value }, counter: counter.name },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Remove a +1/+1 counter from ~" (CR 122.1, 122.2): the engine's `removeCounters` of the permanent with the ability (`~`, or "it" in an ability about itself); it does something
 * only when a counter of the kind was there, which "If you do" reads (CR 608.2c).
 */
export const REMOVE_COUNTERS_SELF: Lowering<IrClause, Effects> = {
  head: 'removeCountersSelf',
  id: 'lower.remove-counters-self',
  needs: ['effect:removeCounters'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    const count = arg(clause, 'count');
    const from = arg(clause, 'from');
    if (counter?.kind !== 'counterSpec' || from?.kind !== 'noun' || count?.kind !== 'number') {
      return failure(clause);
    }
    // "this card" (and "it" after "if this card is suspended") is the source itself, which a card in exile (a suspended card, CR 702.62b) is as much as a permanent.
    const objects =
      from.det === 'thisCard' || (from.rule === 'noun.it' && ctx.suspendedIt)
        ? ({ ok: true, value: { kind: 'this' } } as const)
        : objectSelectorOf(from, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'this') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'removeCounters',
          objects: objects.value,
          counter: counter.name,
          count: count.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose odd or even. Return each creature with power of the chosen quality to its owner's hand." (CR 608.2d, 208.1, 400.3): the engine's `chooseOne` of two instructions, each the
 * return of every creature whose power is odd (or even) as that instruction runs; the creatures are those on the battlefield, whoever controls them, and each goes to its owner's hand.
 */
export const CHOOSE_PARITY_RETURN: Lowering<IrClause, Effects> = {
  head: 'chooseParityReturn',
  id: 'lower.choose-parity-return',
  needs: ['effect:chooseOne', 'effect:moveToZone', 'selector:powerParity'],
  lower(clause) {
    const give = (powerParity: 'odd' | 'even') => ({
      label: powerParity,
      effect: {
        kind: 'moveToZone' as const,
        objects: {
          kind: 'each' as const,
          filter: { zone: 'battlefield' as const, types: ['creature' as const], powerParity },
        },
        to: 'hand' as const,
      },
    });
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options: [give('odd'), give('even')] }],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose odd or even. Exile each creature with mana value of the chosen quality." (Extinction Event; CR 608.2d, 202.3, 406.3): the engine's `chooseOne` of two instructions, each the
 * exile of every creature whose mana value is odd (or even) as that instruction runs; the creatures are those on the battlefield, whoever controls them.
 */
export const CHOOSE_PARITY_EXILE: Lowering<IrClause, Effects> = {
  head: 'chooseParityExile',
  id: 'lower.choose-parity-exile',
  needs: ['effect:chooseOne', 'effect:exile', 'selector:manaValueParity'],
  lower(clause) {
    const give = (manaValueParity: 'odd' | 'even') => ({
      label: manaValueParity,
      effect: {
        kind: 'exile' as const,
        objects: {
          kind: 'each' as const,
          filter: { zone: 'battlefield' as const, types: ['creature' as const], manaValueParity },
        },
      },
    });
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options: [give('odd'), give('even')] }],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose odd or even. Creatures with mana value of that quality can't block this turn." (Twins of Discord, issue 115; CR 608.2d, 202.3, 509.1a, 611.2c): the engine's `chooseOne` of
 * two `restrictGroup` of `cantBlock` for the turn, each the creatures whose mana value is odd (or even) when blockers are declared, whoever controls them.
 */
export const CHOOSE_PARITY_CANT_BLOCK: Lowering<IrClause, Effects> = {
  head: 'chooseParityCantBlock',
  id: 'lower.choose-parity-cant-block',
  needs: ['effect:chooseOne', 'effect:restrictGroup', 'selector:manaValueParity'],
  lower(clause) {
    const give = (manaValueParity: 'odd' | 'even') => ({
      label: manaValueParity,
      effect: {
        kind: 'restrictGroup' as const,
        creatures: { types: ['creature' as const], manaValueParity },
        restriction: 'cantBlock' as const,
        duration: 'untilEndOfTurn' as const,
      },
    });
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options: [give('odd'), give('even')] }],
      rule: clause.rule,
    };
  },
};

/**
 * "Remove those counters" (Prize Pig, CR 122.1, 122.2, 608.2c): the engine's `removeCounters` of every counter of the kind the sentence's condition counted (the binding pass named it),
 * as many as the permanent has as the effect runs.
 */
export const REMOVE_THOSE_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'removeThoseCounters',
  id: 'lower.remove-those-counters',
  needs: ['effect:removeCounters', 'amount:countersOn'],
  lower(clause) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'counterSpec') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'removeCounters',
          objects: { kind: 'this' },
          counter: counter.name,
          count: { kind: 'countersOn', of: { kind: 'this' }, counter: counter.name },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const QUANDRIX_G_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DISTRIBUTE_COUNTERS,
  DISTRIBUTE_COUNTERS_UP_TO_THAT_MANY,
  REMOVE_COUNTERS_SELF,
  REMOVE_THOSE_COUNTERS,
  CHOOSE_PARITY_RETURN,
  CHOOSE_PARITY_CANT_BLOCK,
  CHOOSE_PARITY_EXILE,
];
