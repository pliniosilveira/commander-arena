/**
 * Lowering of "Counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost
 * for as long as it remains exiled." Same contract as effects.ts: each lowering declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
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

export const COUNTER_EXILE_CAST_WHILE_EXILED_LOWERINGS = [
  COUNTER_BOTTOM_INSTEAD,
  COUNTER_TOP_OR_BOTTOM_INSTEAD,
  COUNTER_EXILE_CAST_WHILE_EXILED,
  COUNTER_EXILE_INSTEAD,
];
