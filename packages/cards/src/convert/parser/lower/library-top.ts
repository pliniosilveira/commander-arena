/**
 * Lowerings of the instructions that put cards from the top of the controller's library somewhere (Cavalier of Thorns, Cream of the Crop, Risen Reef): the engine's `lookAtTop`.
 * Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal the top five cards of your library. Put a land card from among them onto the battlefield and the rest into your graveyard." (CR 701.20a, 608.2c): a reveal (`revealAll`) of
 * the top `count` cards, one card of the kind (`min` 1: it must be put when one is there) onto the battlefield untapped, the rest into the graveyard.
 */
const REVEAL_PUT_ONE_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'revealPutOneBattlefield',
  id: 'lower.reveal-put-one-battlefield',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: { filter: filter.value, max: 1, min: 1, to: 'battlefield' },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top X cards of your library, where X is that creature's power. If you do, put one of those cards on top of your library and the rest on the bottom of your library in
 * any order." (CR 401.2, 401.4): one card of the top `count` (any kind, unrevealed) stays on top, the rest go on the bottom in the order the owner chooses.
 */
const LOOK_TOP_X_ONE_ON_TOP: Lowering<IrClause, Effects> = {
  head: 'lookTopXOneOnTop',
  id: 'lower.look-top-x-one-on-top',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: 1, min: 1, to: 'top', hidden: true },
          rest: 'bottomChosen',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X
 * is greater than or equal to the number of cards in your library, you win the game." (Thassa's Oracle, CR 401.2, 104.2b): the engine's `lookAtTop` (up to one card on top), then `winGame`
 * when the library holds no more than X cards (not `amountGreaterThan` of the library over X). X is a count of the game, so it is read again for the comparison, unchanged by the look.
 */
const LOOK_TOP_X_UP_TO_ONE_ON_TOP_WIN: Lowering<IrClause, Effects> = {
  head: 'lookTopXUpToOneOnTopWin',
  id: 'lower.look-top-x-up-to-one-on-top-win',
  needs: [
    'effect:lookAtTop',
    'effect:winGame',
    'effect:conditional',
    'condition:not',
    'condition:amountGreaterThan',
    'amount:countOf',
  ],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: 1, to: 'top', hidden: true },
          rest: 'bottomRandom',
        },
        {
          kind: 'conditional',
          condition: {
            kind: 'not',
            term: {
              kind: 'amountGreaterThan',
              amount: { kind: 'countOf', filter: { zone: 'library', controller: 'you' } },
              than: count.value,
            },
          },
          effect: { kind: 'winGame', player: { kind: 'you' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped. If you don't put the card onto the battlefield, put it into your hand."
 * (CR 608.2c) and, untapped, "If it's a permanent card, you may put it onto the battlefield. If you don't put it onto the battlefield, put it into your hand." (N'Yami-Class Mother
 * Ship): one card looked at, put onto the battlefield when it is of the kind and the player chooses, else into the hand, unrevealed (`take.elseAnyToHand`).
 */
const lookTopElseHand = (tapped: boolean): Lowering<IrClause, Effects> => ({
  head: tapped ? 'lookTopElseHand' : 'lookTopElseHandUntapped',
  id: tapped ? 'lower.look-top-else-hand' : 'lower.look-top-else-hand-untapped',
  needs: ['effect:lookAtTop'],
  lower(clause) {
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: 1,
          take: {
            filter: filter.value,
            max: 1,
            to: 'battlefield',
            ...(tapped ? { tapped: true as const } : {}),
            hidden: true,
            elseAnyToHand: true,
          },
          rest: 'top',
        },
      ],
      rule: clause.rule,
    };
  },
});

const LOOK_TOP_ELSE_HAND = lookTopElseHand(true);
const LOOK_TOP_ELSE_HAND_UNTAPPED = lookTopElseHand(false);

/**
 * "Look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped." (Explorer's Scope, CR 608.2c, 701.20a): one card looked at, put onto the
 * battlefield tapped when it is of the kind and the player chooses; otherwise it stays on top (`rest: 'top'`).
 */
const LOOK_TOP_MAY_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'lookTopMayBattlefield',
  id: 'lower.look-top-may-battlefield',
  needs: ['effect:lookAtTop'],
  lower(clause) {
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: 1,
          take: { filter: filter.value, max: 1, to: 'battlefield', tapped: true },
          rest: 'top',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever ~ deals combat damage to a player, you may reveal that many cards from the top of your library. Put an artifact card revealed this way into your hand and the rest into your
 * graveyard." (Glint Raker, CR 701.20a, 608.2c, 510.2): a reveal (`revealAll`) of as many cards as the combat damage dealt (the engine's `triggerDamage`, read only in the effect of a
 * "deals combat damage to a player" trigger), one card of the kind (`min` 1: it must be put when one is there) into the hand, the rest into the graveyard.
 */
const REVEAL_THAT_MANY_TAKE_HAND: Lowering<IrClause, Effects> = {
  head: 'revealThatManyTakeHand',
  id: 'lower.reveal-that-many-take-hand',
  needs: ['effect:lookAtTop', 'amount:triggerDamage'],
  lower(clause, ctx) {
    // "That many" is the damage of the event, which only a combat damage trigger of a player has as an amount of cards.
    if (!ctx.combatDamageToPlayerTrigger) return failure(clause);
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: { kind: 'triggerDamage' },
          revealAll: true,
          take: { filter: filter.value, max: 1, min: 1, to: 'hand' },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top X cards of your library, where X is the greatest mana value among artifacts you control. You may put an artifact card from among them onto the battlefield. Put the
 * rest on the bottom of your library in any order." (Muzzio, Visionary Architect, CR 401.2, 401.4): up to one card of the kind of the top `count` onto the battlefield, the rest on the
 * bottom in the order the owner chooses.
 */
const LOOK_TOP_X_MAY_PUT_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'lookTopXMayPutBattlefield',
  id: 'lower.look-top-x-may-put-battlefield',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: {
            filter: filter.value,
            max: 1,
            to: 'battlefield',
            ...(arg(clause, 'atMostCount') === undefined ? {} : { manaValueAtMost: count.value }),
          },
          rest: arg(clause, 'randomOrder') === undefined ? 'bottomChosen' : 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand." (Moonlight Bargain, CR
 * 701.20e, 119.4, 608.2c): the engine's `lookAtTop` of `count` cards, any number of them taken into the hand unrevealed with `payLife` life for each, the rest into the graveyard.
 */
const LOOK_PAY_LIFE_EACH_REST_HAND: Lowering<IrClause, Effects> = {
  head: 'lookPayLifeEachRestHand',
  id: 'lower.look-pay-life-each-rest-hand',
  needs: ['effect:lookAtTop', 'ability:lookTakePayLife'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const life = amountArg(clause, 'life', ctx);
    if (!life.ok) return life;
    if (typeof count.value !== 'number' || typeof life.value !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: {
            filter: {},
            max: count.value,
            to: 'hand',
            hidden: true,
            payLife: life.value,
          },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LIBRARY_TOP_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_PUT_ONE_BATTLEFIELD,
  REVEAL_THAT_MANY_TAKE_HAND,
  LOOK_TOP_X_MAY_PUT_BATTLEFIELD,
  LOOK_TOP_X_ONE_ON_TOP,
  LOOK_TOP_X_UP_TO_ONE_ON_TOP_WIN,
  LOOK_PAY_LIFE_EACH_REST_HAND,
  LOOK_TOP_ELSE_HAND,
  LOOK_TOP_ELSE_HAND_UNTAPPED,
  LOOK_TOP_MAY_BATTLEFIELD,
];
