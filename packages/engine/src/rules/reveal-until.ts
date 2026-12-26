/**
 * "Reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the
 * bottom of your library in a random order." (D-145, CR 701.20 Reveal, 401.4): the `revealUntil` effect. The controller reveals cards one at
 * a time from the top of their library until one matches the filter; every card revealed is public (`cardsRevealed`); the card found is
 * put onto the battlefield (tapped or not) or into the hand, and the others go on the bottom in a random order from the seeded generator
 * (`bottomInRandomOrder`). A library with no match is revealed to its end and all of it goes to the bottom, which changes nothing but the
 * order. The card found is what `moved` names afterwards.
 */
import type { Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { withAuraEntries } from './aura-entry';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { bottomInRandomOrder } from './look-take';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';

type RevealUntil = Extract<Effect, { kind: 'revealUntil' }>;

export function runRevealUntil(
  state: GameState,
  res: ResolutionContext,
  effect: RevealUntil,
  wanted = 1,
  /** Issue 81 (Jhoira, Proteus Staff): the player whose library is revealed, when it is not the controller of the effect. */
  revealer: SeatId = res.controller,
  /** The targets of the spell or ability that is resolving (`sharesCardTypeWith: 'target'`, Reality Scramble: the permanent an earlier instruction put into the library). */
  targets?: readonly ChosenTarget[],
): StepOutcome {
  const seat = revealer;
  const revealed: ObjectId[] = [];
  const found: ObjectId[] = [];
  const dieLimit = effect.filter.manaValueAtMost;
  const limit =
    typeof dieLimit === 'object' && dieLimit.kind === 'dieResult'
      ? Math.max(0, res.dieResult ?? 0)
      : undefined;
  // Issue 103 (CR 701.20): "until you reveal a creature card for each wild vote": none are revealed when the number is 0 or less.
  for (const id of getSeat(state, seat).library) {
    if (found.length >= wanted) break;
    revealed.push(id);
    const card = state.objects[id];
    if (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        {
          ...effect.filter,
          zone: 'library',
          // CR 706.2, 202.3 (Bag of Tricks): "a creature card with mana value equal to the result": the die rolled earlier in this resolution, as the exact value of `manaValueExact`.
          ...(limit === undefined ? {} : { manaValueAtMost: limit }),
        },
        {
          controller: seat,
          source: res.source,
          // CR 608.2d, 205.3m: "Choose a creature type. Reveal cards ... until you reveal X creature cards of the chosen type": the type chosen as this effect resolves.
          ...(res.chosenCreatureType === undefined
            ? {}
            : { sourceChosen: { creatureType: res.chosenCreatureType } }),
          // CR 201.4, 608.2d (Demonic Consultation): "a card with the chosen name": the name chosen as this resolved.
          ...(res.chosenCardNames === undefined ? {} : { chosenCardNames: res.chosenCardNames }),
          // D-261: "that shares a creature type with it": the creature a "dies" trigger is about.
          ...(res.triggerSubject === undefined ? {} : { triggerSubject: res.triggerSubject }),
          // CR 701.21a, 113.7a (Descendants' Fury): "shares a creature type with the sacrificed creature": the permanent the effects before this one sacrificed.
          ...(res.sacrificed === undefined ? {} : { sacrificed: res.sacrificed }),
          // CR 205.2a, 608.2h (Reality Scramble): "shares a card type with that permanent": the target of the resolving spell, as it last existed if it has left the zone it was in.
          ...(targets === undefined ? {} : { targets }),
        },
      )
    ) {
      found.push(id);
    }
  }
  if (revealed.length === 0) return { ...done(state), lastMoved: [] };
  const cards = revealed.flatMap((id) => {
    const card = state.objects[id];
    return card?.card == null ? [] : [{ card: card.card, name: derive(state, card).name }];
  });
  const events: GameEvent[] = [
    {
      kind: 'cardsRevealed',
      seat,
      cards: cards.map((c) => c.card),
      names: cards.map((c) => c.name),
      from: 'library',
    },
  ];
  // Issue 103 (CR 701.24): with `rest: 'stay'` the other cards revealed stay in the library for the `shuffle` effect that follows.
  const leftOver = revealed.filter((id) => !found.includes(id));
  const bottom =
    effect.rest === 'stay'
      ? done(state)
      : effect.rest === 'exile'
        ? // Demonic Consultation (CR 701.13, 701.20a): every other card revealed is exiled.
          { ...done(state), front: moveInstructions(leftOver, 'exile', 'top', false, undefined) }
        : effect.rest === 'hand'
          ? // Treasure Hunt (CR 701.20a, 608.2c): "then put all cards revealed this way into your hand": the cards revealed and not found go into the hand with the card found.
            { ...done(state), front: moveInstructions(leftOver, 'hand', 'top', false, undefined) }
          : effect.rest === 'graveyard'
            ? // Issue 102 (Consuming Aberration, CR 701.20): "then puts those cards into their graveyard": every card revealed that was not found goes to its owner's graveyard.
              {
                ...done(state),
                front: moveInstructions(leftOver, 'graveyard', 'top', false, undefined),
              }
            : effect.rest === 'bottomChosen'
              ? // CR 401.4 (issue 81, Proteus Staff): the owner of the library chooses the order the cards go on the bottom in; with fewer than two there is nothing to order.
                leftOver.length > 1
                ? done(
                    state,
                    [],
                    [
                      {
                        kind: 'arrange' as const,
                        purpose: 'bottom' as const,
                        seat,
                        count: leftOver.length,
                        cards: leftOver,
                        arranged: null,
                      },
                    ],
                  )
                : bottomInRandomOrder(state, seat, leftOver)
              : bottomInRandomOrder(state, seat, leftOver);
  const moves =
    found.length === 0 || effect.put === 'none'
      ? []
      : moveInstructions(
          found,
          effect.put,
          'top',
          effect.put === 'battlefield' && effect.tapped === true,
          // "You put that card onto the battlefield under your control" (Jhoira): the controller of the effect; "the player puts that card" (Proteus Staff): the player who revealed it.
          effect.put === 'battlefield'
            ? effect.putUnder === 'revealer'
              ? 'owner'
              : 'you'
            : undefined,
        );
  // CR 303.4f, 303.4g (Reality Scramble): an Aura found chooses what it enchants as it enters (`rules/aura-entry.ts`); with nothing it could enchant it stays in the library.
  const put = effect.put === 'battlefield' ? withAuraEntries(state, moves) : moves;
  return {
    ...done(bottom.state, [...events, ...bottom.events], [...put, ...bottom.front]),
    // D-659: with `put: 'none'` the card found is what the effects after this one move ("You may put that card onto the battlefield").
    lastMoved: effect.put === 'none' ? found : [],
    // CR 701.20a, 608.2c (Audacious Reshapers): "the number of cards revealed this way" counts every card revealed, the card found too.
    thisWay: { cardsRevealed: revealed.length },
    // CR 701.20a, 608.2c (Gift of Perfection): "the other cards they revealed this way", read by `bottomRevealed`.
    revealedCards: revealed,
  };
}
