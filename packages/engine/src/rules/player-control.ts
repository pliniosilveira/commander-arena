/**
 * Control of another player while they search their library, and the cards they find there (Opposition Agent, CR 723.2, 723.5, 701.23, 609.4b).
 *
 * Only this scope of CR 723 is built: "You control your opponents while they're searching their libraries" makes the controller of the permanent choose the cards the searching
 * player finds (the one choice a search asks while it runs; the shuffle asks nothing). The question is the player's own `chooseCards` decision of purpose `search`, rewritten to
 * be asked of the controller with `onBehalfOf` (the channel a stand-in for a player who has left, CR 800.4g, already uses) and `control: 'search'` (`asControlled`). The "may search"
 * question comes before the search begins, so the searcher keeps it. Control of a whole turn (CR 723.1) is not built.
 *
 * Both static abilities are read from the permanents on the battlefield after the layers (so "loses all abilities" turns them off), those an opponent of the searcher controls.
 */
import type { StaticEffect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import { allocateTimestamp } from '../state/ops';
import type { ContinuousEffect, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

type PlayerControlKind = Extract<
  StaticEffect['kind'],
  'controlOpponentsSearching' | 'opponentSearchExiles'
>;

/** The permanents of opponents of `searcher` that have a static ability of `kind` now, with their controller, oldest first (by timestamp, then by id). */
function holders(
  state: GameState,
  searcher: SeatId,
  kind: PlayerControlKind,
): { readonly controller: SeatId; readonly timestamp: number }[] {
  const found: { controller: SeatId; timestamp: number; id: ObjectId }[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, kind)) continue;
    const controller = controllerOf(state, obj);
    if (controller === searcher) continue;
    if (derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind)) {
      found.push({ controller, timestamp: obj.timestamp, id });
    }
  }
  return found.sort((a, b) =>
    a.timestamp === b.timestamp ? (a.id < b.id ? -1 : 1) : a.timestamp - b.timestamp,
  );
}

/**
 * CR 723.2, 723.5: the player who makes the choices of `searcher`'s search of their own library, or null when nobody does. Of several permanents the latest timestamp decides, by
 * analogy with CR 723.1a (written for control of a turn; the rule for this case is not in the CR text: UNVERIFIED).
 */
export function searchControllerOf(state: GameState, searcher: SeatId): SeatId | null {
  const latest = holders(state, searcher, 'controlOpponentsSearching').at(-1);
  return latest?.controller ?? null;
}

/**
 * CR 701.23, 609.4b: the players who may play the cards `searcher` finds in a search of their own library, because the cards are exiled: the controllers of the permanents of
 * opponents of `searcher` that have `opponentSearchExiles`, each once, in seat order. Empty when the cards are not exiled. Every such player gets the permission (UNVERIFIED for two).
 */
export function searchExilers(state: GameState, searcher: SeatId): SeatId[] {
  const controllers = new Set(
    holders(state, searcher, 'opponentSearchExiles').map((h) => h.controller),
  );
  return state.seats.map((s) => s.id).filter((s) => controllers.has(s));
}

/**
 * What the abilities of the permanents on the battlefield do to a search of `libraryOf`'s library by `searcher` (`runSearch`): who makes its choices (`by`, null when the searcher does)
 * and who may play the cards found, which are then exiled (`exilers`, empty when they are not). Nothing applies unless the searcher searches their own library (a search of another
 * player's library by the controller of the effect, `byController`, is not "searching their library") and the library is among the zones searched.
 */
export function librarySearchRules(
  state: GameState,
  searcher: SeatId,
  libraryOf: SeatId,
  zones: readonly string[] | undefined,
): { readonly by: SeatId | null; readonly exilers: SeatId[] } {
  if (searcher !== libraryOf || (zones !== undefined && !zones.includes('library'))) {
    return { by: null, exilers: [] };
  }
  return { by: searchControllerOf(state, searcher), exilers: searchExilers(state, searcher) };
}

/** CR 723.5: `decision`, asked of `controller` for the player it belongs to (`seat`), who is searching. The answer is taken as that player's (`applyAction`). */
export function asControlled<D extends NewDecision>(decision: D, controller: SeatId): D {
  return { ...decision, seat: controller, onBehalfOf: decision.seat, control: 'search' };
}

/**
 * CR 609.4b, 400.7: each of `seats` may play each card of `cards` (now in exile) for as long as it stays exiled, spending mana as though it were of any color to cast it. The
 * permission names the card as it is: when it leaves exile it is a new object and the permission is over (`playEnd` `whileExiled`, `rules/impulse.ts`).
 */
export function grantExilePlay(
  state: GameState,
  cards: readonly ObjectId[],
  seats: readonly SeatId[],
): GameState {
  let next = state;
  const created: ContinuousEffect[] = [];
  for (const id of cards) {
    for (const seat of seats) {
      const [timestamp, stamped] = allocateTimestamp(next);
      next = stamped;
      created.push({
        id: `ce${timestamp}`,
        timestamp,
        objects: [id],
        until: 'permanent',
        change: { kind: 'playPermission', seat, anyManaColor: true },
      });
    }
  }
  return { ...next, continuousEffects: [...next.continuousEffects, ...created] };
}
