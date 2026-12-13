// Shared by the soulshift and modular scenario tests: answers whatever the engine asks about a
// triggered ability that has a target and a "may" (in the order the engine asks it) until the
// stack is empty again.
import type { ScenarioGame } from '../src/testing/index';

export interface Answers {
  /** The card chosen when a target is asked for; none: the engine is not expected to ask. */
  readonly target?: string;
  /** Whether to accept each "you may" question. */
  readonly accept: boolean;
}

export function settle(g: ScenarioGame, answers: Answers): void {
  for (let i = 0; i < 20; i += 1) {
    const d = g.state.pending;
    if (d === null || d === undefined) return;
    if (d.kind === 'orderTriggers') {
      g.choose(d.seat, { kind: 'orderTriggers', order: d.triggers.map((_, n) => n) } as never);
    } else if (d.kind === 'targets') {
      if (answers.target === undefined) throw new Error('the engine asked for a target');
      g.choose(d.seat, {
        kind: 'chooseTargets',
        targets: [{ kind: 'object', id: g.id(answers.target), specId: 't1' }],
      });
    } else if (d.kind === 'confirmOptional') {
      if (answers.accept) g.act(d.seat).accept();
      else g.act(d.seat).decline();
    } else if (d.kind === 'priority' && g.state.stack.length > 0) {
      g.choose(d.seat, { kind: 'pass' });
    } else {
      return;
    }
  }
  throw new Error('the triggers did not settle');
}
