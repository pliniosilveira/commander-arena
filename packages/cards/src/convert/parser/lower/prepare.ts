import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

export const PREPARE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  {
    head: 'prepare',
    id: 'lower.prepare',
    needs: ['effect:prepare'],
    lower: (clause) => ({
      ok: true,
      value: [{ kind: 'prepare', objects: { kind: 'this' } }],
      rule: clause.rule,
    }),
  },
  {
    head: 'delayedCombatPrepare',
    id: 'lower.delayed-combat-prepare',
    needs: ['effect:delayedCombatDamage', 'effect:prepare'],
    lower: (clause, ctx) => {
      const objects = arg(clause, 'objects');
      if (objects?.kind !== 'noun') return failure(clause);
      const lowered = objectSelectorOf(objects, ctx);
      if (!lowered.ok) return lowered;
      return {
        ok: true,
        value: [
          {
            kind: 'delayedCombatDamage',
            objects: lowered.value,
            effect: { kind: 'prepare', objects: { kind: 'this' } },
          },
        ],
        rule: clause.rule,
      };
    },
  },
  {
    // Long River Lurker (CR 603.7c, 510.2, 514.2): each time that creature deals combat damage this turn, its controller may exile it and return it under its owner's control.
    head: 'delayedCombatFlicker',
    id: 'lower.delayed-combat-flicker',
    needs: [
      'effect:delayedCombatDamage',
      'effect:may',
      'effect:exile',
      'effect:conditional',
      'condition:didPrevious',
      'effect:moveToZone',
      'selector:moved',
    ],
    lower: (clause, ctx) => {
      const objects = arg(clause, 'objects');
      if (objects?.kind !== 'noun') return failure(clause);
      const lowered = objectSelectorOf(objects, ctx);
      if (!lowered.ok) return lowered;
      return {
        ok: true,
        value: [
          {
            kind: 'delayedCombatDamage',
            objects: lowered.value,
            to: 'any',
            until: 'endOfTurn',
            // "You may exile it. If you do, return it ...": the return reads whether the exile was done (`didPrevious`) and moves the card it exiled (`moved`, CR 400.7j).
            effect: {
              kind: 'sequence',
              effects: [
                { kind: 'may', effect: { kind: 'exile', objects: { kind: 'triggerSubject' } } },
                {
                  kind: 'conditional',
                  condition: { kind: 'didPrevious' },
                  effect: {
                    kind: 'moveToZone',
                    objects: { kind: 'moved' },
                    to: 'battlefield',
                    controller: 'owner',
                  },
                },
              ],
            },
          },
        ],
        rule: clause.rule,
      };
    },
  },
];
