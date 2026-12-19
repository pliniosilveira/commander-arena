/**
 * Static rule of the Yuriko deck (issue 1120, Shadow of Mortality): "If your life total is less than your starting life total, ~ costs {X} less to cast, where X is the difference."
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { selfNoun, statement } from './cost';

const ID = 'static.self-cost-reduction-life-below-starting';

/**
 * `static.self-cost-reduction-life-below-starting`: the spell's own reduction by how far its controller's life total is below the starting life total (CR 119.1, 903.7: the starting life
 * total of the game; CR 118.7a: only generic mana is reduced; CR 601.2f: read as the total cost is determined; CR 113.6d: the ability works on the stack). The engine's `costReduction`
 * of `lifeBelowStarting`, which is 0 when the life total is not below the starting one, so the "if" needs no condition of its own. Not read: another player's life total, "greater than",
 * a fixed reduction, "more", another subject.
 */
export const STATIC_SELF_COST_REDUCTION_LIFE_BELOW_STARTING = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 119.1 (Life)',
    'CR 903.7 (Commander)',
    'CR 118.7a (Costs)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: [
    'If your life total is less than your starting life total, ~ costs {X} less to cast, where X is the difference.',
  ],
  rejects: [
    'If your life total is less than your starting life total, ~ costs {X} less to cast, where X is the difference',
    'If your life total is greater than your starting life total, ~ costs {X} less to cast, where X is the difference.',
    "If an opponent's life total is less than your starting life total, ~ costs {X} less to cast, where X is the difference.",
    'If your life total is less than your starting life total, ~ costs {X} more to cast, where X is the difference.',
    'If your life total is less than your starting life total, ~ costs {2} less to cast.',
    'If your life total is less than your starting life total, creature spells cost {X} less to cast, where X is the difference.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if your life total is less than your starting life total, ~ costs \{X\} less to cast, where X is the difference\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const tilde = ctx.text.indexOf('~', pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: statement(
        ID,
        selfNoun(ID, tilde),
        { kind: 'costReduction', amount: { kind: 'lifeBelowStarting', span } },
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const LIFE_BELOW_STARTING_COST_STATIC_RULES = [
  STATIC_SELF_COST_REDUCTION_LIFE_BELOW_STARTING,
];
