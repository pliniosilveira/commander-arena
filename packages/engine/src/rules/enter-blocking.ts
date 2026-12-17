/**
 * "Create a 1/1 white Cat Soldier creature token with vigilance that's blocking that creature" (CR 506.3e, 509.1g, Brimaz, King of Oreskos): the creatures an earlier effect put
 * onto the battlefield start blocking the attacking creature the trigger is about. They were never declared as blockers (CR 509.3a, 509.3b), so no event of declared blockers is made
 * and nothing that triggers when a creature blocks sees them; the `enteredBlocking` event is what "becomes blocked" (CR 509.3c) and "becomes blocked by a creature" (CR 509.3d) read.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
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
    for (const attacker of attackers) added.push({ blocker: id, attacker });
  }
  const entered = enterCombatBlocking(state, added);
  return done(entered.state, entered.events);
}

/**
 * Each `blocker` on the battlefield starts blocking its `attacker` (CR 506.3e, 509.1h, Brimaz; Mirror Match): only a creature (CR 506.3a) that is not blocking yet (one creature
 * entering blocks what one effect says), only an attacker still in combat (CR 506.4) that attacks the blocker's controller, a planeswalker that player controls or a battle they protect
 * (CR 506.3e). An attacker that was an unblocked creature becomes blocked (CR 509.1h). Restrictions on blocking (evasion, "can't be blocked", menace) are not checked: the creature
 * was never declared as a blocker (CR 509.1b-c apply to declarations). One `enteredBlocking` event names what happened.
 */
export function enterCombatBlocking(
  state: GameState,
  wanted: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { state: GameState; events: GameEvent[] } {
  const combat = state.combat;
  if (combat === null) return { state, events: [] };
  const alreadyBlocking = new Set(combat.blocks.map((b) => b.blocker));
  const added: { blocker: ObjectId; attacker: ObjectId }[] = [];
  for (const { blocker, attacker } of wanted) {
    const obj = state.objects[blocker];
    if (
      obj === undefined ||
      obj.zone !== 'battlefield' ||
      !derive(state, obj).types.includes('creature') ||
      alreadyBlocking.has(blocker)
    ) {
      continue;
    }
    const entry = combat.attackers.find((a) => a.object === attacker);
    // CR 506.3e: a creature put onto the battlefield blocking an attacker that is not attacking its controller (or a planeswalker or battle they control) is not blocking.
    if (entry === undefined || attackerDefender(state, entry) !== controllerOf(state, obj))
      continue;
    added.push({ blocker, attacker });
  }
  if (added.length === 0) return { state, events: [] };
  const newlyBlocked = combat.attackers
    .filter((a) => !a.blocked && added.some((b) => b.attacker === a.object))
    .map((a) => a.object);
  const attackers = combat.attackers.map((a) =>
    newlyBlocked.includes(a.object) ? { ...a, blocked: true } : a,
  );
  return {
    state: { ...state, combat: { ...combat, attackers, blocks: [...combat.blocks, ...added] } },
    events: [{ kind: 'enteredBlocking', blocks: added, newlyBlocked }],
  };
}
