import type { ScenarioGame } from '@commander-arena/engine/testing';

/** Passes priority and orders simultaneous triggers until the stack is empty or a choice needs a test's answer. */
export function settle(g: ScenarioGame): ScenarioGame {
  for (let i = 0; i < 40; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      g.act(d.seat).orderTriggers(...d.triggers.map((_, index) => index));
      continue;
    }
    if (d?.kind === 'priority' && g.state.stack.length > 0) {
      g.passAll();
      continue;
    }
    break;
  }
  return g;
}
