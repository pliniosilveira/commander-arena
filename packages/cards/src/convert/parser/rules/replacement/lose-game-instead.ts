/**
 * Replacement rule of the Forces of the Imperium deck: "If you would lose the game, instead exile ~ and your life total becomes 1." (The Golden Throne; CR 104.3, 614.1a, 119.5).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.lose-game-instead';

/**
 * `replacement.lose-game-instead`: "If you would lose the game, instead exile ~ and your life total becomes 1." (CR 104.3: the ways to lose; CR 614.1a: a replacement effect of
 * the permanent; CR 119.5: the life total becomes the number). Not read: another player ("an opponent would lose"), another object than the permanent itself, a missing period,
 * "becomes 0", a number that is not a positive whole number, more after the sentence.
 */
export const REPLACEMENT_LOSE_GAME_INSTEAD = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 104.3 (Winning and Losing the Game)',
    'CR 614.1a (Replacement Effects)',
    'CR 119.5 (Life)',
  ],
  examples: [
    'If you would lose the game, instead exile ~ and your life total becomes 1.',
    'If you would lose the game, instead exile ~ and your life total becomes 5.',
  ],
  rejects: [
    'If you would lose the game, instead exile ~ and your life total becomes 1',
    'If an opponent would lose the game, instead exile ~ and their life total becomes 1.',
    'If you would lose the game, instead exile target creature and your life total becomes 1.',
    'If you would lose the game, instead exile ~ and your life total becomes 0.',
    'If you would lose the game, instead exile ~ and your life total becomes X.',
    'If you would lose the game, instead exile ~ and your life total becomes 1. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('if you would lose the game, instead exile ~ and your life total becomes '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, amount] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'loseGameInstead',
      args: { amount: { kind: 'number', value: amount.value, span: amount.span } },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

export const LOSE_GAME_INSTEAD_REPLACEMENT_RULES = [REPLACEMENT_LOSE_GAME_INSTEAD].map(quietly);
