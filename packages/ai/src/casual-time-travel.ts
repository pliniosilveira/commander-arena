/**
 * Time travel (CR 701.56a) and the suspended card time counters come off (CR 702.62b): a `choosePermanent` of purpose `timeTravelRemove`, `timeTravelAdd` or
 * `suspendedRemove`. The casual rule: a suspended card loses a counter (it is cast sooner), every permanent of the agent gains one (vanishing lasts longer, and time counters
 * are what "for each time counter" counts). Removing from a suspended card picks the first listed, so the answer is deterministic.
 */
import type { Action, ChoosePermanentDecision, GameView } from '@commander-arena/engine';

export function chooseTimeTravel(view: GameView, d: ChoosePermanentDecision): Action {
  if (d.purpose === 'suspendedRemove') {
    return { kind: 'choosePermanents', objects: d.legal.slice(0, 1) };
  }
  const exiled = new Set(view.exile.map((o) => o.id));
  const suspended = d.purpose === 'timeTravelRemove';
  return {
    kind: 'choosePermanents',
    objects: d.legal.filter((id) => exiled.has(id) === suspended),
  };
}

export function isTimeTravel(d: ChoosePermanentDecision): boolean {
  return (
    d.purpose === 'timeTravelRemove' ||
    d.purpose === 'timeTravelAdd' ||
    d.purpose === 'suspendedRemove'
  );
}
