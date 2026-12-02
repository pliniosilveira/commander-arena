/**
 * When a plan is asked of the strongest model (the `escalation` role; Claude Opus by default, issue 624). The
 * rule is small on purpose and kept in this one file, so that it can be tuned once real games show whether the
 * stronger model helps:
 *
 * 1. The planner's plans failed `ESCALATE_AFTER_FAILURES` times in a row: refused by the check of
 *    `plan-schema.ts`, or a step that matched no legal action. A plan step executed resets the count.
 * 2. A lethal decision is on the table, by the summary's numbers (`lethalOnBoard`): the total power of the
 *    seat's creatures that can attack now is at least an opponent's life, or the total power of an opponent's
 *    creatures is at least the seat's life. Blockers, tricks and evasion are ignored: the numbers only say that
 *    the turn may decide the game, which is when a stronger plan is worth its price.
 */
import type { GameView } from '@commander-arena/engine';

export const ESCALATE_AFTER_FAILURES = 2;

function power(o: GameView['battlefield'][number]): number {
  return o.types.includes('creature') ? Math.max(0, o.power ?? 0) : 0;
}

/** Why the board may be lethal this turn, or null. */
export function lethalOnBoard(view: GameView): string | null {
  const me = view.viewer;
  const mine = view.seats.find((s) => s.id === me);
  if (mine === undefined) return null;
  const ready = view.battlefield
    .filter((o) => o.controller === me && !o.tapped && !o.summoningSick)
    .reduce((sum, o) => sum + power(o), 0);
  for (const s of view.seats) {
    if (s.id === me || s.hasLost) continue;
    if (ready > 0 && ready >= s.life) {
      return `your creatures that can attack have ${ready} power and seat ${s.id} has ${s.life} life`;
    }
    const theirs = view.battlefield
      .filter((o) => o.controller === s.id)
      .reduce((sum, o) => sum + power(o), 0);
    if (theirs > 0 && theirs >= mine.life) {
      return `seat ${s.id}'s creatures have ${theirs} power and you have ${mine.life} life`;
    }
  }
  return null;
}

/** Why the next plan goes to the escalation model, or null for the planner. */
export function escalationFor(failuresInARow: number, view: GameView): string | null {
  if (failuresInARow >= ESCALATE_AFTER_FAILURES) {
    return `the last ${failuresInARow} plans could not be used`;
  }
  const lethal = lethalOnBoard(view);
  return lethal === null ? null : `lethal may be on the table: ${lethal}`;
}
