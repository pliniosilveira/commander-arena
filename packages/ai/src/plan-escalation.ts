/**
 * When a plan is asked of the strongest model (the `escalation` role; Claude Opus by default, issue 624). The
 * rule is small on purpose and kept in this one file, so that it can be tuned once real games show whether the
 * stronger model helps:
 *
 * 1. The planner's plans failed `ESCALATE_AFTER_FAILURES` times in a row: refused by the check of
 *    `plan-schema.ts`, or a step that matched no legal action. A plan step executed resets the count.
 * 2. An attack wins the game (`plan-win.ts`): the request names it.
 * 3. Lethal is really in range, by the summary's numbers (`lethalOnBoard`). The first version ("some side's total
 *    power reaches some player's life") fired for nine plans in a row in the owner's three-player endgame, where
 *    life totals were low but nobody could finish anybody. Now:
 *    - the seat can deal lethal to an opponent this turn: its creatures that can attack (untapped, not summoning
 *      sick), less the biggest ones that opponent's untapped creatures could block one each, plus the damage of the
 *      direct-damage spells in its hand it can pay for together ("deals N damage to any target / target player /
 *      each opponent"), reach that opponent's life; or
 *    - the seat faces lethal before its next turn: the opponents' creatures (all of them, since they untap), less
 *      the biggest ones its untapped creatures could block one each, reach its life.
 *    Evasion, tricks, trample and first strike are ignored: the numbers say only that the turn may decide the game.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { canPayAll, ownUnits, type Unit } from './heuristic-mana';
import { winText } from './plan-win';

export const ESCALATE_AFTER_FAILURES = 2;

const isCreature = (o: ObjectView) => o.types.includes('creature');
const powerOf = (o: ObjectView) => Math.max(0, o.power ?? 0);

/** The total power of `attackers` after `blockers` stop the biggest of them, one each. */
function unblocked(attackers: readonly ObjectView[], blockers: number): number {
  return [...attackers]
    .map(powerOf)
    .sort((a, b) => b - a)
    .slice(blockers)
    .reduce((sum, p) => sum + p, 0);
}

const BURN = /deals (\d+) damage to (?:any target|target player|target opponent|each opponent)/i;

/** The damage of the direct-damage spells in the seat's hand it can pay for together, the biggest first. */
export function burnInHand(view: GameView): number {
  const seat = view.seats.find((s) => s.id === view.viewer);
  const mana: Unit[] = [...ownUnits(view), ...(seat?.manaPool ?? []).map((m): Unit => [m.color])];
  const spells = (seat?.hand ?? [])
    .map((card) => ({ card, damage: Number(BURN.exec(card.oracleText)?.[1] ?? 0) }))
    .filter((x) => x.damage > 0)
    .sort((a, b) => b.damage - a.damage);
  const costs: (readonly string[])[] = [];
  let damage = 0;
  for (const { card, damage: d } of spells) {
    const cost = card.castCost ?? card.manaCost ?? [];
    if (!canPayAll([...costs, cost], mana)) continue;
    costs.push(cost);
    damage += d;
  }
  return damage;
}

/** Why lethal is in range this turn, by the summary's numbers (see the module comment), or null. */
export function lethalOnBoard(view: GameView): string | null {
  const me = view.viewer;
  const mine = view.seats.find((s) => s.id === me);
  if (mine === undefined) return null;
  const myCreatures = view.battlefield.filter((o) => o.controller === me && isCreature(o));
  const ready = myCreatures.filter((o) => !o.tapped && !o.summoningSick);
  const burn = burnInHand(view);
  const opponents = view.seats.filter((s) => s.id !== me && !s.hasLost);
  for (const s of opponents) {
    const theirBlockers = view.battlefield.filter(
      (o) => o.controller === s.id && isCreature(o) && !o.tapped,
    ).length;
    const damage = unblocked(ready, theirBlockers) + burn;
    if (damage > 0 && damage >= s.life) {
      return `you can deal ${damage} to seat ${s.id}, who has ${s.life} life`;
    }
  }
  const incoming = incomingDamage(view);
  if (incoming > 0 && incoming >= mine.life) {
    return `the opponents' creatures can deal ${incoming} to you before your turn and you have ${mine.life} life`;
  }
  return null;
}

/** The damage the opponents' creatures can deal the seat before its next turn, past its untapped blockers. */
export function incomingDamage(view: GameView): number {
  const me = view.viewer;
  const opponents = new Set(view.seats.filter((s) => s.id !== me && !s.hasLost).map((s) => s.id));
  const theirs = view.battlefield.filter((o) => opponents.has(o.controller) && isCreature(o));
  const myBlockers = view.battlefield.filter(
    (o) => o.controller === me && isCreature(o) && !o.tapped,
  ).length;
  return unblocked(theirs, myBlockers);
}

/** True when the seat faces lethal before its next turn (the second half of `lethalOnBoard`). */
export function facesLethal(view: GameView): boolean {
  const life = view.seats.find((s) => s.id === view.viewer)?.life ?? 0;
  const incoming = incomingDamage(view);
  return incoming > 0 && incoming >= life;
}

/** Why the next plan goes to the escalation model, or null for the planner. */
export function escalationFor(failuresInARow: number, view: GameView): string | null {
  if (failuresInARow >= ESCALATE_AFTER_FAILURES) {
    return `the last ${failuresInARow} plans could not be used`;
  }
  // A winning split (`plan-win.ts`) is said first and in full: it names the attack.
  const win = winText(view);
  if (win !== null) return win;
  const lethal = lethalOnBoard(view);
  return lethal === null ? null : `lethal may be on the table: ${lethal}`;
}
