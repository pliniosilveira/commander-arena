/**
 * The lowerings of `rules/effect/exilecast1.ts` (Fiend of the Shadows, Dead Man's Chest): the engine's `moveToZone` of a card the player the trigger is about chooses from their own hand,
 * and the `exileTop` of the library of the owner of the permanent the trigger is about. The permission after each (`mayPlay` of `moved`, `lower.may-play`) names the cards they exile.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "That player exiles a card from their hand" (CR 701.13, 402.3, 608.2d): the engine's `moveToZone` to exile of a `choose` of a card in a hand, made by the player the noun names (`player`):
 * each such player chooses among the cards of their own hand. The card exiled is what `moved` names afterwards ("You may play that card for as long as it remains exiled").
 */
export const EXILE_CARD_FROM_THEIR_HAND: Lowering<IrClause, Effects> = {
  head: 'exileCardFromTheirHand',
  id: 'lower.exile-card-from-their-hand',
  needs: ['effect:moveToZone', 'selector:choose'],
  lower(clause, ctx) {
    const who = operand(clause, 'player');
    if (who === undefined || who.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    ctx.exiled = 'cards';
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'hand', controller: 'you', card: true },
            count: 1,
          },
          player: player.value,
          to: 'exile',
          ...(arg(clause, 'faceDown')?.kind === 'flag' ? { faceDown: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Exile cards equal to its power from the top of its owner's library" (CR 701.13, 401, 108.3, 608.2h): the engine's `exileTop` of the library of the owner of the permanent the trigger is
 * about, as many cards as its power (last-known information once it has left). The engine refuses it where no trigger about a permanent says what "its" is (`validateCard`).
 */
export const EXILE_TOP_POWER_OWNER: Lowering<IrClause, Effects> = {
  head: 'exileTopPowerOwner',
  id: 'lower.exile-top-power-owner',
  needs: ['effect:exileTop', 'amount:powerOf', 'selector:ownerOf', 'selector:triggerSubject'],
  lower(clause, ctx) {
    ctx.exiled = 'top';
    return {
      ok: true,
      value: [
        {
          kind: 'exileTop',
          count: { kind: 'powerOf', of: { kind: 'triggerSubject' } },
          from: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILECAST1_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_CARD_FROM_THEIR_HAND,
  EXILE_TOP_POWER_OWNER,
];
