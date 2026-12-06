/**
 * The declare blockers decision of another player's creatures (CR 509.1a; Berserker's Frenzy: "You choose which creatures block this turn and how those creatures block"): the agent that
 * is asked is the one who chose the spell, not the defender, so the blocks are chosen to hurt the defender, not to help it. `DeclareBlockersDecision.defender` is set exactly then.
 * Every agent answers it the same way: among the declarations the engine lists as legal (the required blocks of CR 509.1c when there are any, otherwise no block or one block), the one
 * that costs the defender the most: a blocker lost for nothing counts for the chooser, an attacker of the chooser that dies counts against it, one of another player's counts for it.
 */
import {
  type Action,
  type DeclareBlockersDecision,
  type GameView,
  legalActionsForDecision,
  type ObjectView,
} from '@commander-arena/engine';
import { hasKeyword, manaValueOf, powerOf, toughnessOf } from './casual-view';

/** Whether `source` destroys `target` in combat, as far as power, toughness, deathtouch and indestructible say (CR 702.2, 702.12). */
function destroys(source: ObjectView, target: ObjectView): boolean {
  if (hasKeyword(target, 'indestructible') || powerOf(source) <= 0) return false;
  return hasKeyword(source, 'deathtouch') || powerOf(source) >= toughnessOf(target);
}

/** What one block is worth to the player who chooses it. */
function blockValue(view: GameView, blocker: ObjectView, attacker: ObjectView): number {
  const lost = destroys(attacker, blocker) ? manaValueOf(blocker) + 1 : 0;
  const won = destroys(blocker, attacker) ? manaValueOf(attacker) + 1 : 0;
  return lost - (attacker.controller === view.viewer ? won : -won);
}

/** The declaration of the opponent's blockers that is best for `view.viewer`, one the engine lists as legal. */
export function chooseBlocksForDefender(view: GameView, d: DeclareBlockersDecision): Action {
  const declarations = legalActionsForDecision(d).filter(
    (a): a is Extract<Action, { kind: 'declareBlockers' }> => a.kind === 'declareBlockers',
  );
  const find = (id: string): ObjectView | undefined => view.battlefield.find((o) => o.id === id);
  let best: Action | undefined;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const action of declarations) {
    let value = 0;
    for (const { blocker, attacker } of action.blocks) {
      const b = find(blocker);
      const a = find(attacker);
      if (b !== undefined && a !== undefined) value += blockValue(view, b, a);
    }
    if (value > bestValue) {
      best = action;
      bestValue = value;
    }
  }
  return best ?? { kind: 'declareBlockers', blocks: [] };
}
