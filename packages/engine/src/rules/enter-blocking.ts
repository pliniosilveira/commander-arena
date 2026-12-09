/**
 * "Create a 1/1 white Cat Soldier creature token with vigilance that's blocking that creature" (CR 506.3e, 509.1g, Brimaz, King of Oreskos): the creatures an earlier effect put
 * onto the battlefield start blocking the attacking creature the trigger is about. They were never declared as blockers (CR 509.3a, 509.3b), so no event of blockers is made and
 * nothing that triggers when a creature blocks sees them. The attacker was blocked already (it is the creature that Brimaz blocks), so its `blocked` flag does not change.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { attackerDefender } from './defending';
import { derive } from './derive';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type EnterBlocking = Extract<Effect, { kind: 'enterBlocking' }>;

export function runEnterBlocking(
  state: GameState,
  _res: ResolutionContext,
  effect: EnterBlocking,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const combat = state.combat;
  if (combat === null) return done(state);
  // CR 506.4: an attacker that has left the battlefield or the combat is no longer one to block.
  const attackers = resolveObjects(state, effect.blocking, ctx, targets).filter((id) =>
    combat.attackers.some((a) => a.object === id),
  );
  const added: { blocker: ObjectId; attacker: ObjectId }[] = [];
  for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
    const obj = state.objects[id];
    if (
      obj === undefined ||
      obj.zone !== 'battlefield' ||
      !derive(state, obj).types.includes('creature') ||
      combat.blocks.some((b) => b.blocker === id)
    ) {
      continue;
    }
    const controller = controllerOf(state, obj);
    for (const attacker of attackers) {
      const entry = combat.attackers.find((a) => a.object === attacker);
      // CR 506.3e: a creature put onto the battlefield blocking an attacker that is not attacking its controller (or a planeswalker or battle they control) is not blocking.
      if (entry === undefined || attackerDefender(state, entry) !== controller) continue;
      added.push({ blocker: id, attacker });
    }
  }
  if (added.length === 0) return done(state);
  return done({ ...state, combat: { ...combat, blocks: [...combat.blocks, ...added] } });
}
