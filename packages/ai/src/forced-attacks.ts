/**
 * The declare attackers decision when another player is in it (CR 508.1; Master Warcraft: "You choose which creatures attack this turn", and its 2008 ruling that the active player then
 * chooses what each of those creatures attacks). Two stages, both marked on `DeclareAttackersDecision`, and every agent answers them the same way:
 *
 * - First stage (`attackingPlayer`): the agent asked is the one who chose the spell, not the player whose creatures attack. It declares the group that is worst for that player: a creature
 *   that one of the agent's untapped creatures kills without dying, aimed at the agent, is a good choice (it is lost for nothing); every other creature stays home, except the ones that
 *   must attack (CR 508.1d), which no one can leave out. The declaration is cut to the attack limits and costs of the decision (`withinAttackBudget`).
 * - Second stage (`chosenBy`): the agent asked is the active player, who now says what each chosen creature attacks. The group is fixed (the engine refuses an answer with another set of
 *   creatures), so no creature is ever dropped: each attacks the best-ranked opponent it can attack (`rankOpponents`, `targetFor` of `attack-targets.ts`, as the agent's own attacks do),
 *   else the legal declaration of the decision closest to that, else the declaration the other player made.
 */
import {
  type Action,
  type AttackTarget,
  type DeclareAttackersDecision,
  type GameView,
  legalActionsForDecision,
  type ObjectId,
  type ObjectView,
} from '@commander-arena/engine';
import { rankOpponents, targetFor } from './attack-targets';
import { couldBlock } from './casual-evasion';
import { findObject, hasKeyword, isCreature, powerOf, toughnessOf } from './casual-view';
import { withinAttackBudget } from './legal';

type Attack = { attacker: ObjectId; target: AttackTarget };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const strikesFirst = (o: ObjectView): boolean =>
  hasKeyword(o, 'firstStrike') || hasKeyword(o, 'doubleStrike');

/** Damage `o` deals over a whole combat (double strike deals its power twice). */
const dealt = (o: ObjectView): number => powerOf(o) * (hasKeyword(o, 'doubleStrike') ? 2 : 1);

/** Whether `damage` combat damage from `source` destroys `target` (CR 702.2 deathtouch, 702.12 indestructible; none when combat damage to it is prevented, CR 615.1). */
function lethalTo(source: ObjectView, damage: number, target: ObjectView): boolean {
  if (hasKeyword(target, 'indestructible') || target.combatDamagePrevented === true || damage <= 0)
    return false;
  return hasKeyword(source, 'deathtouch') || damage >= toughnessOf(target) - target.damage;
}

/** Whether `blocker` alone destroys `attacker` and is still alive at the end of combat (first strike read as CR 702.7). */
function killsWithoutDying(blocker: ObjectView, attacker: ObjectView): boolean {
  if (!lethalTo(blocker, dealt(blocker), attacker)) return false;
  if (strikesFirst(blocker) && !strikesFirst(attacker)) return true;
  if (strikesFirst(attacker) && !strikesFirst(blocker)) {
    // The attacker strikes first: it kills the blocker before it deals damage, or the blocker kills it first and survives.
    return !lethalTo(attacker, powerOf(attacker), blocker);
  }
  return !lethalTo(attacker, dealt(attacker), blocker);
}

/** Whether one of the viewer's untapped creatures kills `attacker` in a block and survives it (a menace attacker is left alone: it needs two blockers). */
function safelyKilled(view: GameView, attacker: ObjectView): boolean {
  if (hasKeyword(attacker, 'menace')) return false;
  return view.battlefield.some(
    (b) =>
      b.controller === view.viewer &&
      isCreature(b) &&
      !b.tapped &&
      couldBlock(view, attacker, b) &&
      killsWithoutDying(b, attacker),
  );
}

/** Whether `target` is the viewer or something the viewer controls. */
function aimedAtViewer(view: GameView, target: AttackTarget): boolean {
  if (target.kind === 'player') return target.seat === view.viewer;
  return view.battlefield.some((o) => o.id === target.object && o.controller === view.viewer);
}

/**
 * The first stage: the declaration of another player's creatures that is worst for that player (see the module comment). Without a creature worth sending and with none required,
 * the declaration is empty.
 */
export function chooseAttackersForPlayer(view: GameView, d: DeclareAttackersDecision): Action {
  const attacks: Attack[] = [];
  for (const c of d.candidates) {
    const object = findObject(view, c.attacker);
    const atViewer =
      c.targets.find((t) => t.kind === 'player' && aimedAtViewer(view, t)) ??
      c.targets.find((t) => aimedAtViewer(view, t));
    if (object !== undefined && atViewer !== undefined && safelyKilled(view, object)) {
      attacks.push({ attacker: c.attacker, target: atViewer });
    } else if (d.mustAttack.includes(c.attacker)) {
      // CR 508.1d: it attacks anyway; where it does the least harm to the viewer.
      const target = c.targets.find((t) => !aimedAtViewer(view, t)) ?? c.targets[0];
      if (target !== undefined) attacks.push({ attacker: c.attacker, target });
    }
  }
  return { kind: 'declareAttackers', attacks: withinAttackBudget(d, attacks) };
}

/** Whether a declaration of exactly the chosen group stays within the costs and limits of the decision (CR 508.1c, 508.1h). */
function within(d: DeclareAttackersDecision, attacks: readonly Attack[]): boolean {
  const at = (t: AttackTarget) => attacks.filter((a) => same(a.target, t)).length;
  return (
    (d.maxAttackers === undefined || attacks.length <= d.maxAttackers) &&
    (d.attackLimits ?? []).every((l) => at(l.target) <= l.max) &&
    (d.attackCosts ?? []).every(
      (c) =>
        attacks.filter(
          (a) =>
            same(a.target, c.target) &&
            (c.attackers === undefined || c.attackers.includes(a.attacker)),
        ).length <= c.affordable,
    )
  );
}

/**
 * The second stage: every creature of the group the other player chose attacks the opponent the agent's own attacks would rank first among those it can attack. The group is never
 * changed: an aim the costs or limits do not allow gives way to the nearest declaration the engine lists, and in the end to the declaration the other player made.
 */
export function chooseChosenAttackTargets(view: GameView, d: DeclareAttackersDecision): Action {
  const chosen = d.chosenAttacks ?? [];
  const objects = d.candidates.flatMap((c) => {
    const o = findObject(view, c.attacker);
    return o === undefined ? [] : [o];
  });
  const ranked = rankOpponents(view, objects);
  const wanted = d.candidates.flatMap((c) => {
    const target = targetFor(view, c.targets, ranked);
    return target === undefined ? [] : [{ attacker: c.attacker, target }];
  });
  if (wanted.length === d.candidates.length && within(d, wanted)) {
    return { kind: 'declareAttackers', attacks: wanted };
  }
  // The listed declaration with the most creatures at the aim wanted for them (the first of equals).
  const aimed = (attacks: readonly Attack[]) =>
    attacks.filter((a) => wanted.some((w) => w.attacker === a.attacker && same(w.target, a.target)))
      .length;
  let best: Action | undefined;
  let bestAimed = -1;
  for (const action of legalActionsForDecision(d)) {
    if (action.kind !== 'declareAttackers') continue;
    const n = aimed(action.attacks);
    if (n > bestAimed) {
      best = action;
      bestAimed = n;
    }
  }
  return best ?? { kind: 'declareAttackers', attacks: chosen.map((c) => ({ ...c })) };
}

/** Whether the decision is one of the two stages in which another player is part of the declaration. */
export const isForcedAttack = (d: DeclareAttackersDecision): boolean =>
  d.attackingPlayer !== undefined || d.chosenBy !== undefined;

/** The answer to a declare attackers decision of the two stages, or null for an ordinary one (the agent attacks as it always does). */
export function chooseForcedAttack(view: GameView, d: DeclareAttackersDecision): Action | null {
  if (d.chosenBy !== undefined) return chooseChosenAttackTargets(view, d);
  if (d.attackingPlayer !== undefined) return chooseAttackersForPlayer(view, d);
  return null;
}
