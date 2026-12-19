import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';

/**
 * The unblocked attackers of the combat in progress (CR 509.1h, Declare Blockers Step): an attacker still in combat that no creature was declared to block, once blockers have been
 * declared. It stays unblocked until it is removed from combat (CR 506.4) or the combat phase ends (CR 511.3: as the end of combat step ends). Priority is given in the declare
 * blockers step only after every defending player declared, so that step and the later combat steps are the ones in which an attacker can be unblocked.
 */
export function unblockedAttackers(state: GameState): readonly ObjectId[] {
  const step = state.turn.step;
  if (
    step !== 'declareBlockers' &&
    step !== 'firstStrikeDamage' &&
    step !== 'combatDamage' &&
    step !== 'endOfCombat'
  ) {
    return [];
  }
  return (state.combat?.attackers ?? []).filter((a) => !a.blocked).map((a) => a.object);
}
