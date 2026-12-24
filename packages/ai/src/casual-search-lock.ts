/**
 * Paying to ignore "players can't search libraries" (CR 116.2d, Leonin Arbiter): the agent pays only while a spell or ability of its own that searches is on the stack, the one
 * moment the {2} is certainly of use (a search that resolves unpaid finds nothing). The engine offers the action only when the mana can be paid. No randomness.
 */
import type { Action, GameView, ObjectView, PriorityDecision } from '@commander-arena/engine';

const searches = (o: ObjectView): boolean =>
  o.ability === undefined
    ? /\bsearch(?:es)? (?:your|their|a|its|that|target)[^.]*\blibrar/i.test(o.oracleText)
    : JSON.stringify(o.ability).includes('"kind":"search"');

/** `ignoreSearchLock` when the agent should pay now, or null. */
export function chooseIgnoreSearchLock(view: GameView, d: PriorityDecision): Action | null {
  const option = d.options.find((o) => o.kind === 'ignoreSearchLock');
  if (option?.kind !== 'ignoreSearchLock') return null;
  const mine = view.stack.some((o) => o.controller === view.viewer && searches(o));
  return mine ? { kind: 'ignoreSearchLock', object: option.object } : null;
}
