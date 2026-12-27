/**
 * The answer to "attach any number of Auras and Equipment to it" (CR 701.3, 608.2d; Cass, Ardenn): all of them when the permanent is the agent's own or the player is an
 * opponent (what goes on an opponent is a curse), none otherwise, so the agent never hands its Equipment to an opponent's creature or puts a curse on itself.
 */
import type { Action, GameView, PendingDecision } from '@commander-arena/engine';

type AttachDecision = Extract<PendingDecision, { kind: 'choosePermanent' }>;

export function chooseAttachments(view: GameView, d: AttachDecision): Action {
  const helpful =
    d.subjectPlayer !== undefined
      ? d.subjectPlayer !== view.viewer
      : view.battlefield.find((o) => o.id === d.subject)?.controller === view.viewer;
  return { kind: 'choosePermanents', objects: helpful ? [...d.legal] : [] };
}
