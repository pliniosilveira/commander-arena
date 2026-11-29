/**
 * Dividing combat damage for the agents (CR 510.1): the usual division, lethal damage to each blocker in order, except where an effect lets the creature assign its damage as though it
 * weren't blocked (`DamageChoice.asUnblocked`, Ruxa, Patient Professor; CR 510.1b, 510.1c). Then the creature goes for what it attacks unless its damage kills every one of its blockers.
 */
import { type DamageAssignment, type DamageChoice, defaultDivision } from '@commander-arena/engine';

/** The assignments for every choice of a decision. */
export function divideDamage(choices: readonly DamageChoice[]): DamageAssignment[] {
  return choices.flatMap((choice) => {
    const target = choice.asUnblocked;
    if (target === undefined) return defaultDivision([choice]);
    const needed = choice.blockers.reduce((sum, b) => sum + b.lethal, 0);
    // Every blocker dies: keep the usual division. Otherwise the damage is better spent on what the creature attacks.
    if (choice.blockers.length > 0 && choice.power >= needed) return defaultDivision([choice]);
    return [{ source: choice.source, to: target, amount: choice.power }];
  });
}
