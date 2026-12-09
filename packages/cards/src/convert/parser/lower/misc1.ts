/**
 * Lowering of `rules/effect/misc1.ts` (Lady Loki, Agent of Chaos): "exile cards from the top of your library until you exile a nonland card. ~ deals damage to each opponent equal to the
 * difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost" (CR 701.13, 202.3, 120.3, 608.2g, 118.9).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure, operand } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `exileUntilFound` of the controller's library (`foundOnly`: `moved` is the card found), the `dealDamage` of the `difference` between the mana value of the spell that caused the cast trigger (`triggerSubject`, as it
 * last was once it has been exiled, CR 608.2h) and that of the card found (`moved`) to each opponent, then the `castFree` of the card found, asked of the controller. Only in a trigger about a
 * spell that was cast: the validator refuses `triggerSubject` anywhere else.
 */
const EXILE_UNTIL_DAMAGE_CAST: Lowering<IrClause, Effects> = {
  head: 'exileUntilDamageCast',
  id: 'lower.exile-until-damage-cast',
  needs: [
    'effect:exileUntilFound',
    'effect:castFree',
    'effect:dealDamage',
    'effect:conditional',
    'condition:objectMatches',
    'amount:difference',
    'amount:manaValueOf',
    'selector:moved',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    const to = operand(clause, 'to');
    if (player?.kind !== 'noun' || card?.kind !== 'noun' || to?.kind !== 'noun') {
      return failure(clause);
    }
    if (player.det !== 'you' || to.det !== 'eachOpponent') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const recipients = playerSelectorOf(to, ctx);
    if (!recipients.ok) return recipients;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const effects: Effect[] = [
      { kind: 'exileUntilFound', players: from.value, filter: filter.value, foundOnly: true },
      // CR 608.2c: with no nonland card in the library there is no "that nonland card" to take a mana value from, so no damage is dealt.
      {
        kind: 'conditional',
        condition: { kind: 'objectMatches', of: { kind: 'moved' }, filter: filter.value },
        effect: {
          kind: 'dealDamage',
          amount: {
            kind: 'difference',
            of: [
              { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
              { kind: 'manaValueOf', of: { kind: 'moved' } },
            ],
          },
          to: recipients.value,
        },
      },
      { kind: 'castFree', objects: { kind: 'moved' }, filter: filter.value },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const MISC1_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [EXILE_UNTIL_DAMAGE_CAST];
