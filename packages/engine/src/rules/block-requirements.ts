/** CR 509.1c: the requirements "this creature blocks that attacker if able" that resolving effects set (`requireBlockOf`). */
import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';

/** The attackers `blocker` is required to block, one entry for each requirement (the same attacker twice for two effects). */
export function requiredAttackersOf(state: GameState, blocker: ObjectId): ObjectId[] {
  return state.continuousEffects.flatMap((e) =>
    e.change.kind === 'mustBlockAttacker' && e.objects.includes(blocker) ? [e.change.attacker] : [],
  );
}
