/**
 * Lowering of "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost
 * for as long as it remains exiled." Same contract as effects.ts: each lowering declares the engine features it needs and is checked before it runs.
 */
import type { Cost } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerCost } from './costs';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

/**
 * (CR 701.6a, 614.1a, 118.9, 611.2b, 406.3): the engine's `counter` with `exileInstead`, then the `mayPlay` of the card it exiled (`moved`, which is empty when the spell was not
 * countered), cast only, for no mana cost, for as long as the card remains in exile.
 */
export const COUNTER_EXILE_CAST_WHILE_EXILED: Lowering<IrClause, Effects> = {
  head: 'counterExileCastWhileExiled',
  id: 'lower.counter-exile-cast-while-exiled',
  needs: ['effect:counter', 'effect:mayPlay'],
  lower(clause, ctx) {
    const countered = eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      exileInstead: true,
    }));
    if (!countered.ok) return countered;
    if (countered.value.length !== 1) return failure(clause);
    return {
      ok: true,
      value: [
        ...countered.value,
        {
          kind: 'mayPlay',
          objects: { kind: 'moved' },
          free: true,
          castOnly: true,
          lasts: 'whileExiled',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard." (Force of Negation, CR 701.6a, 614.1a): the engine's `counter` with `exileInstead`. */
export const COUNTER_EXILE_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterExileInstead',
  id: 'lower.counter-exile-instead',
  needs: ['effect:counter'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      exileInstead: true,
    }));
  },
};

/** "Counter target spell. If that spell is countered this way, put it on the bottom of its owner's library instead of into that player's graveyard." (Spell Crumple, CR 701.6a, 614.1a): the engine's `counter` with `bottomInstead`. */
export const COUNTER_BOTTOM_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterBottomInstead',
  id: 'lower.counter-bottom-instead',
  needs: ['effect:counter'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      bottomInstead: true,
    }));
  },
};

/** "Counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard." (Memory Lapse, CR 701.6a, 614.1a): the engine's `counter` with `topInstead`. */
export const COUNTER_TOP_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterTopInstead',
  id: 'lower.counter-top-instead',
  needs: ['effect:counter'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      topInstead: true,
    }));
  },
};

/** "... put it into its owner's hand instead of into that player's graveyard." (Remand, CR 701.6a, 614.1a): the engine's `counter` with `handInstead`. */
export const COUNTER_HAND_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterHandInstead',
  id: 'lower.counter-hand-instead',
  needs: ['effect:counter'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      handInstead: true,
    }));
  },
};

/**
 * "Counter target spell unless its controller pays {4}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard." (Spell Shrivel, CR 701.6a, 614.1a,
 * 118.12a): the engine's `counterUnlessPays` of a target spell with `exileInstead`.
 */
export const COUNTER_UNLESS_EXILE_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterUnlessPaysExileInstead',
  id: 'lower.counter-unless-exile-instead',
  needs: ['effect:counterUnlessPays', 'cost:mana'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const costs = arg(clause, 'cost');
    if (objects?.kind !== 'noun' || costs?.kind !== 'costList') return failure(clause);
    const spell = objectRefOf(objects, ctx);
    if (!spell.ok) return spell;
    if (spell.value.kind !== 'target') return failure(clause);
    const cost: Cost[] = [];
    for (const item of costs.costs) {
      const lowered = lowerCost(item);
      if (!lowered.ok) return lowered;
      cost.push(lowered.value);
    }
    return {
      ok: true,
      value: [{ kind: 'counterUnlessPays', objects: spell.value, cost, exileInstead: true }],
      rule: clause.rule,
    };
  },
};

/** "... put that card on your choice of the top or bottom of its owner's library ..." (Hinder, CR 701.6a, 614.1a, 608.2d): the engine's `counter` with `topOrBottomInstead`. */
export const COUNTER_TOP_OR_BOTTOM_INSTEAD: Lowering<IrClause, Effects> = {
  head: 'counterTopOrBottomInstead',
  id: 'lower.counter-top-or-bottom-instead',
  needs: ['effect:counter'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      topOrBottomInstead: true,
    }));
  },
};

/**
 * "Counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner's graveyard. If it doesn't have suspend, it gains
 * suspend." (Delay, CR 701.6a, 614.1a, 122.1, 702.62a): the engine's `counter` with `exileInstead`, then the counters and suspend (kept while the card stays in exile) on `moved`, which is
 * empty when the spell was not countered. A card that has suspend keeps the one ability it has.
 */
export const COUNTER_EXILE_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'counterExileTimeSuspend',
  id: 'lower.counter-exile-time-suspend',
  needs: ['effect:counter', 'effect:addCounters', 'effect:grantKeyword', 'selector:moved'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    const countered = eachObject(clause, ctx, (objects) => ({
      kind: 'counter',
      objects,
      exileInstead: true,
    }));
    if (!countered.ok) return countered;
    if (countered.value.length !== 1) return failure(clause);
    return {
      ok: true,
      value: [
        ...countered.value,
        { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'time', count: count.value },
        {
          kind: 'grantKeyword',
          objects: { kind: 'moved' },
          keyword: { kind: 'suspend', count: 0, cost: [] },
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it. If you lose the flip, counter that spell." (Invert
 * Polarity, CR 705.2, 112.2, 115.7d, 701.6a): the controller calls the flip as this resolves; winning takes the spell (for good: it is a spell) and asks for new targets, losing counters it.
 */
export const FLIP_FOR_SPELL_CONTROL: Lowering<IrClause, Effects> = {
  head: 'flipForSpellControl',
  id: 'lower.flip-for-spell-control',
  needs: [
    'effect:chooseOne',
    'effect:coinFlip',
    'effect:conditional',
    'effect:gainControl',
    'effect:chooseNewTargets',
    'effect:counter',
    'condition:coinFlipWon',
  ],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const spell = objectRefOf(objects, ctx, {});
    if (!spell.ok) return spell;
    if (spell.value.kind !== 'target') return failure(clause);
    ctx.flipped = true;
    ctx.flippedByOther = false;
    const target = spell.value;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: [
            { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
            { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
          ],
        },
        {
          kind: 'conditional',
          condition: { kind: 'coinFlipWon' },
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'gainControl', objects: target, duration: 'permanent' },
              { kind: 'chooseNewTargets', spell: target },
            ],
          },
          else: { kind: 'counter', objects: target },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const COUNTER_EXILE_CAST_WHILE_EXILED_LOWERINGS = [
  FLIP_FOR_SPELL_CONTROL,
  COUNTER_EXILE_TIME_SUSPEND,
  COUNTER_BOTTOM_INSTEAD,
  COUNTER_TOP_OR_BOTTOM_INSTEAD,
  COUNTER_TOP_INSTEAD,
  COUNTER_HAND_INSTEAD,
  COUNTER_UNLESS_EXILE_INSTEAD,
  COUNTER_EXILE_CAST_WHILE_EXILED,
  COUNTER_EXILE_INSTEAD,
];
