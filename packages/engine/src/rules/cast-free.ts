/**
 * "You may cast a spell with mana value 5 or less from your hand without paying its mana cost" and "You may play the exiled card without paying
 * its mana cost" (D-145, CR 608.2g, 118.9, 305.1): the `castFree` effect, run as an instruction. The controller chooses (a `chooseCards`
 * decision of purpose 'cast', none or one card) among the cards the effect names that they could cast or, with `play`, also play:
 *
 *   - a spell is cast as CR 608.2g says (the steps of CR 601.2a-i: modes, targets, additional costs; no timing restriction; no player receives
 *     priority and the effect goes on resolving), which the answer itself starts (`rules/cast-free-answer.ts`, because it begins a cast and
 *     goes on with the resolution, which this interpreter cannot import);
 *   - a land is played (CR 305.1): put onto the battlefield as the controller's land play (CR 305.2a), allowed only on their own turn
 *     (CR 305.3) while they have a land play left. It is not cast, so there is no cost to pay and nothing to respond to; the instruction puts it
 *     onto the battlefield with a `move` that counts the land play.
 *
 * A card that could not be cast or played is not offered; with none the effect does nothing. Choosing no card does nothing.
 *
 * D-660 (CR 608.2g, 601.2): with `remaining` ("up to two spells", "any number of spells") the question comes again after each spell is cast, among the cards still there that
 * can be cast now (the card cast is on the stack, a new object, so it is not offered again), until the controller chooses no card, the number is reached or nothing can be cast.
 * Every spell is cast during this resolution (CR 608.2g: "which may include casting other spells this way"), so they are all on the stack when it ends.
 */
import type { Cost, ObjectRef } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { faceDownSpellFields } from './face-down';
import { canCastDuringResolution, canPlayLandByEffect, faceOf } from './legality';
import { manaValueOfCost } from './mana-value';
import { payableWithSpent } from './masked-mana';
import { matchesFilter, resolveObjects, type SelectContext } from './select';
import { suspendOf } from './special-legality';
import { done, type StepOutcome } from './step-outcome';

export type CastFreeInstruction = Extract<Instruction, { kind: 'castFree' }>;

/**
 * What the caster pays rather than the mana cost of `card` (CR 118.9): the instruction's `payInstead`, or (Amped Raptor, `energyForMana`, CR 107.14, 202.3) energy counters equal to the
 * mana value of the card as it is now, in exile, where an {X} counts as 0 (CR 202.3e; the cost paid has no X, so X is 0 as the spell is cast too, CR 107.3b), or (Bismuth Mindrender,
 * `lifeForMana`, CR 119.4) that much life. The total cost (`rules/cast-cost.ts`) adds the life, and the spell is offered only when the caster can pay it (CR 119.4).
 */
export function payInsteadFor(
  state: GameState,
  ins: Pick<CastFreeInstruction, 'payInstead' | 'energyForMana' | 'lifeForMana' | 'suspendCost'>,
  card: ObjectId,
): readonly Cost[] | undefined {
  if (ins.suspendCost === true) {
    const found = state.objects[card];
    return found === undefined ? undefined : suspendOf(faceOf(state, found))?.cost;
  }
  if (ins.energyForMana !== true && ins.lifeForMana !== true) return ins.payInstead;
  const obj = state.objects[card];
  const count = obj === undefined ? 0 : manaValueOfCost(derive(state, obj).manaCost, obj);
  return ins.lifeForMana === true
    ? [{ kind: 'payLife', amount: count }]
    : [{ kind: 'energy', count }];
}

/** The mana value of a card where it is now, not on the stack (CR 202.3, 202.3e: an {X} in its mana cost counts 0). */
export function freeManaValue(state: GameState, card: ObjectId): number {
  const obj = state.objects[card];
  return obj === undefined ? 0 : manaValueOfCost(derive(state, obj).manaCost, obj);
}

/** Whether the card is a land card by its front face (CR 305.1: a land card is played, never cast). */
export function isLandCard(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  return obj !== undefined && derive(state, obj).types.includes('land');
}

/** The cards the effect names that the controller could cast (or, with `play`, play) now. */
export function freeCandidates(
  state: GameState,
  res: ResolutionContext,
  ins: Pick<
    CastFreeInstruction,
    | 'objects'
    | 'play'
    | 'filter'
    | 'cards'
    | 'cardsZone'
    | 'seat'
    | 'payInstead'
    | 'paying'
    | 'anyManaType'
    | 'fromHand'
    | 'energyForMana'
    | 'suspendCost'
    | 'lifeForMana'
    | 'manaValueLeft'
    | 'anyGraveyard'
    | 'masked'
  >,
): ObjectId[] {
  // "... then they may cast that card": the player the effect names casts it, not always its controller.
  const seat = ins.seat ?? res.controller;
  const ctx: SelectContext = {
    controller: seat,
    source: res.source,
    // CR 107.3a: "mana value X or less" reads the X announced for the spell that is resolving.
    x: state.objects[res.object]?.stack?.x ?? 0,
    ...(res.lastMoved === undefined ? {} : { moved: res.lastMoved }),
    // CR 603.3d: "with lesser mana value that shares a card type with it": the spell a cast trigger is about.
    ...(res.triggerSubject === undefined ? {} : { triggerSubject: res.triggerSubject }),
  };
  const named: readonly ObjectId[] =
    // CR 608.2g: "from among them": the effect named the cards itself (those looked at), which are still where they were.
    ins.cards !== undefined
      ? ins.cards.filter((id) => state.objects[id]?.zone === (ins.cardsZone ?? 'library'))
      : ins.objects.kind === 'choose'
        ? // CR 608.2g: a card of the controller's hand, or (issue 102, Diviner of Mist) of their graveyard, as the filter says; with `alsoGraveyard` (Anrakyr the Traveller, "from your hand or graveyard") both.
          ((ins.objects.filter.zone === 'graveyard'
            ? ins.anyGraveyard === true
              ? // Spectral Arcanist (CR 404.1, 608.2g): "from a graveyard": the cards of every player's graveyard, in seat order.
                Object.values(state.seats).flatMap((s) => s?.graveyard ?? [])
              : state.seats[seat]?.graveyard
            : ins.objects.filter.zone === 'command'
              ? state.seats[seat]?.command
              : ins.objects.alsoGraveyard === true && ins.objects.filter.zone === 'hand'
                ? [...(state.seats[seat]?.hand ?? []), ...(state.seats[seat]?.graveyard ?? [])]
                : state.seats[seat]?.hand
          )?.filter((id) => {
            const card = state.objects[id];
            return (
              card !== undefined &&
              ins.objects.kind === 'choose' &&
              matchesFilter(
                state,
                card,
                {
                  ...ins.objects.filter,
                  zone:
                    ins.objects.filter.zone === 'graveyard' || ins.objects.filter.zone === 'command'
                      ? ins.objects.filter.zone
                      : card.zone === 'graveyard' && ins.objects.alsoGraveyard === true
                        ? 'graveyard'
                        : 'hand',
                },
                ctx,
              )
            );
          }) ?? [])
        : resolveObjects(state, ins.objects as ObjectRef, ctx, []);
  return named.filter((id) => {
    const card = state.objects[id];
    if (card === undefined) return false;
    // D-655: "an Aura spell from among them": the filter reads the card as it is in exile.
    if (
      ins.filter !== undefined &&
      !matchesFilter(state, card, { ...ins.filter, zone: card.zone }, ctx)
    ) {
      return false;
    }
    // Silent-Blade Oni, Extract Brain (CR 402.3): a card looked at in a hand is cast from there while it is still in it.
    if (ins.fromHand === true && card.zone !== 'hand') return false;
    // The Face of Boe (CR 702.62a): only a card with a printed suspend ability, whose cost is a fixed one.
    if (ins.suspendCost === true) {
      const suspend = suspendOf(faceOf(state, card));
      if (suspend === null || suspend.count === 'X') return false;
    }
    // Rod of Absorption (CR 608.2g, 202.3): only a card whose mana value fits in the total still left.
    if (ins.manaValueLeft !== undefined && freeManaValue(state, id) > ins.manaValueLeft)
      return false;
    // Illusionary Mask (CR 708.4, 601.2): the mana cost must be payable with the mana spent, and the face-down creature spell it would be castable.
    if (ins.masked === true) {
      return (
        payableWithSpent(state, res, id) &&
        canCastDuringResolution(state, seat, { ...card, ...faceDownSpellFields('mask', 1) }, 'free')
      );
    }
    if (isLandCard(state, id)) return ins.play === true && canPlayLandByEffect(state, seat, card);
    // CR 118.9: a card of a graveyard (`perOwner`) is cast from there, whoever's it is.
    return canCastDuringResolution(
      state,
      seat,
      card,
      // Summon: Esper Valigarmanda (CR 608.2g, 609.4b): `paying` casts the card for its mana cost, with any mana when the effect says so.
      ins.paying === true ? 'normal' : card.zone === 'graveyard' ? 'freeGraveyard' : 'free',
      ins.anyManaType === true,
      payInsteadFor(state, ins, id),
      ins.fromHand === true,
    );
  });
}

export function runCastFree(
  state: GameState,
  res: ResolutionContext,
  ins: CastFreeInstruction,
): StepOutcome {
  if (ins.chosen !== null) {
    // The question was answered. A spell is cast by the answer itself, so what is left is a land to play, or nothing.
    const card = ins.chosen[0];
    if (card === undefined || !isLandCard(state, card)) return done(state);
    return done(
      state,
      [],
      [
        {
          kind: 'move',
          object: card,
          to: 'battlefield',
          position: 'top',
          tapped: false,
          commanderChoice: null,
          controller: 'you',
          playAsLand: true,
        },
      ],
    );
  }
  const legal = freeCandidates(state, res, ins);
  // CR 608.2c (issue 100): "If you don't": nothing is done until a spell is cast, so what "if you do" reads starts again at 0 (`resetPerformed`).
  if (legal.length === 0) return { ...done(state), resetPerformed: true };
  const first = state.objects[legal[0] as ObjectId]?.zone;
  const both = ins.objects.kind === 'choose' && ins.objects.alsoGraveyard === true;
  const zone = both
    ? 'hand'
    : first === 'exile'
      ? 'exile'
      : first === 'library'
        ? 'library'
        : first === 'graveyard'
          ? 'graveyard'
          : first === 'command'
            ? 'command'
            : 'hand';
  return {
    state,
    events: [],
    front: [],
    resetPerformed: true,
    needs: {
      kind: 'chooseCards',
      seat: ins.seat ?? res.controller,
      source: res.object,
      purpose: 'cast',
      zone,
      ...(both ? { alsoGraveyard: true as const } : {}),
      legal,
      // Spelltwine (CR 608.2g): "cast the copies if able" leaves no choice to cast none while a copy can be cast.
      min: ins.mandatory === true ? 1 : 0,
      max: 1,
      reveal: false,
      // CR 402.3, 608.2g: the controller looks at the cards of the hand, all of them (`looked`), though only the ones that can be cast are offered.
      ...(ins.fromHand === true
        ? {
            looked: (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'hand'),
          }
        : {}),
      prompt:
        ins.remaining === undefined && ins.mandatory === true
          ? // CR 608.2g, 701.23 (Sunforger): "cast that card without paying its mana cost", the card found by the search before it: it is cast, not offered.
            'Cast the card you found without paying its mana cost'
          : ins.remaining === undefined
            ? `You may ${ins.play ? 'play' : 'cast'} ${
                ins.objects.kind === 'target'
                  ? 'the target card from your graveyard'
                  : ins.cardsZone === 'graveyard'
                    ? 'a card that player milled'
                    : ins.fromHand === true
                      ? // Mad Wizard's Lair (CR 701.20a): the cards are the caster's own, drawn and revealed.
                        legal.every(
                          (id) => state.objects[id]?.owner === (ins.seat ?? res.controller),
                        )
                        ? 'one of those cards from your hand'
                        : 'a card from among the cards you looked at in their hand'
                      : ins.cards !== undefined
                        ? 'a card from among those you looked at'
                        : ins.objects.kind === 'choose'
                          ? ins.objects.alsoGraveyard === true
                            ? 'a card from your hand or graveyard'
                            : ins.objects.filter.zone === 'graveyard'
                              ? 'a card from your graveyard'
                              : ins.objects.filter.zone === 'command'
                                ? 'your commander from the command zone'
                                : 'a card from your hand'
                          : zone === 'library'
                            ? // Djinn of Wishes (CR 701.20a): the card revealed on top of the library.
                              'the revealed card'
                            : 'the exiled card'
              } ${
                ins.paying === true
                  ? 'by paying its mana cost'
                  : ins.energyForMana === true
                    ? 'by paying energy equal to its mana value rather than paying its mana cost'
                    : ins.suspendCost === true
                      ? 'by paying its suspend cost rather than its mana cost'
                      : ins.lifeForMana === true
                        ? "by paying life equal to the spell's mana value rather than paying its mana cost"
                        : ins.payInstead === undefined
                          ? 'without paying its mana cost'
                          : ins.payInstead.some((c) => c.kind === 'discard')
                            ? 'by discarding a card rather than paying its mana cost'
                            : 'by paying its alternative cost'
              }`
            : ins.mandatory === true
              ? 'Cast one of the copies without paying its mana cost'
              : // D-660: "up to two spells from among them", "any number of spells from among them": one at a time, until the player stops.
                `You may cast ${
                  ins.remaining === 'any'
                    ? 'any number of spells'
                    : `up to ${ins.remaining === 1 ? 'one more spell' : `${ins.remaining} spells`}`
                } from ${
                  // CR 702.60a (Ripple): the cards revealed, still in the library.
                  ins.cards !== undefined && ins.cardsZone === undefined
                    ? 'among the cards revealed'
                    : ins.objects.kind === 'choose'
                      ? 'your hand'
                      : 'among the exiled cards'
                } without paying their mana costs`,
    },
  };
}
