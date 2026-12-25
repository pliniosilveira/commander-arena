/**
 * Whether a creature survives an attack, as the HeuristicAgent's attack rules read it (`heuristic-attacks.ts`).
 *
 * A creature SURVIVES an attack when the opponent cannot kill it with the blockers they could put in
 * front of it. The blockers are the untapped creatures of the opponent that `couldBlock` allows
 * (flying and reach, fear, intimidate, shadow, landwalk and "can't block" are read from the view).
 * One blocker kills the attacker when its damage (twice its power with double strike) reaches the
 * attacker's remaining toughness, or it has deathtouch and any power; indestructible attackers
 * cannot be killed by damage. First strike (CR 702.7): if the attacker strikes first and the blocker
 * does not, and the attacker's power would kill that blocker, the blocker deals no damage. An
 * attacker with menace (CR 702.111b) needs two blockers, so it is judged against each pair of
 * potential blockers: together they kill it by their summed damage or if either has deathtouch.
 * Larger gang blocks of creatures that could not kill the attacker alone are NOT assumed. An even
 * trade is not survival, so a creature that a blocker would kill is held back, whatever it would
 * kill in return.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { couldBlock } from './casual-evasion';
import { hasKeyword, isCreature, powerOf, toughnessOf } from './casual-view';

const strikesFirst = (o: ObjectView): boolean =>
  hasKeyword(o, 'firstStrike') || hasKeyword(o, 'doubleStrike');

/** Damage `o` deals to what it fights over a whole combat: double strike deals its power twice. */
const dealt = (o: ObjectView): number => powerOf(o) * (hasKeyword(o, 'doubleStrike') ? 2 : 1);

const remaining = (o: ObjectView): number => toughnessOf(o) - o.damage;

/** Whether `dmg` damage from `source` destroys `target` (CR 702.2 deathtouch, 702.12 indestructible). */
function lethalTo(source: ObjectView, dmg: number, target: ObjectView): boolean {
  if (hasKeyword(target, 'indestructible') || dmg <= 0) return false;
  return hasKeyword(source, 'deathtouch') || dmg >= remaining(target);
}

/** The untapped creatures of the opponent that could block `attacker`. */
export function potentialBlockers(view: GameView, attacker: ObjectView): ObjectView[] {
  return view.battlefield.filter(
    (o) =>
      o.controller !== view.viewer && isCreature(o) && !o.tapped && couldBlock(view, attacker, o),
  );
}

/** One blocker kills the attacker (first strike taken into account). */
function blockerKills(blocker: ObjectView, attacker: ObjectView): boolean {
  if (!lethalTo(blocker, dealt(blocker), attacker)) return false;
  if (
    strikesFirst(attacker) &&
    !strikesFirst(blocker) &&
    lethalTo(attacker, powerOf(attacker), blocker)
  ) {
    return false;
  }
  return true;
}

/** Two blockers (menace) kill the attacker together, by summed damage or by a deathtouch blocker. */
function pairKills(a: ObjectView, b: ObjectView, attacker: ObjectView): boolean {
  if (hasKeyword(attacker, 'indestructible')) return false;
  const deathtouch =
    (hasKeyword(a, 'deathtouch') && dealt(a) > 0) || (hasKeyword(b, 'deathtouch') && dealt(b) > 0);
  if (!deathtouch && dealt(a) + dealt(b) < remaining(attacker)) return false;
  // The attacker strikes first and can kill both blockers before they deal damage.
  if (
    strikesFirst(attacker) &&
    !strikesFirst(a) &&
    !strikesFirst(b) &&
    !hasKeyword(a, 'indestructible') &&
    !hasKeyword(b, 'indestructible') &&
    (hasKeyword(attacker, 'deathtouch')
      ? powerOf(attacker) >= 2
      : powerOf(attacker) >= remaining(a) + remaining(b))
  ) {
    return false;
  }
  return true;
}

/** The creature survives an attack: the opponent has no block that kills it (see the module comment). */
export function survivesAttack(view: GameView, attacker: ObjectView): boolean {
  if (hasKeyword(attacker, 'indestructible')) return true;
  const blockers = potentialBlockers(view, attacker);
  if (hasKeyword(attacker, 'menace')) {
    for (let i = 0; i < blockers.length; i += 1) {
      for (let j = i + 1; j < blockers.length; j += 1) {
        const [x, y] = [blockers[i], blockers[j]];
        if (x !== undefined && y !== undefined && pairKills(x, y, attacker)) return false;
      }
    }
    return true;
  }
  return !blockers.some((b) => blockerKills(b, attacker));
}
