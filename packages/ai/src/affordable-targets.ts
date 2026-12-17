/**
 * Targets the spell or ability can be cast with (CR 601.2c, 601.2h, 601.3d, `TargetsDecision.affordable`): some choices of targets make it cost more than the agent has ("costs {2} less to
 * cast if it targets a Dinosaur you control") or do not let it be cast now ("as though it had flash if it targets a commander"), and the engine refuses those. The agents choose by
 * value alone; their answer is changed here only when it is refused for that, by as few targets as it takes.
 */
import {
  type Action,
  type ChosenTarget,
  legalActionsForDecision,
  type TargetsDecision,
  targetAnswerError,
  targetsRefusal,
} from '@commander-arena/engine';

const same = (a: ChosenTarget, b: ChosenTarget): boolean =>
  a.kind === 'object'
    ? b.kind === 'object' && a.id === b.id
    : b.kind === 'player' && a.seat === b.seat;

/** How many of the targets `wanted` are in `targets`, each for the same slot. */
const kept = (wanted: readonly ChosenTarget[], targets: readonly ChosenTarget[]): number =>
  wanted.filter((w) => targets.some((t) => t.specId === w.specId && same(t, w))).length;

/** The answer itself when the spell can be cast with it; else the legal answer that keeps the most of its targets, or a cancel when there is none. */
export function affordableAnswer(d: TargetsDecision, action: Action): Action {
  if (action.kind !== 'chooseTargets' || targetsRefusal(d, action.targets) === null) return action;
  let best: { readonly action: Action; readonly score: number } | null = null;
  for (const option of legalActionsForDecision(d)) {
    if (option.kind !== 'chooseTargets' || targetAnswerError(d, option.targets) !== null) continue;
    const score = kept(action.targets, option.targets);
    if (best === null || score > best.score) best = { action: option, score };
  }
  return best?.action ?? { kind: 'cancel' };
}
