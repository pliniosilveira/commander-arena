/**
 * The lowerings of `rules/effect/pay-or-top.ts` (Sylvan Library): the controller chooses cards of their hand that they drew this turn, and for each of them pays life or puts it on top of
 * their library.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Choose two cards in your hand drawn this turn" (CR 608.2d, 121.1): the engine's `handCards` of the controller with a `count` and the filter `drawnThisTurn` in the hand. The cards stay in
 * the hand and are what "those cards" of the instruction after it names.
 */
const CHOOSE_DRAWN_CARDS_IN_HAND: Lowering<IrClause, Effects> = {
  head: 'chooseDrawnCardsInHand',
  id: 'lower.choose-drawn-cards-in-hand',
  needs: ['effect:handCards', 'selector:drawnThisTurn'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const effect: Effect = {
      kind: 'handCards',
      player: { kind: 'you' },
      count: count.value,
      filter: { zone: 'hand', controller: 'you', drawnThisTurn: true },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "For each of those cards, pay 4 life or put the card on top of your library" (CR 118.1, 119.4, 401.4): the engine's `payLifeOrPutOnTop` of the cards the instruction before it chose
 * (`moved`), which has to be a `handCards`.
 */
const PAY_LIFE_OR_PUT_ON_TOP: Lowering<IrClause, Effects> = {
  head: 'payLifeOrPutOnTop',
  id: 'lower.pay-life-or-put-on-top',
  needs: ['effect:payLifeOrPutOnTop'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'handCards') return failure(clause);
    const life = amountArg(clause, 'life', ctx);
    if (!life.ok) return life;
    if (typeof life.value !== 'number') return failure(clause);
    const effect: Effect = {
      kind: 'payLifeOrPutOnTop',
      objects: { kind: 'moved' },
      life: life.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const PAY_OR_TOP_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_DRAWN_CARDS_IN_HAND,
  PAY_LIFE_OR_PUT_ON_TOP,
];
