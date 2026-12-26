/**
 * CasualAgent and the change of a target (D-181, CR 115.7a): the new target the agent chooses when its "change the target of target spell or ability
 * with a single target" resolves. The engine lists the legal targets other than the current one, so any answer is legal; the choice is which side
 * takes the effect. A harmful spell or ability goes to a thing of the opponent's (the ordinary order of the agent's targets: the opponent first, its
 * best creature before its other permanents), and a helpful one (a pump, a keyword gain) to one of the agent's own, whoever cast it.
 */
import type { Action, ChosenTarget, GameView, TargetsDecision } from '@commander-arena/engine';
import { isHelpfulSpell } from './casual-helpful';
import { findObject } from './casual-view';

/** The player who has the target: the player itself, or the controller of the permanent. */
function sideOf(view: GameView, target: ChosenTarget): number | undefined {
  return target.kind === 'player' ? target.seat : findObject(view, target.id)?.controller;
}

/**
 * The answer to the question of a change of target, or null when the decision is not one (or the ordinary choice of targets is the answer: a
 * harmful spell).
 */
export function chooseNewTarget(view: GameView, d: TargetsDecision): Action | null {
  if (d.forChange !== true) return null;
  const subject = d.subject === undefined ? undefined : findObject(view, d.subject);
  if (subject === undefined || !isHelpfulSpell(subject)) return null;
  const [slot] = d.specs;
  // "Change a target of ... to ~" (CR 115.7b): the list is the targets that can be changed, not the new targets: the ordinary choice answers it.
  if (slot?.specId === 'changeFrom') return null;
  const own = slot?.legal.find((t) => sideOf(view, t) === view.viewer);
  return own === undefined ? null : { kind: 'chooseTargets', targets: [own] };
}

const sameTargetOf = (a: ChosenTarget, b: ChosenTarget): boolean =>
  a.kind === 'player'
    ? b.kind === 'player' && a.seat === b.seat
    : b.kind === 'object' && b.id === a.id;

/**
 * The answer to the question of new targets for a spell or ability on the stack (CR 115.7d, Boltbender; `forCopy` with `subject`), or null when the decision is not one. The agent
 * leaves every target as it is, except that, for a spell or ability of another player (or one it gained from another player), it moves what is aimed at itself to a legal target of another player (a harmful one), or what
 * is aimed at another player to itself (a helpful one). A slot with a condition among its targets (they must differ, share a controller...) is left as it is: keeping the targets is
 * always an answer the engine accepts.
 */
export function chooseNewTargets(view: GameView, d: TargetsDecision): Action | null {
  if (d.forCopy !== true || d.subject === undefined) return null;
  const subject = findObject(view, d.subject);
  const current = d.current ?? [];
  // A spell the agent controls keeps its targets, unless another player cast it (its owner is not the agent): a spell it gained by an exchange of control (Sudden Substitution,
  // CR 701.12b) is aimed as the agent aims any spell of an opponent's, at the opponent's side (a harmful one) or its own (a helpful one).
  const gained =
    subject !== undefined &&
    subject.owner !== view.viewer &&
    subject.ability === undefined &&
    subject.abilitySource === undefined;
  if (subject === undefined || (subject.controller === view.viewer && !gained)) {
    return { kind: 'chooseTargets', targets: [...current] };
  }
  const helpful = isHelpfulSpell(subject);
  const targets: ChosenTarget[] = [];
  for (const spec of d.specs) {
    const own = current.filter((t) => t.specId === spec.specId);
    const free =
      spec.differentFrom === undefined &&
      spec.differentFromAll === undefined &&
      spec.sameControllerAs === undefined &&
      spec.ownedBy === undefined &&
      spec.onePerGroup !== true &&
      spec.differentManaValues !== true &&
      spec.totalPowerAtMost === undefined &&
      spec.totalManaValueAtMost === undefined &&
      spec.equalToughness !== true &&
      spec.shareCreatureType !== true;
    if (!free) {
      targets.push(...own);
      continue;
    }
    const chosen: ChosenTarget[] = [];
    for (const t of own) {
      const mine = sideOf(view, t) === view.viewer;
      const better =
        mine === helpful
          ? undefined
          : spec.legal.find(
              (l) =>
                (sideOf(view, l) === view.viewer) === helpful &&
                !chosen.some((c) => sameTargetOf(c, l)) &&
                !own.some((c) => sameTargetOf(c, l)),
            );
      chosen.push(better === undefined ? t : { ...better, specId: spec.specId });
    }
    targets.push(...chosen);
  }
  return { kind: 'chooseTargets', targets };
}
