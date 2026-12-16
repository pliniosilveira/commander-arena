/**
 * Lowering of "Target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn. Then that player puts all
 * cards revealed this way on the bottom of their library in a random order." (Nascent Metamorph, CR 701.20, 707.2, 613.1a, 611.2a, 401.4, 401.5): the engine's `revealUntil` of the library of
 * the target opponent that moves nothing (`put: 'none'`, `rest: 'stay'`), the `becomeCopy` of the permanent with the ability of the card found (`moved`, still in the library: CR 707.2b), until
 * end of turn, then `bottomRevealed`: every card revealed, the card found included, to the bottom in a random order.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const REVEAL_UNTIL_BECOME_COPY: Lowering<IrClause, Effects> = {
  head: 'revealUntilBecomeCopy',
  id: 'lower.reveal-until-become-copy',
  needs: [
    'effect:revealUntil',
    'effect:becomeCopy',
    'effect:bottomRevealed',
    'selector:moved',
    'selector:this',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    // Only "target opponent" (chosen as the ability is put on the stack), and only the permanent with the ability becomes the copy.
    if (player.det !== 'target' || player.filter.player !== 'opponent') return failure(clause);
    if (ctx.owner !== 'ability') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, from: from.value, put: 'none', rest: 'stay' },
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'moved' },
          duration: 'untilEndOfTurn',
        },
        { kind: 'bottomRevealed' },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_UNTIL_COPY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_BECOME_COPY,
];
