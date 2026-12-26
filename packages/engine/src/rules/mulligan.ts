/**
 * The London mulligan (CR 103.5, 103.5c) and the opening-hand actions (CR 103.6) of a game that `createGame` (`rules/setup.ts`) has dealt, up to the first turn (CR 103.8).
 */
import type { StaticEffect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { MulliganDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import {
  addToZone,
  definitionOf,
  getObject,
  getSeat,
  patchSeat,
  removeFromZone,
  seatAfter,
  seatsInOrder,
  turnOrderRank,
  zoneList,
} from '../state/ops';
import type { GameState } from '../state/types';
import { startTurn } from './flow';
import type { Outcome } from './priority';
import { setPending } from './set-pending';
import { moveObject } from './zones';

const OPENING_HAND = 7;

/** CR 103.5: a player draws their starting hand of seven, as the game is dealt and after each mulligan. */
function drawOpeningHand(input: GameState, seat: SeatId): GameState {
  let state = input;
  for (let i = 0; i < OPENING_HAND; i += 1) {
    const top = zoneList(state, 'library', seat)[0];
    if (top === undefined) break;
    state = moveTopToHand(state, seat, top);
  }
  return state;
}

/** CR 103.5: every player draws their opening hand, and the starting player (or the next one, when they have left the game) declares first. */
export function dealOpeningHands(input: GameState): GameState {
  let state = input;
  for (const s of state.seats) state = drawOpeningHand(state, s.id);
  state = { ...state, mulliganRound: { kept: [], declared: [] } };
  const starter = state.turn.activeSeat;
  return askMulligan(state, seatsInOrder(state, starter)[0] ?? starter);
}

/** Setup moves are not game actions: a plain re-zoning without events or replacement effects. */
function moveTopToHand(state: GameState, seat: SeatId, id: ObjectId): GameState {
  const obj = getObject(state, id);
  let next = removeFromZone(state, obj);
  next = { ...next, objects: { ...next.objects, [id]: { ...obj, zone: 'hand' } } };
  return addToZone(next, 'hand', seat, id);
}

/**
 * CR 103.5c: in a multiplayer game the first mulligan is free; in two-player it is a house rule. Exported so that a
 * host can tell an agent the mulligan rules of the game (the Claude opponent, issue 624) from this one source.
 */
export function firstMulliganFree(state: GameState): boolean {
  return state.settings.freeFirstMulligan || state.seats.length > 2;
}

function bottomCountFor(state: GameState, seat: SeatId): number {
  const taken = getSeat(state, seat).mulligans;
  return Math.max(0, taken - (firstMulliganFree(state) ? 1 : 0));
}

/**
 * The mulligan decision `seat` faces with its current hand. Exported so that a host can show an agent the decision of a
 * seat that is not asked yet (its opening hand is dealt before the first decision and does not change until it is asked).
 * Its `id` is only the next free one, a preview: the decision gets its own when it is asked.
 */
export function mulliganDecisionOf(state: GameState, seat: SeatId): MulliganDecision {
  const s = getSeat(state, seat);
  return {
    id: `d${state.nextDecisionNumber}`,
    kind: 'mulligan',
    seat,
    hand: s.hand,
    bottomCount: bottomCountFor(state, seat),
    // CR 103.5: a player can take mulligans until their opening hand would be zero cards, so the
    // next mulligan must leave at most seven cards to put on the bottom (CR 103.5c: a free first
    // mulligan puts none and does not count toward that number).
    canMulligan: Math.max(0, s.mulligans + 1 - (firstMulliganFree(state) ? 1 : 0)) <= OPENING_HAND,
  };
}

function askMulligan(state: GameState, seat: SeatId): GameState {
  return setPending(state, mulliganDecisionOf(state, seat));
}

function roundOf(state: GameState): NonNullable<GameState['mulliganRound']> {
  return state.mulliganRound ?? { kept: [], declared: [] };
}

/** CR 103.5: `seat` declares that it takes a mulligan. It is taken once every player still to keep has declared (`nextDeclaration`). */
export function takeMulligan(state: GameState, seat: SeatId): Outcome {
  const round = roundOf(state);
  return nextDeclaration({
    ...state,
    pending: null,
    mulliganRound: { ...round, declared: [...round.declared, seat] },
  });
}

/** CR 103.5 (London mulligan): shuffle the hand into the library and draw a fresh seven. Not a game action: no replacement effect applies. */
function redraw(input: GameState, seat: SeatId): GameState {
  let state = input;
  const s = getSeat(state, seat);
  for (const id of s.hand) {
    const obj = getObject(state, id);
    state = removeFromZone(state, obj);
    state = { ...state, objects: { ...state.objects, [id]: { ...obj, zone: 'library' } } };
    state = addToZone(state, 'library', seat, id, 'bottom');
  }
  const [shuffled, rng] = shuffle(zoneList(state, 'library', seat), state.rng);
  state = patchSeat({ ...state, rng }, seat, { library: shuffled, mulligans: s.mulligans + 1 });
  return drawOpeningHand(state, seat);
}

export function keepHand(state: GameState, seat: SeatId): Outcome {
  const events: GameEvent[] = [{ kind: 'handKept', seat }];
  const bottom = bottomCountFor(state, seat);
  const round = roundOf(state);
  // CR 103.5: once a player chooses not to take a mulligan, they take no more.
  const cleared: GameState = {
    ...state,
    pending: null,
    mulliganRound: { ...round, kept: [...round.kept, seat] },
  };
  if (bottom > 0) {
    const s = getSeat(cleared, seat);
    return {
      state: setPending(cleared, { kind: 'mulliganBottom', seat, count: bottom, hand: s.hand }),
      events,
    };
  }
  // Keep the events of what follows (the mulligans of the round, or the first turn beginning when everyone has kept).
  const after = nextDeclaration(cleared);
  return { state: after.state, events: [...events, ...after.events] };
}

export function bottomCards(state: GameState, seat: SeatId, objects: readonly ObjectId[]): Outcome {
  let next: GameState = { ...state, pending: null };
  for (const id of objects) {
    const obj = getObject(next, id);
    next = removeFromZone(next, obj);
    next = { ...next, objects: { ...next.objects, [id]: { ...obj, zone: 'library' } } };
    next = addToZone(next, 'library', seat, id, 'bottom');
  }
  return nextDeclaration(next);
}

/**
 * CR 103.5: the mulligan process goes on. The starting player, then each other player in turn order who has not kept, declares whether they take a mulligan; once all of
 * them have, the players who declared one take it at the same time, in turn order (the order only fixes the use of the shared random generator), and the round starts again
 * among them. When every player has kept, the opening-hand actions follow (CR 103.6), then the first turn (CR 103.8). A player who has left the game (CR 800.4a) is no longer
 * part of the process. Exported for a player who leaves the game at a decision of the process (`rules/leave-resume.ts`).
 */
export function nextDeclaration(state: GameState): Outcome {
  const round = roundOf(state);
  const order = seatsInOrder(state, state.turn.activeSeat);
  const asked = order.find((s) => !round.kept.includes(s) && !round.declared.includes(s));
  if (asked !== undefined) return { state: askMulligan(state, asked), events: [] };
  const takers = order.filter((s) => round.declared.includes(s));
  const first = takers[0];
  if (first === undefined) {
    const { mulliganRound: _done, ...rest } = state;
    return askOpeningHand(rest, null);
  }
  let next: GameState = { ...state, mulliganRound: { kept: round.kept, declared: [] } };
  const events: GameEvent[] = [];
  for (const seat of takers) {
    next = redraw(next, seat);
    events.push({ kind: 'mulliganTaken', seat, count: getSeat(next, seat).mulligans });
  }
  return { state: askMulligan(next, first), events };
}

/** CR 103.6: the `beginGameOnBattlefield` static of the card in a hand, or null when it may not begin the game on the battlefield. */
function beginRuleOf(state: GameState, id: ObjectId): BeginRule | null {
  const obj = getObject(state, id);
  if (obj.card === null) return null;
  for (const a of definitionOf(state, obj.card).faces[0]?.abilities ?? []) {
    if (a.kind === 'static' && a.static.kind === 'beginGameOnBattlefield') return a.static;
  }
  return null;
}

type BeginRule = Extract<StaticEffect, { kind: 'beginGameOnBattlefield' }>;

/**
 * CR 103.6, 103.1 (Gemstone Caverns): whether the card in the hand of `seat` may begin the game on the battlefield. With `notStartingPlayer` the starting player (the active seat
 * while the game has not begun) is not asked.
 */
function mayBeginOnBattlefield(state: GameState, seat: SeatId, id: ObjectId): boolean {
  const rule = beginRuleOf(state, id);
  return rule !== null && !(rule.notStartingPlayer === true && seat === state.turn.activeSeat);
}

/**
 * CR 103.6: the next opening-hand question after `after` (the card just asked about, or null for the first): starting with the starting player and going in turn order, each
 * player is asked about each card in their hand that may begin on the battlefield, one card at a time. A declined card stays in the hand, so the place is found by the order
 * (seat from the starting player, then object id), not by what is left. When nothing is left the first turn begins.
 */
function askOpeningHand(state: GameState, after: { seat: SeatId; id: ObjectId } | null): Outcome {
  const start = state.turn.activeSeat;
  const count = state.seats.length;
  const rank = (seat: SeatId): number => turnOrderRank(state, start, seat);
  for (let k = 0, seat = start; k < count; k += 1, seat = seatAfter(state, seat)) {
    const ids = [...getSeat(state, seat).hand]
      .filter((id) => mayBeginOnBattlefield(state, seat, id))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const id of ids) {
      if (
        after !== null &&
        (rank(seat) < rank(after.seat) || (seat === after.seat && id <= after.id))
      ) {
        continue;
      }
      const obj = getObject(state, id);
      const card = obj.card === null ? null : definitionOf(state, obj.card);
      return {
        state: setPending(state, {
          kind: 'confirmOptional',
          seat,
          source: id,
          sourceName: card?.name ?? '',
          sourceOracleText: card?.faces[0]?.oracleText ?? '',
          purpose: 'openingHand',
        }),
        events: [],
      };
    }
  }
  // CR 103.8: the starting player takes the first turn; CR 800.4k: a starting player who has left the game does not, and the next player in turn order still in the game does.
  const first = seatsInOrder(state, start)[0] ?? start;
  return startTurn({ ...state, pending: null, turn: { ...state.turn, number: 0 } }, first);
}

/**
 * The opening-hand actions go on after the player asked about `asked` (CR 103.6) left the game (CR 104.3a, 800.4a): their cards left with them, and the next player in turn
 * order is asked, or the first turn begins.
 */
export function resumeOpeningHand(
  state: GameState,
  asked: { readonly seat: SeatId; readonly source: ObjectId },
): Outcome {
  return askOpeningHand(state, { seat: asked.seat, id: asked.source });
}

/**
 * The answer to "begin the game with this card on the battlefield?" (CR 103.6): accepting puts it onto the battlefield (with its counter, CR 122.6), then, when the card has the player
 * exile a card from their hand (Gemstone Caverns) and the hand is not empty, that question; otherwise the next question or the first turn.
 */
export function answerOpeningHand(state: GameState, accept: boolean): Outcome | null {
  const d = state.pending;
  if (d?.kind !== 'confirmOptional' || d.purpose !== 'openingHand') return null;
  let next: GameState = { ...state, pending: null };
  const events: GameEvent[] = [];
  if (accept) {
    const rule = beginRuleOf(state, d.source);
    const moved = moveObject(next, {
      object: d.source,
      to: 'battlefield',
      tapped: false,
      commanderChoice: null,
      toSeat: d.seat,
      ...(rule?.counter === undefined ? {} : { withCounters: rule.counter }),
    });
    if (moved.kind !== 'done') return null;
    next = moved.state;
    events.push(...moved.events);
    const hand = [...getSeat(next, d.seat).hand];
    if (rule?.exileFromHand === true && hand.length > 0) {
      return {
        state: setPending(next, {
          kind: 'chooseCards',
          seat: d.seat,
          source: d.source,
          purpose: 'openingExile',
          zone: 'hand',
          legal: hand,
          min: 1,
          max: 1,
          reveal: true,
          prompt: 'Exile a card from your hand.',
        }),
        events,
      };
    }
  }
  const after = askOpeningHand(next, { seat: d.seat, id: d.source });
  return { state: after.state, events: [...events, ...after.events] };
}

/** CR 103.6 (Gemstone Caverns, "If you do, exile a card from your hand"): the card chosen is exiled, then the next opening-hand question or the first turn. */
export function answerOpeningExile(state: GameState, chosen: readonly ObjectId[]): Outcome | null {
  const d = state.pending;
  const [card] = chosen;
  if (d?.kind !== 'chooseCards' || d.purpose !== 'openingExile' || card === undefined) return null;
  const moved = moveObject(
    { ...state, pending: null },
    { object: card, to: 'exile', tapped: false, commanderChoice: null },
  );
  if (moved.kind !== 'done') return null;
  const after = askOpeningHand(moved.state, { seat: d.seat, id: d.source });
  return { state: after.state, events: [...moved.events, ...after.events] };
}
