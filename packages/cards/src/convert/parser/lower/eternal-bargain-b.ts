/**
 * Lowerings of the Eternal Bargain deck, group B (`rules/effect/eternal-bargain-b.ts`): the exchange of power, the choices around the table, the look paid for with life and the
 * tempting offer of returns.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** "Exchange its power and the power of target creature it's blocking until end of combat." (CR 701.12g, 613.4b). */
export const EXCHANGE_POWER: Lowering<IrClause, Effects> = {
  head: 'exchangePower',
  id: 'lower.exchange-power',
  needs: ['effect:exchangePower'],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    if (subject?.kind !== 'noun' || subject.det !== 'target') return failure(clause);
    const target = objectSelectorOf(subject, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'exchangePower',
          first: { kind: 'this' },
          second: target.value,
          duration: 'thisCombat',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Order of Succession: the controller chooses left or right, then each player chooses a creature of the next player that way and gains control of it (CR 101.4, 613.1b). */
export const EACH_PLAYER_CHOOSES_FROM_NEXT: Lowering<IrClause, Effects> = {
  head: 'eachPlayerChoosesFromNext',
  id: 'lower.each-player-chooses-from-next',
  needs: ['effect:eachPlayerChoosesFromNext', 'effect:chooseOne'],
  lower(clause) {
    const way = (direction: 'left' | 'right'): { label: string; effect: Effect } => ({
      label: direction,
      effect: {
        kind: 'eachPlayerChoosesFromNext',
        filter: { zone: 'battlefield', types: ['creature'] },
        direction,
      },
    });
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options: [way('left'), way('right')] }],
      rule: clause.rule,
    };
  },
};

/** Lim-Dûl's Vault (CR 119.4, 701.24, 401.4): the engine's `lookPayLifeRedraw`. */
export const LOOK_PAY_LIFE_REDRAW: Lowering<IrClause, Effects> = {
  head: 'lookPayLifeRedraw',
  id: 'lower.look-pay-life-redraw',
  needs: ['effect:lookPayLifeRedraw'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const life = amountArg(clause, 'life', ctx);
    if (!life.ok) return life;
    if (typeof count.value !== 'number' || typeof life.value !== 'number') return failure(clause);
    if (count.value < 1 || life.value < 1) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'lookPayLifeRedraw', count: count.value, life: life.value }],
      rule: clause.rule,
    };
  },
};

/**
 * Tempt with Immortality (CR 101.4, 608.2d): the caster returns a creature card, each opponent may return one of theirs, then the caster returns one more for each opponent who did.
 */
export const TEMPTING_OFFER_RETURN: Lowering<IrClause, Effects> = {
  head: 'temptingOfferReturn',
  id: 'lower.tempting-offer-return',
  needs: ['effect:moveToZone', 'effect:eachPlayerMayPutFromHand', 'effect:repeat'],
  lower(clause) {
    const blocked = missingFeatures(['effect:eachPlayerMayPutFromHand', 'effect:repeat']);
    if (blocked.length > 0) return failure(clause, blocked);
    const filter = { zone: 'graveyard', types: ['creature'], controller: 'you' } as const;
    const mine: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'choose', filter },
      to: 'battlefield',
    };
    return {
      ok: true,
      value: [
        mine,
        { kind: 'eachPlayerMayPutFromHand', players: { kind: 'eachOpponent' }, filter },
        { kind: 'repeat', times: { kind: 'thisWay', what: 'playersPut' }, effect: mine },
      ],
      rule: clause.rule,
    };
  },
};

export const ETERNAL_BARGAIN_B_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXCHANGE_POWER,
  EACH_PLAYER_CHOOSES_FROM_NEXT,
  LOOK_PAY_LIFE_REDRAW,
  TEMPTING_OFFER_RETURN,
];
