/**
 * Lowering of "Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying its mana cost. Put
 * all revealed cards not cast this way on the bottom of your library in a random order." (Plargg, Dean of Chaos, CR 701.20, 608.2g, 118.9, 401.4): the engine's `revealUntil` that moves nothing (`put: 'none'`, `rest: 'stay'`),
 * the `castFree` of the card found (`moved`), which the controller may decline, then `bottomRevealed`: every card revealed and not cast, the card found included, to the bottom in a random order.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_UNTIL_MAY_CAST: Lowering<IrClause, Effects> = {
  head: 'revealUntilMayCast',
  id: 'lower.reveal-until-may-cast',
  needs: ['effect:revealUntil', 'effect:castFree', 'selector:moved', 'effect:bottomRevealed'],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none', rest: 'stay' },
        { kind: 'castFree', objects: { kind: 'moved' } },
        { kind: 'bottomRevealed' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a nonland permanent card. You may put that card onto the battlefield. Then put all cards revealed this way that weren't put onto
 * the battlefield on the bottom of your library in a random order." (Genesis Storm, CR 701.20, 303.4f, 401.4): the engine's `revealUntil` that moves nothing (`put: 'none'`, `rest: 'stay'`), a
 * `may` move of the card found (`moved`) onto the battlefield (an Aura chooses what it enchants as it enters), then `bottomRevealed`: every card revealed and not put there, the card found
 * included, to the bottom in a random order.
 */
const REVEAL_UNTIL_MAY_PUT_REST_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'revealUntilMayPutRestBottom',
  id: 'lower.reveal-until-may-put-rest-bottom',
  needs: [
    'effect:revealUntil',
    'effect:may',
    'effect:moveToZone',
    'selector:moved',
    'effect:bottomRevealed',
  ],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none', rest: 'stay' },
        {
          kind: 'may',
          effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield' },
        },
        { kind: 'bottomRevealed' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield.
 * Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order." (Part in Friendship, CR 701.20, 202.3, 608.2c, 401.4): the engine's `revealUntil` that
 * moves nothing (`put: 'none'`; the rest go to the bottom in a random order), then a `conditional` on the mana value of the card found (`moved`, an {X} counting 0, CR 202.3e) against the
 * amount read as it resolves: onto the battlefield, or else into the hand. With no card found nothing is moved.
 */
const REVEAL_UNTIL_MANA_VALUE_BRANCH: Lowering<IrClause, Effects> = {
  head: 'revealUntilManaValueBranch',
  id: 'lower.reveal-until-mana-value-branch',
  needs: [
    'effect:revealUntil',
    'effect:conditional',
    'effect:moveToZone',
    'selector:moved',
    'condition:manaValueAtMostAmount',
  ],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const limit = amountArg(clause, 'limit', ctx);
    if (!limit.ok) return limit;
    return {
      ok: true,
      value: [
        { kind: 'revealUntil', filter: filter.value, put: 'none' },
        {
          kind: 'conditional',
          condition: { kind: 'manaValueAtMostAmount', of: { kind: 'moved' }, amount: limit.value },
          effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield' },
          else: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_UNTIL_CAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_UNTIL_MAY_CAST,
  REVEAL_UNTIL_MAY_PUT_REST_BOTTOM,
  REVEAL_UNTIL_MANA_VALUE_BRANCH,
];
