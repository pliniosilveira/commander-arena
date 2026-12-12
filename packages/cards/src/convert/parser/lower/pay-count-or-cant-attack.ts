/**
 * Lowering of the Science! (Fallout) deck, Overencumbered: same contract as effects.ts, it declares the engine features it needs and is checked before it runs.
 */
import type { CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

/**
 * "That player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat." (CR 118.12a, 107.3, 508.1a, 511.3): the engine's `unlessPays` of the player
 * the trigger is about (`ctx.thatPlayer`, the player whose turn it is) with `xIsCount` of the permanents of the type that player controls, and `restrictGroup` of `cantAttack` for every
 * creature until the end of combat. Refused where "that player" names no player.
 */
const COUNTED: readonly CardType[] = ['artifact', 'creature', 'enchantment', 'land'];

const PAY_COUNT_OR_CANT_ATTACK: Lowering<IrClause, Effects> = {
  head: 'payCountOrCantAttack',
  id: 'lower.pay-count-or-cant-attack',
  needs: ['effect:unlessPays', 'effect:restrictGroup', 'cost:mana', 'duration:thisCombat'],
  lower(clause, ctx) {
    const counted = arg(clause, 'counted');
    if (counted?.kind !== 'name' || ctx.thatPlayer === null) return failure(clause);
    const type = COUNTED.find((t) => t === counted.name);
    if (type === undefined) return failure(clause);
    const missing = missingFeatures([
      'effect:unlessPays',
      'effect:restrictGroup',
      'cost:mana',
      'duration:thisCombat',
      ...ctx.thatPlayer.needs,
    ]);
    if (missing.length > 0)
      return { ok: false, needs: missing, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        {
          kind: 'unlessPays',
          player: ctx.thatPlayer.selector,
          cost: [{ kind: 'mana', symbols: ['X'] }],
          xIsCount: { types: [type], controller: 'you' },
          effect: {
            kind: 'restrictGroup',
            creatures: { types: ['creature'] },
            restriction: 'cantAttack',
            duration: 'thisCombat',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PAY_COUNT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PAY_COUNT_OR_CANT_ATTACK,
];
