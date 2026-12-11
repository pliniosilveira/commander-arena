/**
 * Optional replacements of a draw (CR 614.1a, 614.11, 616.1): dredge (`rules/dredge.ts`) and, for a permanent whose controller would draw, `drawRevealUntil` (Abundance): "If you would
 * draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all
 * other cards revealed this way on the bottom of your library in any order."
 *
 * The player about to draw is asked about each candidate in turn, the dredge cards of their graveyard first and then the permanents (`optionalDrawCandidate`); the first one accepted is
 * applied and the others no longer apply, because the draw they would replace no longer happens (CR 614.5, 616.1). Answering the questions one at a time lets the player reach any one of
 * them first, so the player chooses the order (CR 616.1). When none is accepted the mandatory replacements (`drawInstead`, `drawRedirect`) apply and then the card is drawn. The
 * questions are asked in the draw step (`rules/flow.ts`) and by the instruction `draw` of a resolving spell or ability (`rules/draw.ts`), which asks them again for each card of a draw of
 * several (CR 121.2) and for each draw a `drawInstead` made. A replaced draw is not a draw (CR 121.1): no `cardDrawn` event follows, the cards drawn this turn do not change, and an empty
 * library loses nothing (nothing was to be drawn). The card put into the hand is asked about CR 903.9b when it is a commander, as for dredge: its owner may put it into the
 * command zone instead.
 */
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { drawSkippedBy } from './draw-skip';
import { dredgeCandidate, dredgeQuestion } from './dredge';
import { drawLimitReached } from './player-protection';
import { sourceInfo } from './source-info';
import { moveObject } from './zones';

/** The permanents of `seat` that may replace a draw by revealing cards, in battlefield order: the ability is read as the permanent has it now (CR 613.1f). */
function revealSources(state: GameState, seat: SeatId): ObjectId[] {
  const out: ObjectId[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'replacement' && a.replacement.kind === 'drawRevealUntil',
      )
    ) {
      out.push(id);
    }
  }
  return out;
}

/**
 * Whether the replacement of `source` puts the cards revealed but not taken on the bottom in a random order (Pavel Chekov: "put all other cards revealed this way on the bottom of your
 * library in a random order", `bottom: 'random'`) instead of the order the owner chooses (Abundance, CR 401.4).
 */
function bottomsRandomly(state: GameState, source: ObjectId): boolean {
  const obj = state.objects[source];
  return (
    obj !== undefined &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'replacement' &&
        a.replacement.kind === 'drawRevealUntil' &&
        a.replacement.bottom === 'random',
    )
  );
}

/** A replacement the player may use instead of the draw: a card with dredge (N cards milled) or a permanent that reveals. */
export type OptionalDrawReplacement =
  | { readonly kind: 'dredge'; readonly card: ObjectId; readonly count: number }
  | { readonly kind: 'reveal'; readonly card: ObjectId };

/**
 * The next replacement `seat` may use for the draw about to be made, after the one just declined (`after`; the first when left out): the dredge cards of their graveyard that could be
 * used, then the permanents with `drawRevealUntil`. Null when there is none, when the player has lost, when the draw is skipped (CR 614.11: a skipped draw has nothing to replace) or
 * when it cannot happen (CR 121.2b, 101.2: a draw that is not allowed is not replaced).
 */
export function optionalDrawCandidate(
  state: GameState,
  seat: SeatId,
  after?: ObjectId,
): OptionalDrawReplacement | null {
  const all = optionalDrawReplacements(state, seat);
  const start = after === undefined ? 0 : all.findIndex((c) => c.card === after) + 1;
  return all[start] ?? null;
}

/** Every replacement `seat` may use for the draw about to be made, in the order the engine lists them: the dredge cards of their graveyard, then the permanents that reveal (CR 616.1: the player orders them in `rules/draw-order.ts`). */
export function optionalDrawReplacements(
  state: GameState,
  seat: SeatId,
): OptionalDrawReplacement[] {
  if (getSeat(state, seat).hasLost || drawSkippedBy(state, seat) !== null) return [];
  const all: OptionalDrawReplacement[] = [];
  let cursor: ObjectId | undefined;
  for (;;) {
    const next = dredgeCandidate(state, seat, cursor);
    if (next === null) break;
    all.push({ kind: 'dredge', card: next.card, count: next.count });
    cursor = next.card;
  }
  if (!drawLimitReached(state, seat)) {
    for (const card of revealSources(state, seat)) all.push({ kind: 'reveal', card });
  }
  return all;
}

/** The question about a candidate: "dredge N?" for a card with dredge, "reveal cards instead of drawing?" for a permanent. */
export function optionalDrawQuestion(
  state: GameState,
  seat: SeatId,
  candidate: OptionalDrawReplacement,
): NewDecision {
  return candidate.kind === 'dredge'
    ? dredgeQuestion(state, seat, candidate.card)
    : drawRevealQuestion(state, seat, candidate.card);
}

/** The question "reveal cards instead of drawing?" about the permanent `card` (its own text is its source). */
export function drawRevealQuestion(state: GameState, seat: SeatId, card: ObjectId): NewDecision {
  const info = sourceInfo(state, card);
  return {
    kind: 'confirmOptional',
    seat,
    source: card,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    purpose: 'drawReveal',
    subject: card,
  };
}

/** The question "land or nonland?" for the permanent `card`: the options are `land` and `nonland`. */
export function drawRevealKindQuestion(
  state: GameState,
  seat: SeatId,
  card: ObjectId,
): NewDecision {
  const info = sourceInfo(state, card);
  return {
    kind: 'chooseOption',
    seat,
    purpose: 'drawRevealKind',
    options: ['land', 'nonland'],
    source: card,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
  };
}

/** Whether `card` is a replacement of `seat` that reveals, still on the battlefield with the ability (the answer may come after something changed). */
export function isRevealSource(state: GameState, seat: SeatId, card: ObjectId): boolean {
  return revealSources(state, seat).includes(card);
}

/** The result of revealing: the state with the card in the hand, the events, and the cards revealed but not taken, still in the library above the rest, top first. */
export interface DrawRevealed {
  readonly kind: 'done';
  readonly state: GameState;
  readonly events: GameEvent[];
  readonly others: readonly ObjectId[];
}

/** A reveal that is done, or the question of CR 903.9b about the commander it found, with nothing changed. */
export type DrawRevealResult =
  | DrawRevealed
  | { readonly kind: 'needsDecision'; readonly decision: NewDecision };

/**
 * Reveals the cards from the top of the library of `seat` until one of the kind chosen is revealed (the whole library when none is, CR 701.20), puts that card into their hand (not drawn:
 * CR 121.1) and leaves the other revealed cards at the top of the library, for the owner to put on the bottom in the order they choose (`bottomRevealed`, CR 401.4). Null when the
 * permanent no longer has the replacement or is no longer theirs (the answer came after something changed): the draw is then made as usual. When the card found is a commander
 * the question of CR 903.9b comes back (`needsDecision`) with nothing changed, and the reveal is made again with `commanderChoice`.
 */
export function performDrawReveal(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  kind: 'land' | 'nonland',
  commanderChoice: boolean | null = null,
): DrawRevealResult | null {
  if (!isRevealSource(state, seat, source)) return null;
  const library = getSeat(state, seat).library;
  const revealed: ObjectId[] = [];
  let match: ObjectId | null = null;
  for (const id of library) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    revealed.push(id);
    const isLand = derive(state, obj).types.includes('land');
    if (isLand === (kind === 'land')) {
      match = id;
      break;
    }
  }
  const cards = revealed.flatMap((id) => {
    const obj = state.objects[id];
    return obj?.card == null ? [] : [{ card: obj.card, name: derive(state, obj).name }];
  });
  const events: GameEvent[] =
    cards.length === 0
      ? []
      : [
          {
            kind: 'cardsRevealed',
            seat,
            cards: cards.map((c) => c.card),
            names: cards.map((c) => c.name),
            from: 'library',
          },
        ];
  const others = revealed.filter((id) => id !== match);
  // CR 401.4, 701.20: a random order is not asked about: the cards go to the bottom in an order from the seeded generator (nobody chooses it, nobody sees it).
  const finish = (next: GameState, done: GameEvent[]): DrawRevealed => {
    if (!bottomsRandomly(next, source) || others.length === 0) {
      return { kind: 'done', state: next, events: done, others };
    }
    const [order, rng] = shuffle(others, next.rng);
    const bottomed = bottomRevealed({ ...next, rng }, seat, order);
    const told: GameEvent[] = [{ kind: 'cardsBottomed', seat, count: order.length }];
    return { kind: 'done', state: bottomed.state, events: [...done, ...told], others: [] };
  };
  if (match === null) return finish(state, events);
  // CR 903.9b: a commander found is put into the command zone instead of the hand if its owner chooses to.
  const moved = moveObject(state, { object: match, to: 'hand', commanderChoice });
  if (moved.kind === 'needsDecision') return { kind: 'needsDecision', decision: moved.decision };
  return finish(moved.state, [...events, ...moved.events]);
}

/** Puts the cards of `order` on the bottom of the library of `seat`, the last becoming the bottom card (CR 401.4); they are still in the library, which is how `performDrawReveal` leaves them. */
export function bottomRevealed(
  state: GameState,
  seat: SeatId,
  order: readonly ObjectId[],
): { readonly state: GameState; readonly events: GameEvent[] } {
  const rest = getSeat(state, seat).library.filter((id) => !order.includes(id));
  return {
    state: patchSeat(state, seat, { library: [...rest, ...order] }),
    events:
      order.length > 0 ? [{ kind: 'cardsBottomed', seat, count: order.length, ordered: true }] : [],
  };
}
