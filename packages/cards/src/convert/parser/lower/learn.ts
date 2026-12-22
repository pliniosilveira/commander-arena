/**
 * Lowering of "Learn" (CR 701.48a): with no cards outside the game, "You may discard a card. If you do, draw a card."
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

export const LEARN: Lowering<IrClause, Effects> = {
  head: 'learn',
  id: 'lower.learn',
  needs: [
    'effect:may',
    'effect:discard',
    'effect:conditional',
    'condition:didPrevious',
    'effect:draw',
  ],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'may', effect: { kind: 'discard', player: { kind: 'you' }, count: 1 } },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      ],
      rule: clause.rule,
    };
  },
};
