/**
 * CasualAgent and Graft (CR 702.58a): "Whenever another creature enters, if this permanent has a +1/+1 counter on it, you may move a +1/+1 counter from this permanent onto that
 * creature." The question does not say which creature entered, but the view lists the battlefield in the order permanents entered it, so the newest creature other than the Graft
 * permanent is the one (when several enter together the last of them stands for the rest). A counter moves onto a creature of the agent's own, never onto an opponent's.
 */
import type { Action, ConfirmOptionalDecision, GameView } from '@commander-arena/engine';
import { findObject, isCreature } from './casual-view';

/** The answer to a Graft question, or null when the question is not that one. */
export function answerGraft(view: GameView, d: ConfirmOptionalDecision): Action | null {
  const trigger = findObject(view, d.source);
  const ability = trigger?.ability;
  if (
    ability?.kind !== 'triggered' ||
    ability.effect.kind !== 'may' ||
    ability.effect.effect.kind !== 'moveCounterFromThis' ||
    ability.effect.effect.to.kind !== 'triggerSubject'
  ) {
    return null;
  }
  const entered = [...view.battlefield]
    .reverse()
    .find((o) => isCreature(o) && o.id !== trigger?.abilitySource);
  return entered !== undefined && entered.controller === view.viewer
    ? { kind: 'acceptOptional' }
    : { kind: 'declineOptional' };
}
