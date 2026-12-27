import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

export const GRAVEYARD_CHOICE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  {
    head: 'sacrificedReturnAnother',
    id: 'lower.sacrificed-return-another',
    needs: ['effect:moveToZone', 'effect:conditional', 'condition:thisWayAtLeast'],
    lower(clause, ctx) {
      const noun = operand(clause, 'objects');
      if (noun?.kind !== 'noun') return failure(clause);
      // "If you sacrificed a creature this way" (Rise of the Witch-king, CR 608.2c): the sacrifice before it took creatures, so what you sacrificed was one.
      if (arg(clause, 'creature') !== undefined && ctx.lastEffectKind !== 'sacrifice') {
        return failure(clause);
      }
      const filter = lowerFilter(noun);
      if (!filter.ok) return filter;
      const move = {
        kind: 'moveToZone' as const,
        objects: {
          kind: 'choose' as const,
          filter: filter.value,
          optional: true as const,
          exceptSacrificed: true as const,
        },
        // CR 110.2a: a card put onto the battlefield by an effect enters under the control of the effect's controller, who here owns it.
        to: arg(clause, 'battlefield') === undefined ? ('hand' as const) : ('battlefield' as const),
      };
      return {
        ok: true,
        value: [
          {
            kind: 'conditional',
            condition: { kind: 'thisWayAtLeast', what: 'sacrificedOwn', count: 1 },
            effect: move,
          },
        ],
        rule: clause.rule,
      };
    },
  },
  {
    head: 'removeAllPlayerCounters',
    id: 'lower.remove-all-player-counters',
    needs: ['effect:removeAllPlayerCounters'],
    lower(clause, ctx) {
      const noun = operand(clause, 'player');
      if (noun?.kind !== 'noun') return failure(clause);
      const player = playerSelectorOf(noun, ctx);
      if (!player.ok) return player;
      return {
        ok: true,
        value: [{ kind: 'removeAllPlayerCounters', player: player.value }],
        rule: clause.rule,
      };
    },
  },
  {
    // CR 122.1i, 728.1 (Survivor's Med Kit): "Target player loses all rad counters."
    head: 'removeAllRadCounters',
    id: 'lower.remove-all-rad-counters',
    needs: ['effect:removeAllRadCounters'],
    lower(clause, ctx) {
      const noun = operand(clause, 'player');
      if (noun?.kind !== 'noun') return failure(clause);
      const player = playerSelectorOf(noun, ctx);
      if (!player.ok) return player;
      return {
        ok: true,
        value: [{ kind: 'removeAllRadCounters', player: player.value }],
        rule: clause.rule,
      };
    },
  },
];
