/**
 * "Reveal the player you chose: Exile target creature that's attacking you if it's controlled by the chosen player. Activate only once." (Stalking Leonin, CR 701.20a, 602.2b, 608.2b). The
 * player the agent chose secretly is in the view of the permanent it controls (`ObjectView.secretChoice`: the other seats' views have no such field). The ability is used when a creature of that
 * player is attacking the agent, as a player (an attacker of another player, or one that attacks a planeswalker, would waste the one use), once attackers are declared and before damage is
 * dealt; the target is that creature (the one that hits hardest when there are several). Used by both agents: the heuristic agent hands the decision to the same rule.
 */
import type {
  Action,
  ActivatedAbility,
  GameView,
  ObjectView,
  PriorityDecision,
  PriorityOption,
  TargetsDecision,
} from '@commander-arena/engine';
import { findObject, powerOf } from './casual-view';

type ActivateOption = Extract<PriorityOption, { kind: 'activate' }>;

/** The steps after attackers are declared and before combat damage, where the exile still keeps the damage off. */
const STEPS = new Set(['declareAttackers', 'declareBlockers']);

/** Whether the ability is the one that reveals the player its permanent chose. */
export const revealsChosenPlayer = (ability: ActivatedAbility): boolean =>
  ability.cost.some((c) => c.kind === 'revealChosenPlayer');

/** The creatures attacking the agent as a player that the player the permanent chose controls, the strongest first. */
export function attackersOfChosenPlayer(view: GameView, source: ObjectView): ObjectView[] {
  const choice = source.secretChoice;
  const combat = view.combat;
  if (choice === undefined || choice.revealed || combat === null) return [];
  return combat.attackers
    .filter((a) => a.target.kind === 'player' && a.target.seat === view.viewer)
    .flatMap((a) => {
      const obj = findObject(view, a.object);
      return obj !== undefined && obj.controller === choice.player ? [obj] : [];
    })
    .sort((a, b) => powerOf(b) - powerOf(a) || (a.id < b.id ? -1 : 1));
}

/** The activation that reveals a chosen player and exiles an attacker of theirs, or null when there is none worth making now. */
export function chooseSecretReveal(
  view: GameView,
  d: PriorityDecision,
): Extract<Action, { kind: 'activate' }> | null {
  if (view.activeSeat === view.viewer || !STEPS.has(view.step)) return null;
  for (const o of d.options) {
    if (o.kind !== 'activate') continue;
    const option: ActivateOption = o;
    const obj = findObject(view, option.object);
    const ability = obj?.activated?.find((a) => a.abilityIndex === option.abilityIndex)?.ability;
    if (
      obj === undefined ||
      ability === undefined ||
      obj.controller !== view.viewer ||
      !revealsChosenPlayer(ability) ||
      attackersOfChosenPlayer(view, obj).length === 0
    ) {
      continue;
    }
    return { kind: 'activate', object: option.object, abilityIndex: option.abilityIndex };
  }
  return null;
}

/** The target of the reveal ability being activated: the strongest attacker of the chosen player, or null when `d` is not that ability's. */
export function chooseSecretRevealTarget(
  view: GameView,
  d: TargetsDecision,
): Extract<Action, { kind: 'chooseTargets' }> | null {
  const source = findObject(view, d.source);
  if (source === undefined || source.secretChoice === undefined) return null;
  const [spec] = d.specs;
  if (d.specs.length !== 1 || spec === undefined) return null;
  const mine = attackersOfChosenPlayer(view, source);
  for (const attacker of mine) {
    const target = spec.legal.find((t) => t.kind === 'object' && t.id === attacker.id);
    if (target !== undefined) return { kind: 'chooseTargets', targets: [target] };
  }
  return null;
}
