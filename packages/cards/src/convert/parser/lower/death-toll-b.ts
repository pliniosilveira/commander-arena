/**
 * Lowerings of the Death Toll deck, group B: the instructions that pick cards of your graveyard at random (CR 608.2c, 400.7). Same contract as effects.ts: each declares the engine
 * features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { LowerContext, Lowering } from './types';

type RandomPick = Extract<Effect, { kind: 'chooseRandomFromGraveyard' }>;

/** The engine's `chooseRandomFromGraveyard` of the clause: how many cards, of which kind of card. */
function randomPick(clause: IrClause, ctx: LowerContext) {
  const card = arg(clause, 'card');
  if (card?.kind !== 'noun') return failure(clause);
  const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
  if (!filter.ok) return filter;
  const count = amountArg(clause, 'count', ctx);
  if (!count.ok) return count;
  if (typeof count.value !== 'number') return failure(clause);
  const pick: RandomPick = {
    kind: 'chooseRandomFromGraveyard',
    count: count.value,
    ...(Object.keys(filter.value).length === 0 ? {} : { filter: filter.value }),
  };
  return { ok: true as const, value: pick };
}

/**
 * "Choose a card at random in your graveyard." (CR 608.2c, 400.7): the engine's `chooseRandomFromGraveyard`. Nothing moves; the card is `moved` for the sentences after it ("If it's a
 * creature card, put it onto the battlefield. Otherwise, put it into your hand.").
 */
const CHOOSE_RANDOM_GRAVEYARD_CARD: Lowering<IrClause, Effects> = {
  head: 'chooseRandomGraveyardCard',
  id: 'lower.choose-random-graveyard-card',
  needs: ['effect:chooseRandomFromGraveyard'],
  lower(clause, ctx) {
    const pick = randomPick(clause, ctx);
    if (!pick.ok) return pick;
    return { ok: true, value: [pick.value], rule: clause.rule };
  },
};

/**
 * "Return two creature cards at random from your graveyard to the battlefield." (CR 608.2c, 400.7, 110.2a): the engine's `chooseRandomFromGraveyard` and a move of the cards it picked
 * (`moved`) onto the battlefield under the control of the player who returns them.
 */
const RETURN_RANDOM_GRAVEYARD_CARDS: Lowering<IrClause, Effects> = {
  head: 'returnRandomGraveyardCards',
  id: 'lower.return-random-graveyard-cards',
  needs: ['effect:chooseRandomFromGraveyard', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const pick = randomPick(clause, ctx);
    if (!pick.ok) return pick;
    return {
      ok: true,
      value: [
        pick.value,
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Return an instant or sorcery card at random from your graveyard to your hand." (Exalted Flamer of Tzeentch; CR 608.2c, 400.7, 400.3): the engine's `chooseRandomFromGraveyard` and a move of the
 * card it picked (`moved`) to the hand (of its owner, CR 400.3); with no card to pick `moved` is empty and nothing moves.
 */
const RETURN_RANDOM_GRAVEYARD_CARD_TO_HAND: Lowering<IrClause, Effects> = {
  head: 'returnRandomGraveyardCardToHand',
  id: 'lower.return-random-graveyard-card-to-hand',
  needs: ['effect:chooseRandomFromGraveyard', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const pick = randomPick(clause, ctx);
    if (!pick.ok) return pick;
    return {
      ok: true,
      value: [pick.value, { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a creature card at random from target opponent's graveyard. Put that card onto the battlefield under your control." (Tariel, Reckoner of Souls; CR 115.1, 608.2c, 110.2a): the
 * engine's `chooseRandomFromGraveyard` of the target player's graveyard and a move of the card it picked (`moved`).
 */
const PUT_RANDOM_GRAVEYARD_CARD_OF_PLAYER: Lowering<IrClause, Effects> = {
  head: 'putRandomGraveyardCardOfPlayer',
  id: 'lower.put-random-graveyard-card-of-player',
  needs: ['effect:chooseRandomFromGraveyard', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const player = arg(clause, 'player');
    if (player?.kind !== 'noun') return failure(clause);
    const named = playerSelectorOf(player, ctx);
    if (!named.ok) return named;
    if (named.value.kind !== 'target') return failure(clause);
    const pick = randomPick(
      {
        ...clause,
        args: { ...clause.args, count: { kind: 'number', value: 1, span: clause.span } },
      },
      ctx,
    );
    if (!pick.ok) return pick;
    return {
      ok: true,
      value: [
        { ...pick.value, player: named.value },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
      ],
      rule: clause.rule,
    };
  },
};

export const DEATH_TOLL_B_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_RANDOM_GRAVEYARD_CARD,
  RETURN_RANDOM_GRAVEYARD_CARDS,
  RETURN_RANDOM_GRAVEYARD_CARD_TO_HAND,
  PUT_RANDOM_GRAVEYARD_CARD_OF_PLAYER,
];
