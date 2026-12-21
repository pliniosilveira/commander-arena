/**
 * Lowerings of the rules of `rules/effect/return-one-of-them.ts` (Kaito, Dancing Shadow).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Return one of them to its owner's hand." (CR 603.2c, 608.2d): the engine's `moveToZone` to the hand of a `choose` among the creatures that dealt the combat damage of the batch trigger
 * (`fromTriggerSources`, the creatures the controller controls). Refused in any other ability: "them" has nothing to read.
 */
const RETURN_ONE_OF_THEM: Lowering<IrClause, Effects> = {
  head: 'returnOneOfThem',
  id: 'lower.return-one-of-them',
  needs: ['effect:moveToZone', 'selector:choose', 'selector:chooseFromTriggerSources'],
  lower(clause, ctx) {
    if (!ctx.damageBatchTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter: { controller: 'you' }, fromTriggerSources: true },
          to: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may activate loyalty abilities of ~ twice this turn rather than only once." (CR 606.3): the engine's `loyaltyTimesThisTurn` of 2, only in an ability of a permanent. The "you may" is the
 * permission itself (the player activates or not later), so it is required and asks nothing now; without it the words are not this template.
 */
const LOYALTY_TWICE_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'loyaltyTwiceThisTurn',
  id: 'lower.loyalty-twice-this-turn',
  needs: ['effect:loyaltyTimesThisTurn'],
  // The "you may" is the permission, not an offer to give it.
  acceptsOptional: true,
  lower(clause, ctx) {
    if (ctx.owner !== 'ability' || !clause.optional) return failure(clause);
    return { ok: true, value: [{ kind: 'loyaltyTimesThisTurn', times: 2 }], rule: clause.rule };
  },
};

/**
 * "You may activate the loyalty abilities of planeswalkers you control twice this turn rather than only once." (Urza Assembles the Titans, CR 606.3, 611.2c): the engine's
 * `yourPlaneswalkersLoyaltyTimesThisTurn` of 2, a rule for the controller that covers every planeswalker they control this turn. The "you may" is the permission itself, so it is required
 * and asks nothing now.
 */
const PLANESWALKERS_LOYALTY_TWICE_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'planeswalkersLoyaltyTwiceThisTurn',
  id: 'lower.planeswalkers-loyalty-twice-this-turn',
  needs: ['effect:yourPlaneswalkersLoyaltyTimesThisTurn'],
  // The "you may" is the permission, not an offer to give it.
  acceptsOptional: true,
  lower(clause) {
    if (!clause.optional) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'yourPlaneswalkersLoyaltyTimesThisTurn', times: 2 }],
      rule: clause.rule,
    };
  },
};

export const RETURN_ONE_OF_THEM_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_ONE_OF_THEM,
  LOYALTY_TWICE_THIS_TURN,
  PLANESWALKERS_LOYALTY_TWICE_THIS_TURN,
];
