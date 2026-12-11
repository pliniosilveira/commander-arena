/**
 * Which ability of an object an activation limit is about (CR 602.5b (Activating Activated Abilities): a restriction on an ability's use continues to apply to that object), and
 * which triggered ability a "triggers only once each turn" or "Do this only once each turn" limit is about (CR 603.2h (Handling Triggered Abilities), the same by analogy).
 * The place of an ability in the object's list of abilities moves when an ability before it is lost or gained (CR 613.1f: layer 6), so a limit is kept for the ability
 * itself: a fingerprint of what it is. Two abilities of one object that are the same are one ability to the engine (`applyAbilityLayer` gives an object an ability it already
 * has only once), so the fingerprint names exactly one of them.
 */

import type { ManaAbility } from '../ast/types';
import { stateHash } from '../hash';
import type { ActivatedAbility, TriggeredAbility } from '../state/types';

/** The fingerprint of an activated, mana or triggered ability, the same wherever it stands in its object's list of abilities. */
export function abilityKey(ability: ActivatedAbility | ManaAbility | TriggeredAbility): string {
  return stateHash(ability);
}
