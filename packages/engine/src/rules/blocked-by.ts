/**
 * "As long as it's blocking or blocked by a Goblin or Orc" (Sting, the Glinting Dagger; CR 506.4, 509.1g, 509.1h): whether the creature a `blockingOrBlockedBy` condition names is
 * in the combat in progress as a blocker of a creature the filter describes, or as an attacker that a creature the filter describes is blocking now. Read from `CombatState.blocks`
 * (the blockers that are still blocking: a creature that left the battlefield or was removed from combat is taken out of the lists, CR 506.4), the other creature as layers 1, 4 and 5
 * leave it (`typeViewOf`), so a static ability may read it while `derive` is working (CR 613.8). Nothing here imports `derive`.
 */
import type { Condition } from '../ast/types';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { typeViewOf } from './derive-view';
import { matchesFilterWith } from './filter-match';

/**
 * "As long as enchanted creature is attacking alone" (Security Bypass; CR 506.5, 506.4): the creature the condition names is attacking in the combat in progress and no other creature is.
 * Read from `CombatState.attackers` (a creature that left the battlefield or was removed from combat is taken out of it, CR 506.4).
 */
export function attackingAloneHolds(
  state: GameState,
  condition: Extract<Condition, { kind: 'attackingAlone' }>,
  source: GameObject,
): boolean {
  const attackers = state.combat?.attackers ?? [];
  const subjectId = condition.of.kind === 'this' ? source.id : source.attachedTo;
  if (subjectId === null || state.objects[subjectId]?.zone !== 'battlefield') return false;
  const inCombat = attackers.filter((a) => state.objects[a.object]?.zone === 'battlefield');
  return inCombat.length === 1 && inCombat[0]?.object === subjectId;
}

export function blockingOrBlockedByHolds(
  state: GameState,
  condition: Extract<Condition, { kind: 'blockingOrBlockedBy' }>,
  source: GameObject,
): boolean {
  const combat = state.combat;
  if (combat === null || combat === undefined) return false;
  const subjectId = condition.of.kind === 'this' ? source.id : source.attachedTo;
  if (subjectId === null) return false;
  const subject = state.objects[subjectId];
  if (subject === undefined || subject.zone !== 'battlefield') return false;
  const context = { controller: controllerOf(state, source), source: source.id };
  const filter = { ...condition.filter, zone: 'battlefield' as const };
  return combat.blocks.some((b) => {
    const otherId =
      b.blocker === subjectId ? b.attacker : b.attacker === subjectId ? b.blocker : null;
    if (otherId === null) return false;
    const other = state.objects[otherId];
    return (
      other !== undefined &&
      other.zone === 'battlefield' &&
      matchesFilterWith(state, other, () => typeViewOf(state, other), filter, context)
    );
  });
}
