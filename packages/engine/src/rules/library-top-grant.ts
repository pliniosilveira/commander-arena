/**
 * "Until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its
 * mana value rather than pay its mana cost." (Gwenom, Remorseless): the effect `grantPlayFromLibraryTop`. A continuous effect of the game (CR 611.2a, 611.2c: the players are fixed as
 * it begins, and it lasts until the cleanup step, CR 514.2) that lets each of its players
 * - look at the top card of their own library any time (CR 401.5, `topCardVisibleTo`) when it says so,
 * - play that card as a land, as one of their land plays (CR 305.1, 305.2a, `libraryLandPermission`),
 * - cast it as a spell at the timing of its types for the alternative cost `lifeForMana` only (CR 601.3, 118.9, 118.9a): life equal to its mana value, X 0 (CR 107.3b), its
 *   additional costs paid. The spell keeps the object that made the effect (`StackData.castOnce`), as a spell cast with an unlimited `castOnceEachTurn` permission does, so the
 *   cost rules read it the same way and no use is recorded.
 * Unlike a static ability it does not depend on a permanent: it lasts the turn whether or not the object that made it is still on the battlefield.
 */
import type { Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { allocateTimestamp, getSeat } from '../state/ops';
import type { ChosenTarget, ContinuousChange, GameObject, GameState } from '../state/types';
import { resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Node = Extract<Effect, { kind: 'grantPlayFromLibraryTop' }>;
type Grant = Extract<ContinuousChange, { kind: 'playerPlayFromLibraryTop' }>;

export function runGrantPlayFromLibraryTop(
  state: GameState,
  node: Node,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = resolvePlayers(state, node.player, ctx, targets);
  // The spell or ability that makes the effect is always an object; with none there is nothing to keep on a spell cast with it.
  if (seats.length === 0 || ctx.source === null) return done(state);
  const source = ctx.source;
  const [timestamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${timestamp}`,
        timestamp,
        objects: [],
        players: seats,
        // CR 611.2a, 514.2: "until end of turn".
        until: 'endOfTurn',
        change: { kind: 'playerPlayFromLibraryTop', source, look: node.look === true },
      },
    ],
  });
}

/** The effects that let `seat` play the top card of their library now. */
function grantsOf(state: GameState, seat: SeatId): Grant[] {
  const out: Grant[] = [];
  for (const e of state.continuousEffects) {
    if (e.change.kind === 'playerPlayFromLibraryTop' && (e.players ?? []).includes(seat)) {
      out.push(e.change);
    }
  }
  return out;
}

/** Whether any effect of the game lets a player play the top card of their library (a quick gate before the per-card reads). */
export function anyLibraryTopGrant(state: GameState): boolean {
  return state.continuousEffects.some((e) => e.change.kind === 'playerPlayFromLibraryTop');
}

/** CR 401.5: whether an effect lets `seat` look at the top card of their own library any time. */
export function libraryTopLookGranted(state: GameState, seat: SeatId): boolean {
  return grantsOf(state, seat).some((g) => g.look);
}

/** Whether `obj` is the top card of the library of `seat`, a card `seat` owns. */
function isOwnTop(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return (
    obj.zone === 'library' &&
    obj.owner === seat &&
    obj.card !== null &&
    getSeat(state, seat).library[0] === obj.id
  );
}

/** CR 305.1: whether an effect lets `seat` play `obj`, the top card of their library, as a land. */
export function libraryTopLandGranted(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return isOwnTop(state, seat, obj) && grantsOf(state, seat).length > 0;
}

/**
 * CR 601.3, 118.9: the object that made the effect which lets `seat` cast `obj`, the top card of their library, for the alternative cost `lifeForMana`, or null. It is kept on the
 * spell (`StackData.castOnce`).
 */
export function libraryTopLifeCastSource(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): ObjectId | null {
  if (!isOwnTop(state, seat, obj) || obj.copyOf !== undefined) return null;
  return grantsOf(state, seat)[0]?.source ?? null;
}

/** Whether `source` is the object of an effect of this kind: a spell cast with it records no once-a-turn use. */
export function isLibraryTopGrantSource(state: GameState, source: ObjectId): boolean {
  return state.continuousEffects.some(
    (e) => e.change.kind === 'playerPlayFromLibraryTop' && e.change.source === source,
  );
}
