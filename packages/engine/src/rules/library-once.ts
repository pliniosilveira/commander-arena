/**
 * The use of a "once each turn" permission to play or cast from the top of the library (`playFromLibraryTopOnceEachTurn`, The Fourth Doctor): it is recorded in the turn log
 * (`TurnLog.oncePerTurnGrants`), and "when you do" its reflexive ability is created (CR 603.12).
 */
import type { TokenPreset } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState, PendingTrigger } from '../state/types';
import { REFLEXIVE_TRIGGER } from './reflexive-trigger';

export interface LibraryOnceUse {
  readonly source: ObjectId;
  readonly createsToken?: TokenPreset;
}

/** The reflexive ability of a use by `seat`, waiting to go on the stack; the use itself is recorded by the caller. */
export function libraryOnceTriggers(
  state: GameState,
  seat: SeatId,
  use: LibraryOnceUse,
): GameState {
  if (use.createsToken === undefined) return state;
  const pending: PendingTrigger = {
    source: use.source,
    controller: seat,
    abilityIndex: -1,
    ability: {
      kind: 'triggered',
      trigger: REFLEXIVE_TRIGGER,
      effect: {
        kind: 'createToken',
        token: { kind: 'preset', preset: use.createsToken },
        count: 1,
      },
    },
    subject: null,
  };
  return { ...state, pendingTriggers: [...state.pendingTriggers, pending] };
}

/** `use` is recorded as used this turn and its reflexive ability is created. */
export function useLibraryOnce(state: GameState, seat: SeatId, use: LibraryOnceUse): GameState {
  return libraryOnceTriggers(
    {
      ...state,
      turnLog: {
        ...state.turnLog,
        oncePerTurnGrants: [...(state.turnLog.oncePerTurnGrants ?? []), use.source],
      },
    },
    seat,
    use,
  );
}
