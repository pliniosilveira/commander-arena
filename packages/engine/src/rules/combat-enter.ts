import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/**
 * CR 508.4 (D-648): the creature tokens `created` that are on the battlefield and not attacking yet start attacking `defender` while a combat is on; they were never declared as
 * attackers, so nothing that triggers on an attack sees them and the turn log does not count them. A token whose controller is not the attacking player (Crafty Cutpurse made an opponent's
 * token enter under a defending player's control, the Scryfall ruling of 2018-01-19) is created tapped but not attacking.
 */
export function enterCombatAttacking(
  state: GameState,
  created: readonly ObjectId[],
  defender: SeatId,
): GameState {
  const combat = state.combat;
  if (combat === null) return state;
  const entering = created.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      obj.zone === 'battlefield' &&
      derive(state, obj).types.includes('creature') &&
      controllerOf(state, obj) === state.turn.activeSeat &&
      !combat.attackers.some((a) => a.object === id)
    );
  });
  return {
    ...state,
    combat: {
      ...combat,
      attackers: [
        ...combat.attackers,
        ...entering.map((object) => ({
          object,
          target: { kind: 'player' as const, seat: defender },
          blocked: false,
        })),
      ],
    },
  };
}
