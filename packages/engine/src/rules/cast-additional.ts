/**
 * Paying what a spell's additional costs ask once its mana is paid (CR 118.8, 601.2h, D-095): the
 * permanent to sacrifice, the permanents the caster may choose to sacrifice (any number, none included, D-491), then the cards to discard, then (an escape cost, CR 702.138a, D-124) the other cards
 * of the graveyard to exile. The total cost was locked in at CR 601.2f and
 * the mana paid (CR 601.2g), so these are the costs that need a choice; the legal-action code
 * (`canPaySpellCost`) checked beforehand that they can be paid.
 *
 *   sacrifice  one candidate: the engine chooses and says so (`permanentsChosen`, `automatic`);
 *              several: a `choosePermanent` decision with `forCost`, stage 'sacrifice'
 *   sacrifice  "you may sacrifice one or more creatures" (D-491): with at least one candidate, a `choosePermanent`
 *   (any number)  decision with `forCost`, `min` 0 and `max` the candidates, stage 'sacrifice' too; the permanents
 *              chosen are written on the spell for `sacrificedAsCost`
 *   discard    exactly as many cards in hand as asked: all of them; more: a `chooseCards` decision
 *              with `forCost`, stage 'discard'
 *   exile      exactly as many other cards in the graveyard as asked: all of them; more: a `chooseCards`
 *              decision (purpose 'exile', zone 'graveyard') with `forCost`, stage 'exile'. The cards are
 *              exiled one by one with the usual `zoneChanged` events
 *
 * `cancel` on either question rewinds the whole cast (CR 733), mana included. What the costs paid so
 * far triggered (a sacrificed creature dying, a card discarded) is noted before a question is asked
 * and goes on the stack above the spell once it is cast (CR 603.3), as for an activation.
 */
import type { ObjectId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { rememberAttack } from './activate-bounce';
import { statOf } from './amounts';
import { beholdCandidates } from './behold';
import { blightCandidates } from './blight-candidates';
import { blightChosenEvent, putBlightCounters } from './blight-effect';
import { answerConspire, answerConspireTap, payConspire } from './cast-conspire';
import { discardableFor, exilable, exilableFor } from './cast-cost';
import { controllerOf } from './control';
import { derive } from './derive';
import { discardCostDecision, discardObjects } from './discard-cost';
import { exileCostDecision, exileKindPrompt, exileObjects } from './exile-cost';
import { manaValueOfCost } from './mana-value';
import { unmaskBeforeTap } from './masked';
import { fail, ok, type Result } from './result';
import {
  controlledCandidates,
  sacrificeCandidates,
  sacrificePermanent,
  tapCandidates,
} from './sacrifice';
import { setPending } from './set-pending';
import { recordObjectsTogether } from './simultaneous';
import { collectTriggers } from './triggers';
import { moveObject } from './zones';

/** What happens once every cost is paid: the spell becomes cast (CR 601.2i). */
export type Finish = (state: GameState, events: GameEvent[]) => Result;

function pause(state: GameState, events: GameEvent[], decision: NewDecision): Result {
  return ok(setPending(collectTriggers(state, events), decision), events);
}

/**
 * After the mana: the permanents a `tapPermanents` alternative cost taps (D-149), then Behold, the sacrifice, the discard and the exile, then the
 * spell is cast. The mana was planned to leave enough permanents to tap (`castManaPlan`).
 */
export function payAdditionalCosts(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const tap = casting.extra?.tap;
  if (tap == null) return payReturn(state, events, finish);
  const legal = tapCandidates(state, casting.seat, casting.object, tap.filter);
  if (legal.length < tap.count) return fail('You cannot tap enough permanents');
  if (legal.length === tap.count) return tapChosen(state, events, legal, true, finish);
  return pause({ ...state, casting: { ...casting, stage: 'tap' } }, events, {
    kind: 'choosePermanent',
    seat: casting.seat,
    source: casting.object,
    purpose: 'tap',
    min: tap.count,
    max: tap.count,
    legal,
    forCost: true,
  });
}

/** CR 701.26a (Tap and Untap): the chosen permanents are tapped as a cost (CR 118.3), then the rest of the cost is paid. */
function tapChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
  finish: Finish,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  let next = state;
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: chosen,
    purpose: 'tap',
    automatic,
  });
  next = unmaskBeforeTap(next, chosen, events);
  for (const id of chosen) {
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: casting.seat });
  }
  return payReturn(next, events, finish);
}

/** The answer to the tap question of a spell's alternative cost; the caller checked it against the decision. */
export function answerTap(state: GameState, chosen: readonly ObjectId[], finish: Finish): Result {
  if (state.casting?.stage !== 'tap' || state.casting.activation !== null) {
    return fail('No permanents are being tapped for a spell');
  }
  // CR 702.78a (Conspire): the question of an instance of conspire has its own answer.
  if (state.casting.extra?.conspireAsked === 'tap') {
    return answerConspireTap(state, chosen, (s, e) => payDiscard(s, e, finish));
  }
  return tapChosen({ ...state, pending: null }, [], chosen, false, finish);
}

/** The answer to "tap two creatures to pay the conspire cost?" (CR 702.78a); the caller checked it against the decision. */
export function answerConspireChoice(state: GameState, accept: boolean, finish: Finish): Result {
  return answerConspire(state, accept, (s, e) => payDiscard(s, e, finish));
}

/**
 * Sneak (UNVERIFIED rule number, `rules/sneak.ts`): the unblocked attacker the caster returns to its owner's hand as part of the cost, chosen once the mana is paid: with one candidate the
 * engine chooses it and says so (`permanentsChosen`, `automatic`), with several a `choosePermanent` decision of purpose `bounce` with `forCost` asks. `cancel` rewinds the cast (CR 733).
 */
function payReturn(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const filter = casting.extra?.returnToHand ?? null;
  if (filter === null) return payBehold(state, events, finish);
  const legal = controlledCandidates(state, casting.seat, casting.object, filter);
  const exiles = casting.extra?.returnExiles === true;
  if (legal.length === 0) return fail('You control no permanent the cost can take');
  if (legal.length === 1) return returnChosen(state, events, legal, true, finish);
  return pause({ ...state, casting: { ...casting, stage: 'bounce' } }, events, {
    kind: 'choosePermanent',
    seat: casting.seat,
    source: casting.object,
    purpose: exiles ? 'exileCost' : 'bounce',
    min: 1,
    max: 1,
    legal,
    forCost: true,
  });
}

/** CR 108.3, 118.3: the chosen permanent goes to its owner's hand as a cost; a commander's owner is asked first (CR 903.9b), the rest of the cost waits for the answer. */
function returnChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
  finish: Finish,
  answer: boolean | null = null,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const [id] = chosen;
  const obj = id === undefined ? undefined : state.objects[id];
  if (
    id === undefined ||
    obj?.zone !== 'battlefield' ||
    controllerOf(state, obj) !== casting.seat
  ) {
    return fail("That permanent cannot be returned to its owner's hand");
  }
  const exiles = casting.extra?.returnExiles === true;
  if (answer === null) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: chosen,
      purpose: exiles ? 'exileCost' : 'bounce',
      automatic,
    });
  }
  // CR 702.190b: what the returned attacker was attacking is written on the spell before it leaves combat; the permanent the spell becomes attacks the same.
  const remembered = rememberAttack(state, casting.object, id);
  const moved = moveObject(remembered, {
    object: id,
    to: exiles ? 'exile' : 'hand',
    commanderChoice: answer,
  });
  if (moved.kind === 'needsDecision') {
    const paused: GameState = {
      ...remembered,
      casting: { ...casting, stage: 'bounce', bounce: { queue: [id] } },
    };
    return ok(setPending(collectTriggers(paused, events), moved.decision), events);
  }
  events.push(...moved.events);
  const { bounce: _done, ...rest } = moved.state.casting ?? casting;
  return payBehold({ ...moved.state, casting: rest }, events, finish);
}

/** The answer to the question of the permanent a sneak cost returns; the caller checked it against the decision. */
export function answerReturn(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  if (state.casting?.stage !== 'bounce' || state.casting.activation !== null) {
    return fail('No permanent is being returned for a spell');
  }
  return returnChosen({ ...state, pending: null }, [], chosen, false, finish);
}

/** The owner's answer to CR 903.9b for a commander a sneak cost returns: the cost goes on with it in the command zone or in the hand. */
export function answerReturnCommanderCast(
  state: GameState,
  object: ObjectId,
  toCommandZone: boolean,
  finish: Finish,
): Result | null {
  const queue = state.casting?.bounce?.queue;
  if (queue === undefined || queue[0] !== object || state.casting?.activation !== null) return null;
  return returnChosen({ ...state, pending: null }, [], [object], false, finish, toCommandZone);
}

/** As an additional cost, behold one matching card or permanent; a hand card is revealed. */
function payBehold(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const filter = casting.extra?.behold ?? null;
  if (filter === null) return paySacrifice(state, events, finish);
  const handOnly = casting.extra?.beholdHandOnly === true;
  // CR 118.8, 701.4 (Dispelling Exhale): "you may behold a Dragon": the caster may choose nothing, and with nothing that matches nothing is asked.
  const optional = casting.extra?.beholdOptional === true;
  const legal = beholdCandidates(state, casting.seat, casting.object, filter, handOnly);
  if (legal.length === 0 && optional) return paySacrifice(state, events, finish);
  if (legal.length === 0) {
    return fail(
      handOnly
        ? 'You cannot reveal a matching card from your hand'
        : 'You cannot behold a matching card or permanent',
    );
  }
  return pause({ ...state, casting: { ...casting, stage: 'behold' } }, events, {
    kind: 'chooseCards',
    seat: casting.seat,
    source: casting.object,
    purpose: 'behold',
    zone: 'hand',
    legal,
    min: optional ? 0 : 1,
    max: 1,
    reveal: true,
    prompt: handOnly
      ? 'Reveal a card from your hand'
      : 'Behold: reveal a card from your hand or choose a permanent you control',
    forCost: true,
  });
}

function beholdChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const [id] = chosen;
  // CR 118.8: an optional behold declined: nothing is beheld and the spell remembers nothing.
  if (id === undefined && casting.extra?.beholdOptional === true) {
    return paySacrifice(state, events, finish);
  }
  const object = id === undefined ? undefined : state.objects[id];
  if (object === undefined) return fail('That card or permanent cannot be beheld');
  if (object.zone === 'hand' && object.card !== null) {
    events.push({
      kind: 'cardsRevealed',
      seat: casting.seat,
      cards: [object.card],
      names: [derive(state, object).name],
      from: 'hand',
    });
  }
  // Calamity of the Titans (CR 701.20a, 608.2h): the spell remembers the card revealed as it was, for the amount `revealedCard` (the card need not still be in the hand when it resolves).
  const spell = state.objects[casting.object];
  if (
    casting.extra?.beholdHandOnly === true &&
    casting.extra?.beholdOptional !== true &&
    casting.activation === null &&
    object.zone === 'hand' &&
    spell?.stack != null
  ) {
    const revealed = {
      manaValue: statOf(state, object.id, 'manaValue') ?? 0,
      power: statOf(state, object.id, 'power') ?? 0,
    };
    return paySacrifice(
      patchObject(state, casting.object, { stack: { ...spell.stack, revealedCard: revealed } }),
      events,
      finish,
    );
  }
  // CR 701.4 (Dispelling Exhale): "if a Dragon was beheld" reads that the optional behold was paid, whatever happens to the card or permanent afterwards.
  if (casting.extra?.beholdOptional === true && spell?.stack != null) {
    return paySacrifice(
      patchObject(state, casting.object, { stack: { ...spell.stack, beheld: true } }),
      events,
      finish,
    );
  }
  return paySacrifice(state, events, finish);
}

/** The answer to the Behold question of a spell's additional cost. */
export function answerBehold(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  if (state.casting?.stage !== 'behold' || state.casting.activation !== null) {
    return fail('No card or permanent is being beheld for a spell');
  }
  return beholdChosen({ ...state, pending: null }, [], chosen, finish);
}

/** The sacrifice, then the discard and the exile, then the spell is cast. */
function paySacrifice(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const filter = casting.extra?.sacrifice ?? null;
  if (filter === null) return payOptionalSacrifice(state, events, finish);
  const seat = casting.seat;
  // CR 702.119c, 601.2h (Emerge): the permanent sacrificed is the one chosen as the cost was announced; if it is gone, the cost cannot be paid.
  const emerge =
    casting.activation === null ? state.objects[casting.object]?.stack?.emergeSacrifice : undefined;
  // CR 702.48b, 601.2h (Offering): likewise the permanent chosen as the spell was cast.
  const offered =
    casting.activation === null
      ? state.objects[casting.object]?.stack?.offeringSacrifice
      : undefined;
  const legal = sacrificeCandidates(state, seat, casting.object, filter).filter(
    (id) => (emerge === undefined || id === emerge) && (offered === undefined || id === offered),
  );
  const count = casting.extra?.sacrificeCount ?? 1;
  if (legal.length < count) return fail('You have too few permanents to sacrifice');
  if (legal.length === count) return sacrificeChosen(state, events, legal, true, finish);
  return pause({ ...state, casting: { ...casting, stage: 'sacrifice' } }, events, {
    kind: 'choosePermanent',
    seat,
    source: casting.object,
    purpose: 'sacrifice',
    min: count,
    max: count,
    legal,
    forCost: true,
  });
}

function sacrificeChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
  finish: Finish,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  let next = state;
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: chosen,
    purpose: 'sacrifice',
    automatic,
  });
  // CR 702.119a, 608.2h (Emerge): the toughness of the creature as it last was on the battlefield, which the permanent remembers.
  const emergeId = state.objects[casting.object]?.stack?.emergeSacrifice;
  const emerged =
    casting.activation === null && emergeId !== undefined && chosen.includes(emergeId)
      ? next.objects[emergeId]
      : undefined;
  const emergeToughness =
    emerged === undefined ? undefined : (derive(next, emerged).toughness ?? 0);
  // D-283 (CR 603.10a): permanents sacrificed together keep the last-known information recorded before the first leaves.
  next = recordObjectsTogether(next, chosen);
  for (const id of chosen) {
    const done = sacrificePermanent(next, id, casting.seat, chosen.length > 1);
    if (done === null) return fail('That permanent cannot be sacrificed');
    next = done.state;
    events.push(...done.events);
  }
  // CR 118.8, 608.2h, 113.7a ("the sacrificed creature's power"): the spell remembers what was sacrificed for it, which `sacrificedCost` reads from last-known information.
  const stack = next.objects[casting.object]?.stack;
  if (stack !== undefined && stack !== null && casting.activation === null) {
    next = patchObject(next, casting.object, {
      stack: {
        ...stack,
        sacrificedAsCost: chosen,
        ...(emergeToughness === undefined ? {} : { emergeToughness }),
      },
    });
  }
  return payOptionalSacrifice(next, events, finish);
}

/**
 * CR 118.8, 601.2b, 601.2h, 701.21a (D-491): "As an additional cost to cast this spell, you may sacrifice one or more creatures." The caster chooses any number of the
 * permanents that match, none included, once the mana is paid; with no candidate nothing is asked. What was sacrificed is written on the spell (`sacrificedAsCost`), which the
 * spell's own "When you cast this spell" ability reads. `cancel` rewinds the cast (CR 733).
 */
function payOptionalSacrifice(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const any = casting.extra?.sacrificeAny ?? null;
  if (any === null || casting.extra === undefined) return payCasualty(state, events, finish);
  const legal = sacrificeCandidates(state, casting.seat, casting.object, any);
  if (legal.length === 0) return payCasualty(state, events, finish);
  return pause(
    {
      ...state,
      casting: {
        ...casting,
        stage: 'sacrifice',
        extra: { ...casting.extra, sacrificeAnyAsked: true },
      },
    },
    events,
    {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'sacrifice',
      min: 0,
      // CR 702.166a: bargain takes one permanent.
      max: casting.extra.bargain === true ? 1 : legal.length,
      legal,
      forCost: true,
      ...(casting.extra.bargain === true ? { bargain: true as const } : {}),
    },
  );
}

/** Pays the permanents the caster chose for "you may sacrifice one or more creatures", remembers them on the spell, and goes on with the discard. */
function optionalSacrificeChosen(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const events: GameEvent[] = [];
  let next: GameState = state;
  if (chosen.length > 0) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: chosen,
      purpose: 'sacrifice',
      automatic: false,
    });
    // D-283 (CR 603.10a): permanents sacrificed together keep the last-known information recorded before the first leaves.
    next = recordObjectsTogether(next, chosen);
    for (const id of chosen) {
      const done = sacrificePermanent(next, id, casting.seat, chosen.length > 1);
      if (done === null) return fail('That permanent cannot be sacrificed');
      next = done.state;
      events.push(...done.events);
    }
    // D-491: the spell remembers what was sacrificed for it (`sacrificedAsCost`), which "for each creature sacrificed this way" counts.
    const stack = next.objects[casting.object]?.stack;
    if (stack !== undefined && stack !== null) {
      next = patchObject(next, casting.object, {
        stack: {
          ...stack,
          sacrificedAsCost: chosen,
          // CR 702.166b.
          ...(casting.extra?.bargain === true ? { bargained: true as const } : {}),
        },
      });
    }
  }
  const settled = next.casting;
  if (settled?.extra === undefined) return fail('No cast in progress');
  const { sacrificeAnyAsked: _asked, ...extra } = settled.extra;
  return payCasualty({ ...next, casting: { ...settled, extra } }, events, finish);
}

/**
 * CR 702.153a, 702.153b, 118.8, 601.2b, 601.2h, 701.21a (Casualty): "As you cast this spell, you may sacrifice a creature with power N or greater." One question for each instance of
 * casualty the spell has, in order: the caster may choose one creature (the ones already sacrificed for an earlier instance are gone) or none, once the mana is paid; with no creature
 * of that power nothing is asked. The spell remembers how many were sacrificed (`StackData.casualty`), which the trigger that copies it reads. `cancel` rewinds the cast (CR 733).
 */
function payCasualty(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const left = casting.extra?.casualty ?? [];
  const [power, ...rest] = left;
  if (power === undefined || casting.extra === undefined) {
    // CR 702.78a (Conspire): the tapping of two creatures is asked after the casualty, then the discard.
    return payConspire(state, events, (s, e) => payDiscard(s, e, finish));
  }
  const legal = sacrificeCandidates(state, casting.seat, casting.object, {
    types: ['creature'],
    power: { cmp: 'atLeast', value: power },
  });
  const extra = { ...casting.extra, casualty: rest };
  if (legal.length === 0) {
    return payCasualty({ ...state, casting: { ...casting, extra } }, events, finish);
  }
  return pause(
    {
      ...state,
      casting: { ...casting, stage: 'sacrifice', extra: { ...extra, casualtyAsked: true } },
    },
    events,
    {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'sacrifice',
      min: 0,
      max: 1,
      legal,
      forCost: true,
    },
  );
}

/** Pays the creature the caster chose for an instance of casualty (or none), remembers it on the spell, and asks about the next instance. */
function casualtyChosen(state: GameState, chosen: readonly ObjectId[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const events: GameEvent[] = [];
  let next: GameState = state;
  if (chosen.length > 0) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: chosen,
      purpose: 'sacrifice',
      automatic: false,
    });
    next = recordObjectsTogether(next, chosen);
    for (const id of chosen) {
      const done = sacrificePermanent(next, id, casting.seat, false);
      if (done === null) return fail('That permanent cannot be sacrificed');
      next = done.state;
      events.push(...done.events);
    }
    const stack = next.objects[casting.object]?.stack;
    if (stack !== undefined && stack !== null) {
      next = patchObject(next, casting.object, {
        stack: { ...stack, casualty: (stack.casualty ?? 0) + chosen.length },
      });
    }
  }
  const settled = next.casting;
  if (settled?.extra === undefined) return fail('No cast in progress');
  const { casualtyAsked: _asked, ...extra } = settled.extra;
  return payCasualty({ ...next, casting: { ...settled, extra } }, events, finish);
}

/** The answer to the sacrifice question of a spell's cost; the caller checked it against the decision. */
export function answerSacrifice(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  if (state.casting?.stage !== 'sacrifice' || state.casting.activation !== null) {
    return fail('No sacrifice is being chosen for a spell');
  }
  // CR 702.153a (Casualty): the question of an instance of casualty has its own answer.
  if (state.casting.extra?.casualtyAsked === true) {
    return casualtyChosen({ ...state, pending: null }, chosen, finish);
  }
  // D-491: the question of "you may sacrifice one or more creatures" has its own answer.
  if (state.casting.extra?.sacrificeAnyAsked === true) {
    return optionalSacrificeChosen({ ...state, pending: null }, chosen, finish);
  }
  return sacrificeChosen({ ...state, pending: null }, [], chosen, false, finish);
}

function payDiscard(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const count = casting.extra?.discard ?? 0;
  if (count === 0) return payExile(state, events, finish);
  // D-667 (CR 702.81a): retrace discards a land card, not any card.
  const hand = discardableFor(state, casting.seat, casting.object, casting.extra?.discardFilter);
  if (hand.length < count) return fail('You do not have enough cards to discard');
  // Exactly as many cards as asked: there is nothing to choose.
  if (hand.length === count) return discardChosen(state, events, hand, finish);
  return pause(
    { ...state, casting: { ...casting, stage: 'discard' } },
    events,
    discardCostDecision(casting.seat, casting.object, hand, count, true),
  );
}

function discardChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const moved = discardObjects(state, casting.seat, chosen);
  if (moved === null) return fail('Those cards cannot be discarded');
  // CR 601.2b, 701.9a, 608.2h (Grab the Prize): the spell remembers the cards its additional cost discarded (as they are now, in the graveyard or in exile), which "if the discarded card
  // wasn't a land card" reads.
  const landed = moved.events.flatMap((e) =>
    e.kind === 'discarded' && e.to !== null ? [e.to] : [],
  );
  const stack = moved.state.objects[casting.object]?.stack;
  const next =
    stack == null || landed.length === 0
      ? moved.state
      : patchObject(moved.state, casting.object, {
          stack: { ...stack, discardedAsCost: [...(stack.discardedAsCost ?? []), ...landed] },
        });
  return payExile(next, [...events, ...moved.events], finish);
}

/** CR 702.138a: exile the other cards an escape cost asks for, then the spell is cast. */
function payExile(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const count = casting.extra?.exile ?? 0;
  if (count === 0) return payGraveyardCost(state, events, finish);
  const graveyard = exilable(state, casting.seat, casting.object);
  if (graveyard.length < count) return fail('You do not have enough other cards to exile');
  // Exactly as many cards as asked: there is nothing to choose.
  if (graveyard.length === count) return exileChosen(state, events, graveyard, finish);
  return pause(
    { ...state, casting: { ...casting, stage: 'exile' } },
    events,
    exileCostDecision(casting.seat, casting.object, graveyard, count),
  );
}

function exileChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  finish: Finish,
  linked = false,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const moved = exileObjects(state, chosen);
  if (moved === null) return fail('Those cards cannot be exiled');
  // CR 607.2a, 702.138a: the cards an escape cost exiles are exiled with the permanent the spell becomes ("cards exiled with this creature", Skyway Robber): the spell remembers them.
  // The same for an additional cost that links what it exiles (Redemptor Dreadnought: "a card exiled with it").
  const spellOnStack = moved.state.objects[casting.object];
  const linksCards = linked || casting.extra?.exileGraveyardLinked === true;
  const next =
    spellOnStack?.stack != null && (spellOnStack.stack.alt === 'escape' || linksCards)
      ? patchObject(moved.state, casting.object, {
          stack: {
            ...spellOnStack.stack,
            escapeExiled: [...(spellOnStack.stack.escapeExiled ?? []), ...moved.exiled],
          },
        })
      : moved.state;
  // The cards of an additional cost that names a kind of card are asked for after the escape exile (`payGraveyardCost`), and then the spell goes on.
  const nextCasting = next.casting;
  if (nextCasting?.extra?.exileGraveyardAsked === true) {
    const {
      exileGraveyardAsked: _asked,
      exileGraveyardLinked: _linked,
      ...extra
    } = nextCasting.extra;
    return payAdditionalExile(
      { ...next, casting: { ...nextCasting, extra } },
      [...events, ...moved.events],
      finish,
    );
  }
  return payGraveyardCost(next, [...events, ...moved.events], finish);
}

/**
 * CR 118.8, 601.2b, 601.2h: "As an additional cost to cast this spell, exile three creature cards from your graveyard." The caster chooses that many cards of the kind from their graveyard
 * (all of them when it holds exactly that many); the spell on the stack is not one of them. `cancel` rewinds the cast (CR 733).
 */
function payGraveyardCost(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const cost = casting.extra?.exileGraveyard;
  if (cost === undefined || casting.extra === undefined) {
    return payAdditionalExile(state, events, finish);
  }
  const cards = exilableFor(state, casting.seat, casting.object, cost.filter);
  const { exileGraveyard: _cost, ...rest } = casting.extra;
  // CR 118.8, 601.2b (Redemptor Dreadnought): "you may exile a creature card from your graveyard" is no requirement for casting the spell: with none to exile nothing is asked, and the caster
  // may decline.
  if (cost.optional === true && cards.length < cost.count) {
    return payAdditionalExile({ ...state, casting: { ...casting, extra: rest } }, events, finish);
  }
  if (cards.length < cost.count) return fail('You do not have enough cards to exile');
  if (cards.length === cost.count && cost.optional !== true) {
    const paid = { ...state, casting: { ...casting, extra: rest } };
    return exileChosen(paid, events, cards, finish, cost.linked === true);
  }
  const prompt =
    cost.optional === true
      ? `You may exile ${cost.count === 1 ? 'a' : String(cost.count)} ${(cost.filter.types ?? []).join(' or ')} ${cost.count === 1 ? 'card' : 'cards'} from your graveyard.`
      : exileKindPrompt(cost.count, cost.filter);
  const decision = {
    ...exileCostDecision(casting.seat, casting.object, cards, cost.count, prompt),
    ...(cost.optional === true ? { min: 0 } : {}),
  };
  return pause(
    {
      ...state,
      casting: {
        ...casting,
        stage: 'exile',
        extra: {
          ...rest,
          exileGraveyardAsked: true,
          ...(cost.linked === true ? { exileGraveyardLinked: true as const } : {}),
        },
      },
    },
    events,
    decision,
  );
}

/** Exiles the optional cards selected before X, then records their new exile objects on the spell. */
function payAdditionalExile(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  // CR 118.8, 601.2h, 607.2a (Gorex, the Tombshell): "you may exile any number of creature cards from your graveyard": the cards chosen before the cost was worked out are exiled now; with
  // `linked` the permanent the spell becomes remembers them.
  const gy = casting.extra?.exileAnyGraveyard;
  if (gy !== undefined) {
    let next = state;
    const exiled: ObjectId[] = [];
    const out = [...events];
    for (const id of gy.cards) {
      if (next.objects[id]?.zone !== 'graveyard') {
        return fail('A chosen card is no longer in your graveyard');
      }
      const moved = moveObject(next, { object: id, to: 'exile' });
      if (moved.kind !== 'done' || moved.newObject === null) {
        return fail('A chosen card cannot be exiled');
      }
      next = moved.state;
      exiled.push(moved.newObject);
      out.push(...moved.events);
    }
    const spell = next.objects[casting.object];
    if (spell?.stack != null) {
      next = patchObject(next, casting.object, {
        stack: {
          ...spell.stack,
          exiledAsCost: exiled,
          ...(gy.linked === true && exiled.length > 0
            ? { escapeExiled: [...(spell.stack.escapeExiled ?? []), ...exiled] }
            : {}),
        },
      });
    }
    return payOptionalBlight(next, out, finish);
  }
  const ids = casting.extra?.exileFromHand ?? [];
  if (ids.length === 0) return payOptionalBlight(state, events, finish);
  let next = state;
  const exiled: ObjectId[] = [];
  const out = [...events];
  for (const id of ids) {
    if (next.objects[id]?.zone !== 'hand') return fail('A chosen card is no longer in your hand');
    const moved = moveObject(next, { object: id, to: 'exile' });
    if (moved.kind !== 'done' || moved.newObject === null)
      return fail('A chosen card cannot be exiled');
    next = moved.state;
    exiled.push(moved.newObject);
    out.push(...moved.events);
  }
  const spell = next.objects[casting.object];
  if (spell?.stack !== null && spell?.stack !== undefined) {
    next = patchObject(next, casting.object, {
      stack: { ...spell.stack, exiledAsCost: exiled },
    });
  }
  return payOptionalBlight(next, out, finish);
}

/**
 * CR 118.8, 601.2b, 601.2h, 701.68a, 701.68b: "As an additional cost to cast this spell, you may blight 1." The caster chooses a creature they control that can take the counters, or
 * none, once the mana is paid; a caster with no such creature can't blight and is asked nothing. The spell remembers that it was paid (`StackData.blighted`), which the condition
 * `additionalCostPaid` reads. `cancel` rewinds the cast (CR 733).
 */
function payOptionalBlight(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  if ((casting.extra?.blight ?? 0) === 0 || casting.extra === undefined) {
    return payOptionalEvidence(state, events, finish);
  }
  const legal = blightCandidates(state, casting.seat);
  if (legal.length === 0) return payOptionalEvidence(state, events, finish);
  return pause(
    {
      ...state,
      casting: {
        ...casting,
        stage: 'blight',
        extra: { ...casting.extra, blightAsked: true },
      },
    },
    events,
    {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'blight',
      min: 0,
      max: 1,
      legal,
      forCost: true,
    },
  );
}

/** The answer to the question of the optional blight of a spell's additional cost: none declines it; a creature gets the counters and the spell remembers it was paid. */
export function answerBlightAdditional(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  const casting = state.casting;
  if (
    casting?.stage !== 'blight' ||
    casting.activation !== null ||
    casting.extra?.blightAsked !== true
  ) {
    return fail('No creature is being chosen to blight for a spell');
  }
  const { blight, blightAsked: _asked, ...extra } = casting.extra;
  let next: GameState = { ...state, pending: null, casting: { ...casting, extra } };
  const [id] = chosen;
  if (id === undefined) return payOptionalEvidence(next, [], finish);
  if (blight === undefined || !blightCandidates(next, casting.seat).includes(id)) {
    return fail('That creature cannot be blighted');
  }
  const put = putBlightCounters(next, id, blight, casting.seat);
  next = put.state;
  const stack = next.objects[casting.object]?.stack;
  if (stack !== undefined && stack !== null) {
    next = patchObject(next, casting.object, { stack: { ...stack, blighted: true } });
  }
  return payOptionalEvidence(
    next,
    [blightChosenEvent(casting.seat, casting.object, [id], false), ...put.events],
    finish,
  );
}

/**
 * CR 118.8, 601.2b, 601.2h, 701.59a, 701.59b: "As an additional cost to cast this spell, you may collect evidence 8." Once the mana is paid the caster chooses cards of their graveyard with
 * total mana value 8 or greater to exile, or none; a caster whose graveyard cannot reach the amount can't choose to collect evidence and is asked nothing. An {X} in a card in a graveyard
 * counts as 0 (CR 202.3e). The spell remembers that it was paid (`StackData.evidenced`), which the condition `additionalCostPaid` reads ("if evidence was collected", CR 701.59c). `cancel`
 * rewinds the cast (CR 733).
 */
function payOptionalEvidence(state: GameState, events: GameEvent[], finish: Finish): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const amount = casting.extra?.collectEvidence ?? 0;
  if (amount === 0 || casting.extra === undefined) return finish(state, events);
  const graveyard = exilable(state, casting.seat, casting.object);
  const values = evidenceValues(state, graveyard);
  const total = graveyard.reduce((n, id) => n + (values[id] ?? 0), 0);
  // CR 701.59b: unable to exile cards with total mana value N or greater: the player can't choose to collect evidence.
  if (total < amount) return finish(state, events);
  return pause(
    {
      ...state,
      casting: {
        ...casting,
        stage: 'exile',
        extra: { ...casting.extra, evidenceAsked: true },
      },
    },
    events,
    {
      kind: 'chooseCards',
      seat: casting.seat,
      source: casting.object,
      purpose: 'exile',
      zone: 'graveyard',
      legal: graveyard,
      min: 0,
      max: graveyard.length,
      reveal: true,
      prompt: `You may collect evidence ${amount}: exile cards with total mana value ${amount} or greater from your graveyard, or none.`,
      forCost: true,
      minTotalManaValue: { amount, values },
    },
  );
}

/** The mana value of each card, as a card in a graveyard has it: an {X} in its cost counts as 0 (CR 202.3e). */
function evidenceValues(state: GameState, cards: readonly ObjectId[]): Record<ObjectId, number> {
  return Object.fromEntries(
    cards.map((id) => {
      const card = state.objects[id];
      return [id, card === undefined ? 0 : manaValueOfCost(derive(state, card).manaCost, card)];
    }),
  );
}

/** The answer to the question of the optional collect evidence of a spell's additional cost: none declines it; cards of at least the total mana value are exiled and the spell remembers it. */
function answerEvidence(state: GameState, chosen: readonly ObjectId[], finish: Finish): Result {
  const casting = state.casting;
  if (casting?.extra?.evidenceAsked !== true || casting.extra.collectEvidence === undefined) {
    return fail('No cards are being exiled to collect evidence');
  }
  const { collectEvidence: amount, evidenceAsked: _asked, ...extra } = casting.extra;
  const next: GameState = { ...state, pending: null, casting: { ...casting, extra } };
  if (chosen.length === 0) return finish(next, []);
  const legal = exilable(next, casting.seat, casting.object);
  const values = evidenceValues(next, chosen);
  if (
    !chosen.every((id) => legal.includes(id)) ||
    chosen.reduce((n, id) => n + (values[id] ?? 0), 0) < amount
  ) {
    return fail('Those cards do not have total mana value high enough to collect evidence');
  }
  const moved = exileObjects(next, chosen);
  if (moved === null) return fail('Those cards cannot be exiled');
  const stack = moved.state.objects[casting.object]?.stack;
  const done =
    stack === undefined || stack === null
      ? moved.state
      : patchObject(moved.state, casting.object, { stack: { ...stack, evidenced: true } });
  return finish(done, moved.events);
}

/** The answer to the exile question of an escape cost; the caller checked it against the decision. */
export function answerExile(state: GameState, chosen: readonly ObjectId[], finish: Finish): Result {
  if (state.casting?.stage !== 'exile' || state.casting.activation !== null) {
    return fail('No cards are being exiled for a spell');
  }
  // CR 701.59a: the question of "you may collect evidence N" has its own answer.
  if (state.casting.extra?.evidenceAsked === true) return answerEvidence(state, chosen, finish);
  return exileChosen({ ...state, pending: null }, [], chosen, finish);
}

/** The answer to the discard question of a spell's cost; the caller checked it against the decision. */
export function answerDiscard(
  state: GameState,
  chosen: readonly ObjectId[],
  finish: Finish,
): Result {
  if (state.casting?.stage !== 'discard' || state.casting.activation !== null) {
    return fail('No discard is being chosen for a spell');
  }
  return discardChosen({ ...state, pending: null }, [], chosen, finish);
}
