/**
 * The creature a bolster puts its counters on (a `choosePermanent` with `purpose: 'bolster'`, CR 701.39a): "Choose a creature you control with the least toughness or tied
 * for least toughness", asked only with a tie; `legal` is every creature tied. The counters help the creature that hits hardest, so the casual rule is the one with the most
 * power, the first of the list when they tie, so the answer is deterministic. The heuristic agent delegates to it. The answer is always a member of `legal`, or empty when
 * `legal` is. Also the answer to each counter of "distribute ... counters among any number of creatures you control" (`purpose: 'distributeCounters'`, CR 608.2d): `legal` is the
 * creatures that can take another, and the strongest takes it.
 */
import type { Action, ChoosePermanentDecision, GameView } from '@commander-arena/engine';
import { findObject, powerOf } from './casual-view';

export function chooseBolsterCreature(view: GameView, d: ChoosePermanentDecision): Action {
  let top: ChoosePermanentDecision['legal'][number] | undefined;
  let topPower = Number.NEGATIVE_INFINITY;
  for (const id of d.legal) {
    const o = findObject(view, id);
    if (o === undefined) continue;
    const power = powerOf(o);
    if (power > topPower) {
      top = id;
      topPower = power;
    }
  }
  const chosen = top ?? d.legal[0];
  return { kind: 'choosePermanents', objects: chosen === undefined ? [] : [chosen] };
}
