/**
 * "Exile two creature cards from your graveyard" as a cost of an activated ability (CR 118.3, 602.2b, 400.7, D-232): the pieces of the payment (`rules/activate.ts`) and the
 * effect that reads the cards afterwards (`splitCostExiled`: "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other
 * to the battlefield tapped"). The player chooses the cards of their own graveyard that match (all of them when exactly that many match); each goes to exile (a
 * commander going to exile is never asked: CR 903.9b asks for the hand and the library), and the objects they become in exile are remembered by the ability on the stack.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { opponentsOf, zoneList } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { opponentOf } from './choose-opponent';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { manaValueOfCost } from './mana-value';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';
import { moveObject } from './zones';

/** The zone the cards an exile cost takes come from: the graveyard (D-232), or the hand (Jhoira of the Ghitu, `exileHandCards`). */
export type ExileCostZone = 'graveyard' | 'hand';

/** The cards of the graveyard (or the hand) of `seat` that the cost of an activation of `source` may exile. */
export function exileCostCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  filter: ObjectFilter,
  /**
   * The X announced for the ability, for a filter that says `manaValueX` ("an artifact card with mana value X", CR 107.3a, 202.3, 602.2b). Left out, X is not announced yet: such a
   * filter then matches a card of any mana value, which asks "is there a card that some X could name?".
   */
  x?: number,
  zone: ExileCostZone = 'graveyard',
  /**
   * "... from a single graveyard" (`Cost` `exileFromGraveyard.singleGraveyard`, CR 118.3, 404.1): that many cards of any one player's graveyard, so only the graveyards of players
   * still in the game that hold at least that many matching cards offer theirs. Left out, the cards of `seat`'s own zone.
   */
  single?: number,
): ObjectId[] {
  const { controller: _you, ...described } = filter;
  const reading = x === undefined ? { xUnannounced: true as const } : { x };
  const matching = (owner: SeatId): ObjectId[] =>
    zoneList(state, zone, owner).filter((id) => {
      const card = state.objects[id];
      return (
        card !== undefined &&
        id !== source &&
        matchesFilter(state, card, { ...described, zone }, { controller: seat, source, ...reading })
      );
    });
  if (single === undefined) return matching(seat);
  return state.seats
    .filter((s) => !s.hasLost)
    .flatMap((s) => {
      const cards = matching(s.id);
      return cards.length >= single ? cards : [];
    });
}

/** The graveyard (its player) each card of `legal` is in, which "from a single graveyard" needs the answer to agree on. */
export function graveyardOwners(
  state: GameState,
  legal: readonly ObjectId[],
): Record<ObjectId, SeatId> {
  return Object.fromEntries(legal.map((id) => [id, state.objects[id]?.owner ?? 0]));
}

/**
 * The mana values an X could name for the cost "Exile an artifact card with mana value X from your graveyard" (CR 107.3a, 202.3): the distinct mana values of the cards of the
 * graveyard that the filter matches, in increasing order.
 */
export function exileMatchValues(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  filter: ObjectFilter,
): number[] {
  const values = new Set<number>();
  for (const id of exileCostCandidates(state, seat, source, filter)) {
    const card = state.objects[id];
    if (card !== undefined) values.add(manaValueOfCost(derive(state, card).manaCost, card));
  }
  return [...values].sort((a, b) => a - b);
}

/**
 * The cards the permanent `source` exiled with its linked ability (CR 607.2a) that are still in exile and that `filter` matches, for the cost "Put a creature card exiled with ~ into
 * its owner's graveyard". The link is the permanent's own (a source that left has none).
 */
export function linkedExileCandidates(
  state: GameState,
  source: ObjectId,
  filter: ObjectFilter,
): ObjectId[] {
  const permanent = state.objects[source];
  const { controller: _you, ...described } = filter;
  return (permanent?.linkedExile ?? []).filter((id) => {
    const card = state.objects[id];
    return (
      card?.zone === 'exile' &&
      matchesFilter(
        state,
        card,
        { ...described, zone: 'exile' },
        { controller: card.owner, source },
      )
    );
  });
}

/**
 * The face-up cards in exile that an opponent of `seat` owns and that `filter` matches, for the cost "Put a card an opponent owns from exile into that player's graveyard" (CR 108.3,
 * 118.3): a card exiled face down is not chosen (it may not be looked at, CR 406.3), and nobody has a card of a player who left the game in exile (CR 800.4a).
 */
export function opponentExileCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  filter: ObjectFilter,
): ObjectId[] {
  const { controller: _you, ...described } = filter;
  return zoneList(state, 'exile', null).filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      card.owner !== seat &&
      opponentsOf(state, seat).includes(card.owner) &&
      card.exiledFaceDown !== true &&
      matchesFilter(
        state,
        card,
        { ...described, zone: 'exile' },
        { controller: card.owner, source },
      )
    );
  });
}

/** The question "which card do you put into its owner's graveyard?" for a cost: exactly one of `legal`, public, and `cancel` rewinds the activation (CR 733). */
export function activationLinkedExileDecision(
  seat: SeatId,
  source: ObjectId,
  legal: readonly ObjectId[],
  opponents = false,
): NewDecision {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'exile',
    zone: 'exile',
    legal,
    min: 1,
    max: 1,
    reveal: true,
    prompt: opponents
      ? 'Put a card an opponent owns from exile into its owner’s graveyard.'
      : 'Put a card exiled with this permanent into its owner’s graveyard.',
    forCost: true,
  };
}

/** Puts the chosen cards of the exile into their owners' graveyards: the state and the events. Null when a card is not in exile. */
export function linkedExileToGraveyard(
  state: GameState,
  chosen: readonly ObjectId[],
): { state: GameState; events: GameEvent[] } | null {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of chosen) {
    if (next.objects[id]?.zone !== 'exile') return null;
    const moved = moveObject(next, { object: id, to: 'graveyard' });
    if (moved.kind !== 'done') return null;
    next = moved.state;
    events.push(...moved.events);
  }
  return { state: next, events };
}

/** The question "which cards do you exile?" for a cost: exactly `count` of `legal`, public, and `cancel` rewinds the activation (CR 733). */
export function activationExileDecision(
  seat: SeatId,
  source: ObjectId,
  legal: readonly ObjectId[],
  count: number,
  zone: ExileCostZone = 'graveyard',
  /** "From a single graveyard": whose graveyard each legal card is in; the answer's cards are all of one (`chooseCards.sameGraveyard`). */
  owners?: Record<ObjectId, SeatId>,
): NewDecision {
  return {
    kind: 'chooseCards',
    seat,
    source,
    purpose: 'exile',
    zone,
    legal,
    min: count,
    max: count,
    // A graveyard is public; the cards of a hand are offered to their owner alone (they are seen once in exile, face up).
    reveal: zone === 'graveyard',
    prompt: `Exile ${count === 1 ? 'a card' : `${count} cards`} from ${owners === undefined ? `your ${zone}` : 'a single graveyard'}.`,
    forCost: true,
    ...(owners === undefined ? {} : { sameGraveyard: owners }),
  };
}

/** Exiles the chosen cards: the state, the events and the objects the cards became in exile. Null when a card is not in the graveyard. */
export function exileChosen(
  state: GameState,
  chosen: readonly ObjectId[],
  zone: ExileCostZone = 'graveyard',
): { state: GameState; events: GameEvent[]; exiled: ObjectId[] } | null {
  let next = state;
  const events: GameEvent[] = [];
  const exiled: ObjectId[] = [];
  for (const id of chosen) {
    if (next.objects[id]?.zone !== zone) return null;
    const moved = moveObject(next, { object: id, to: 'exile' });
    if (moved.kind !== 'done' || moved.newObject === null) return null;
    next = moved.state;
    events.push(...moved.events);
    exiled.push(moved.newObject);
  }
  return { state: next, events, exiled };
}

type SplitInstruction = Extract<Instruction, { kind: 'splitExiled' }>;

/** The effect `splitCostExiled` as it resolves: the opponent chooses (a decision unless one card is left), the cards go where the text says. */
export function startSplit(state: GameState, res: ResolutionContext): StepOutcome {
  const cards = (res.costExiled ?? []).filter((id) => state.objects[id]?.zone === 'exile');
  const opponent = opponentOf(state, res);
  if (cards.length === 0 || opponent === undefined) return done(state);
  return done(state, [], [{ kind: 'splitExiled', seat: opponent, cards, chosen: null }]);
}

export function runSplitExiled(
  state: GameState,
  res: ResolutionContext,
  ins: SplitInstruction,
): StepOutcome {
  const cards = ins.cards.filter((id) => state.objects[id]?.zone === 'exile');
  if (cards.length === 0) return done(state);
  const [only] = cards;
  if (ins.chosen === null && !(cards.length === 1 && only !== undefined)) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: ins.seat,
        source: res.object,
        purpose: 'split',
        zone: 'exile',
        legal: cards,
        min: 1,
        max: 1,
        reveal: true,
        prompt:
          'Choose one of the exiled cards: it goes on the bottom of their owner’s library; the other returns to the battlefield tapped.',
      },
    };
  }
  const chosen = ins.chosen?.[0] ?? only;
  if (chosen === undefined) return done(state);
  const rest = cards.filter((id) => id !== chosen);
  return done(
    state,
    [],
    [
      ...moveInstructions([chosen], 'library', 'bottom'),
      ...moveInstructions(rest, 'battlefield', 'top', true, 'you'),
    ],
  );
}
