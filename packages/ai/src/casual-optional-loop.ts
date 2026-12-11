/**
 * A loop of triggered abilities that goes on only because a player keeps answering "yes" to a "you may" (seen in a precon game: Blowfly
 * Infestation's "Whenever a creature dies, if it had a -1/-1 counter on it, put a -1/-1 counter on target creature" against Flourishing
 * Defenses' "Whenever a -1/-1 counter is put on a creature, you may create a 1/1 green Elf Warrior creature token": each new 1/1 gets the
 * counter, dies and makes the next one). The rules do not end such a loop: only a loop of mandatory actions is a draw (CR 104.4b, 732.4),
 * and the player who makes the optional choice is the one who ends it (CR 732.5: nobody is forced to end it with anything else). The
 * engine does not detect loops (docs/RULES_COVERAGE.md, 104.4b), so an agent that accepted every time played until the action cap.
 *
 * The agents stop: in one turn, an agent accepts a plain "you may" of the triggered abilities of one source at most
 * `OPTIONAL_TRIGGERS_PER_TURN` times, then declines it for the rest of that turn. A player who shortcuts a loop names how many times it
 * repeats (CR 732.2a); this is that number, chosen far above what a turn of normal play asks of one permanent.
 */
import type { Action, ConfirmOptionalDecision, GameView } from '@commander-arena/engine';
import { findObject } from './casual-view';

/** How many triggers of one source a plain "you may" is accepted for in one turn. */
export const OPTIONAL_TRIGGERS_PER_TURN = 20;

/**
 * The answer to a "you may" after the loop guard: `answer` when it declines, when the question is not a plain optional effect of a
 * triggered ability (a cost to pay, a reveal, a cast, a keyword's question have their own purpose or cost), or when the source's triggers
 * were accepted fewer than `OPTIONAL_TRIGGERS_PER_TURN` times this turn; a decline otherwise. An acceptance is recorded in `seen`, once
 * for each trigger (each is an object of its own on the stack, CR 603.3), so a question asked again about the same trigger counts once.
 */
export function guardOptionalTrigger(
  view: GameView,
  d: ConfirmOptionalDecision,
  answer: Action,
  seen: Set<string>,
): Action {
  if (answer.kind !== 'acceptOptional') return answer;
  if (
    d.purpose !== undefined ||
    d.cost !== undefined ||
    d.reveal !== undefined ||
    d.mayTapForRad !== undefined
  )
    return answer;
  const origin = findObject(view, d.source)?.abilitySource;
  if (origin === undefined) return answer;
  const prefix = `optional:${view.turn}:${origin}:`;
  const key = `${prefix}${d.source}`;
  if (seen.has(key)) return answer;
  let accepted = 0;
  for (const k of seen) if (k.startsWith(prefix)) accepted += 1;
  if (accepted >= OPTIONAL_TRIGGERS_PER_TURN) return { kind: 'declineOptional' };
  seen.add(key);
  return answer;
}
