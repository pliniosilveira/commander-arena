/**
 * Lowering of "Reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order"
 * (Marina Vendrell, Muxus, Goblin Grandee, Torsten, Founder of Benalia; CR 701.20a, 608.2c, 608.2d, 401.4): the engine's `lookAtTop` of a reveal (`revealAll`) that takes every card of
 * the kind (`take.all`) or any number of them (`take.any`) into the hand or onto the battlefield, the rest on the bottom in a random order.
 */
import type { Amount, CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_PUT_FROM_AMONG_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'revealPutFromAmongBottom',
  id: 'lower.reveal-put-from-among-bottom',
  needs: ['effect:lookAtTop', 'ability:lookTakeAll', 'ability:lookTakeAny'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    let count: Amount;
    if (arg(clause, 'thatMany') !== undefined) {
      // CR 120.3, 603.2 (Gishath): the combat damage of the trigger, which only such a trigger has.
      const blocked = missingFeatures(['amount:triggerDamage']);
      if (blocked.length > 0) return failure(clause, blocked);
      if (!ctx.combatDamageToPlayerTrigger) return failure(clause);
      count = { kind: 'triggerDamage' };
    } else {
      const lowered = amountArg(clause, 'count', ctx);
      if (!lowered.ok) return lowered;
      count = lowered.value;
    }
    const any = arg(clause, 'any')?.kind === 'flag';
    const battlefield = arg(clause, 'battlefield')?.kind === 'flag';
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count,
          revealAll: true,
          take: {
            filter: filter.value,
            max: 1,
            to: battlefield ? 'battlefield' : 'hand',
            ...(any ? { any: true as const } : { all: true as const }),
          },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Reveal that many cards ... You may put a creature card and/or a land card from among them onto the battlefield. Put the rest on the bottom ..." (Ojer Kaslem, CR 608.2d). */
const REVEAL_THAT_MANY_PUT_ONE_OF_EACH: Lowering<IrClause, Effects> = {
  head: 'revealThatManyPutOneOfEach',
  id: 'lower.reveal-that-many-put-one-of-each',
  needs: ['effect:lookAtTop', 'amount:triggerDamage', 'ability:lookTakeKinds'],
  lower(clause, ctx) {
    if (!ctx.combatDamageToPlayerTrigger) return failure(clause);
    const names = [arg(clause, 'first'), arg(clause, 'second')];
    const types: CardType[] = [];
    for (const n of names) {
      if (n?.kind !== 'name') return failure(clause);
      types.push(n.name as CardType);
    }
    const kinds = types.map((type) => ({ types: [type] }));
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: { kind: 'triggerDamage' },
          revealAll: true,
          take: { filter: {}, max: kinds.length, to: 'battlefield', kinds },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_PUT_FROM_AMONG_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_PUT_FROM_AMONG_BOTTOM,
  REVEAL_THAT_MANY_PUT_ONE_OF_EACH,
];
