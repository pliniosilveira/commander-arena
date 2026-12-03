/**
 * Cost of Clay Golem (Dungeons of Death deck): "Roll a d8" (CR 706.1, 706.2, 602.2b, 118.3).
 */
import { fail, pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/** The most sides the engine rolls: a die is one draw of its seeded generator, which takes a bound up to 2^32. */
const MOST_SIDES = 4294967296;

/**
 * `cost.roll-die`: "Roll a d8", "Roll a d20" (CR 706.1, 706.1a: a die of N sides has N equally likely outcomes numbered 1 to N; CR 602.2b: the cost is paid as the ability is
 * activated). The controller rolls one die as they activate the ability, and its result is what "where X is the result" of the effect reads as the ability resolves. The engine's
 * `rollDie` cost. Not read: two dice, a die with no size ("roll a die"), a modifier ("and add"), "a six-sided die" (no card writes a cost so), fewer than two sides.
 */
export const COST_ROLL_DIE = defineRule<IrCost>({
  id: 'cost.roll-die',
  family: 'cost',
  leading: ['roll'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: ['Roll a d8', 'roll a d20', 'Roll a d4'],
  rejects: [
    'Roll a die',
    'Roll two d8',
    'Roll a d1',
    'Roll a d8 and add 2',
    'Roll a d8 twice',
    'Roll a six-sided die',
    'Rolls a d8',
    'Roll a d',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`roll a d(\\d+)${BOUNDARY}(?! and\\b| twice\\b)`, 'iu')))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const sides = Number(r.value.value[1]);
    if (!(sides >= 2 && sides <= MOST_SIDES)) return fail(ctx, pos);
    return {
      ok: true,
      value: { kind: 'rollDie', sides, span: r.value.span, rule: 'cost.roll-die' },
      pos: r.pos,
    };
  },
});

export const ROLL_DIE_COST_RULES = [COST_ROLL_DIE];
