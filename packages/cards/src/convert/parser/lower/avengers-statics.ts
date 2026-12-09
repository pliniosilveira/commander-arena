/**
 * Lowering of the Avengers Assemble deck, group "statics" (issue 82, Heroic Sacrifice; CR 115.1, 614.9, 603.7, 603.10a, 122.1, 514.2): "Choose target creature you control. Until end of
 * turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. When that creature dies this turn, put its counters on up to one target
 * creature you control and draw a card." Same contract as effects.ts: each lowering declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import type { FeatureRef } from './features';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * The creature is a target of the spell (`redirectDamageTo` of that target for the creatures of the controller, besides the controller), and `delayedDies` of the same target makes the
 * delayed ability, which has a target slot of its own: its effect puts the counters the creature had as it died (`putCountersOf` of the `triggerSubject`, last-known information) on
 * that target and draws a card.
 */
const CHOOSE_TARGET_REDIRECT_DIES: Lowering<IrClause, Effects> = {
  head: 'chooseTargetRedirectDies',
  id: 'lower.choose-target-redirect-dies',
  needs: [
    'effect:redirectDamageTo',
    'effect:delayedDies',
    'effect:putCountersOf',
    'effect:draw',
    'effect:sequence',
    'selector:target',
    'selector:triggerSubject',
    'duration:untilEndOfTurn',
  ],
  lower(clause, ctx) {
    const chosen = operand(clause, 'objects');
    const slot = operand(clause, 'counterTarget');
    if (chosen?.kind !== 'noun' || chosen.det !== 'target') return failure(clause);
    if (slot?.kind !== 'noun' || slot.det !== 'target') return failure(clause);
    const objects = objectSelectorOf(chosen, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    // The target slot of the delayed ability is its own (CR 603.3d): it is declared here and taken out of the spell's slots.
    const before = ctx.targets.length;
    const to = objectSelectorOf(slot, ctx);
    const own = ctx.targets.splice(before);
    if (!to.ok) return to;
    if (to.value.kind !== 'target') return failure(clause);
    const redirect: Effect = {
      kind: 'redirectDamageTo',
      to: objects.value,
      permanents: { types: ['creature'], controller: 'you' },
      duration: 'untilEndOfTurn',
    };
    const delayed: Effect = {
      kind: 'delayedDies',
      objects: objects.value,
      targets: own,
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'putCountersOf', from: { kind: 'triggerSubject' }, to: to.value },
          { kind: 'draw', player: { kind: 'you' }, count: 1 },
        ],
      },
    };
    return { ok: true, value: [redirect, delayed], rule: clause.rule };
  },
};

export const AVENGERS_STATICS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_TARGET_REDIRECT_DIES,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const AVENGERS_STATICS_NEEDS: readonly FeatureRef[] = [
  'effect:redirectDamageTo',
  'effect:delayedDies',
  'effect:putCountersOf',
  'effect:draw',
  'effect:sequence',
  'selector:target',
  'selector:triggerSubject',
  'duration:untilEndOfTurn',
];
