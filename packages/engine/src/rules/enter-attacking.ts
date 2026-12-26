/**
 * "Put it onto the battlefield tapped and attacking" (CR 508.4, 506.3, D-151): the creatures an earlier effect put onto the battlefield start
 * attacking. They were never declared as attackers (CR 508.4), so nothing that triggers on an attack sees them and the turn log does not count them.
 * Their controller chooses which player, planeswalker or battle each attacks (CR 508.4): they enter attacking the player the source attacks, then a `reselectAttack`
 * instruction (rules/reselect-attack.ts) asks for each one, unless it has no other target to attack.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import { getSeat, opponentsOf } from '../state/ops';
import type { AttackerState, ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { attackTargets } from './attack-targets';
import { controllerOf } from './control';
import { attackedTarget, attackerDefender, defenderRecord, defendingPlayerOf } from './defending';
import { derive } from './derive';
import { attackTargetOption, reselectAttackInstructions } from './reselect-attack';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type EnterAttacking = Extract<Effect, { kind: 'enterAttacking' }>;

export function runEnterAttacking(
  state: GameState,
  res: ResolutionContext,
  effect: EnterAttacking,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const combat = state.combat;
  if (combat === null) return done(state);
  if (effect.asReturned === true) return enterLikeReturned(state, res, effect, ctx, targets);
  if (effect.amongAttacked === true) return enterAmongAttacked(state, effect, ctx, targets);
  // CR 508.4a (Kaalia of the Vast): the player the effect names; one who has left the game is not attacked.
  const named = effect.attacked === undefined ? undefined : ctx.triggerAttacked?.[0];
  if (effect.attacked !== undefined && (named === undefined || getSeat(state, named).hasLost)) {
    return done(state);
  }
  // The player the source attacks; else, when the source is not attacking (an ability of "whenever you attack"), the player the first declared attacker attacks; else the first
  // opponent of the controller (CR 508.4: the controller chooses; with one choice there is none to make).
  const [firstAttacker] = combat.attackers;
  const target =
    named ??
    defendingPlayerOf(state, res.source) ??
    (firstAttacker === undefined ? null : attackerDefender(state, firstAttacker)) ??
    opponentsOf(state, res.controller)[0] ??
    null;
  if (target === null) return done(state);
  const entering = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      obj.zone === 'battlefield' &&
      derive(state, obj).types.includes('creature') &&
      // The Scryfall ruling of Crafty Cutpurse (2018-01-19): a token created tapped and attacking under the control of a player who is not attacking is created tapped but not attacking.
      controllerOf(state, obj) === state.turn.activeSeat &&
      !combat.attackers.some((a) => a.object === id)
    );
  });
  if (entering.length === 0) return done(state);
  const entered: GameState = {
    ...state,
    combat: {
      ...combat,
      attackers: [
        ...combat.attackers,
        ...entering.map((object) => ({
          object,
          target: { kind: 'player' as const, seat: target },
          blocked: false,
        })),
      ],
    },
  };
  // CR 508.4a: "attacking that opponent" names the player, so nothing is chosen.
  if (named !== undefined || effect.objects.kind === 'chosen') return done(entered);
  // CR 508.4: the choice is the controller's, as each creature enters; `among` keeps it to what the effect names ("that player or a planeswalker they control"). The
  // instructions run first, on `entered`; a creature with one target to choose from is asked nothing.
  return done(
    entered,
    [],
    reselectAttackInstructions(
      entered,
      entering,
      effect.thatPlayerOrTheirPlaneswalkers === true ? target : undefined,
    ),
  );
}

/**
 * Ninjutsu (CR 702.49a, unverified: the CR text is not in the repository): the card enters attacking the player, planeswalker or battle the creature returned as the cost was
 * attacking (`ResolutionContext.costReturnedAttack`), so nobody chooses a target. It was never declared as an attacker. When nothing was recorded (the cost returned no attacker)
 * nothing enters attacking. A planeswalker or battle that has left the battlefield leaves the creature attacking nothing, as it does for the creature it replaces (CR 506.4).
 */
function enterLikeReturned(
  state: GameState,
  res: ResolutionContext,
  effect: EnterAttacking,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const combat = state.combat;
  const recorded = res.costReturnedAttack;
  if (combat === null || recorded === undefined) return done(state);
  const entering = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      obj.zone === 'battlefield' &&
      derive(state, obj).types.includes('creature') &&
      !combat.attackers.some((a) => a.object === id)
    );
  });
  if (entering.length === 0) return done(state);
  const added: AttackerState[] = entering.map((object) => {
    const entry: AttackerState = {
      object,
      target: recorded.target,
      blocked: false,
      ...(recorded.defender === undefined ? {} : { defender: recorded.defender }),
      ...(recorded.targetGone === true ? { targetGone: true as const } : {}),
    };
    return attackedTarget(state, entry) === null ? { ...entry, targetGone: true as const } : entry;
  });
  return done({ ...state, combat: { ...combat, attackers: [...combat.attackers, ...added] } });
}

/**
 * The players and planeswalkers a creature of `seat` attacks right now (Tahngarth, First Mate: "a player or planeswalker that opponent is attacking"), in combat order, each once:
 * the player an attacking creature attacks, or the planeswalker it attacks (the player whose planeswalker alone is attacked is not one, nor is a battle). A creature that has left the
 * battlefield, left combat or lost what it attacked (CR 506.4, 506.4c) names nothing, and a player who has lost the game is not one.
 */
function attackedBy(state: GameState, seat: number): AttackTarget[] {
  const combat = state.combat;
  if (combat === null) return [];
  const attackable = new Set(attackTargets(state, seat).map(attackTargetOption));
  const found = new Map<string, AttackTarget>();
  for (const attacker of combat.attackers) {
    const obj = state.objects[attacker.object];
    if (obj === undefined || obj.zone !== 'battlefield' || controllerOf(state, obj) !== seat) {
      continue;
    }
    const target = attackedTarget(state, attacker);
    if (target === null) continue;
    if (target.kind === 'player' && state.seats[target.seat]?.hasLost === true) continue;
    if (target.kind === 'permanent') {
      const attacked = state.objects[target.object];
      if (attacked === undefined || !derive(state, attacked).types.includes('planeswalker')) {
        continue;
      }
    }
    const option = attackTargetOption(target);
    if (attackable.has(option) && !found.has(option)) found.set(option, target);
  }
  return [...found.values()];
}

/**
 * "Choose a player or planeswalker that opponent is attacking. ~ is attacking that player or planeswalker." (Tahngarth, First Mate; CR 508.4, 506.4, rulings of 2019-08-23): the permanent
 * with the ability, now controlled by the player whose turn it is, starts attacking one of the players or planeswalkers that player's creatures attack as this runs. The controller of the
 * ability chooses (a `reselectAttack` instruction, nothing is asked when there is one candidate); with no candidate it does not attack. It was never declared as an attacker, so
 * nothing that triggers on an attack sees it, and what keeps a creature from being declared as an attacker does not stop it (Propaganda, defender).
 */
function enterAmongAttacked(
  state: GameState,
  effect: EnterAttacking,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const combat = state.combat;
  if (combat === null) return done(state);
  const active = state.turn.activeSeat;
  const entering = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      obj.zone === 'battlefield' &&
      derive(state, obj).types.includes('creature') &&
      controllerOf(state, obj) === active &&
      !combat.attackers.some((a) => a.object === id)
    );
  });
  const candidates = attackedBy(state, active);
  const [first] = candidates;
  if (entering.length === 0 || first === undefined) return done(state);
  const entered: GameState = {
    ...state,
    combat: {
      ...combat,
      attackers: [
        ...combat.attackers,
        ...entering.map((object) => ({
          object,
          target: first,
          blocked: false,
          ...(first.kind === 'permanent' ? defenderRecord(state, first) : {}),
        })),
      ],
    },
  };
  return done(entered, [], reselectAttackInstructions(entered, entering, candidates));
}

/**
 * Sneak (CR 702.190b, 508.4, 508.4a, 508.4d): the permanent `object` a spell cast for its sneak cost became starts attacking what the creature returned for the cost was attacking
 * (`StackData.returnedAttack`), unblocked. It was never declared as an attacker (CR 508.4). It is not attacking at all when it is not a creature controlled by the attacking player, when no
 * combat is on, or when what it would attack is gone: a player who left the game, or a planeswalker or battle no longer on the battlefield, no longer of that type, or no longer controlled
 * by (protected by) the defending player (CR 508.4a).
 */
export function enterAttackingLikeReturned(
  state: GameState,
  object: ObjectId,
  recorded: Pick<AttackerState, 'target' | 'defender' | 'targetGone'> | undefined,
): GameState {
  const combat = state.combat;
  const obj = state.objects[object];
  if (combat === null || recorded === undefined || recorded.targetGone === true) return state;
  if (obj?.zone !== 'battlefield' || !derive(state, obj).types.includes('creature')) return state;
  if (controllerOf(state, obj) !== state.turn.activeSeat) return state;
  if (combat.attackers.some((a) => a.object === object)) return state;
  const entry: AttackerState = {
    object,
    target: recorded.target,
    blocked: false,
    ...(recorded.defender === undefined ? {} : { defender: recorded.defender }),
  };
  const target = attackedTarget(state, entry);
  if (target === null) return state;
  if (target.kind === 'player' && state.seats[target.seat]?.hasLost === true) return state;
  if (target.kind === 'permanent' && recorded.defender !== undefined) {
    if (defenderRecord(state, target).defender !== recorded.defender) return state;
  }
  return { ...state, combat: { ...combat, attackers: [...combat.attackers, entry] } };
}
