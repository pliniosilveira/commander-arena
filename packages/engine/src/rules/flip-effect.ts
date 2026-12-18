/**
 * Flip (CR 710 Flip Cards, CR 110.5): "flip this creature" makes a permanent of a flip card flipped. It is the same object afterwards: only its status changes, so counters, attachments,
 * damage, tapped status, continuous effects and the controller stay as they were, and `derive` reads the alternative half's characteristics and abilities (`rules/flip.ts`, layer 1).
 * Flipping is one way (CR 710.4): the status is never taken away but by the permanent leaving the battlefield, which makes a new object (CR 400.7). It takes no timestamp (CR 613.7
 * names none for it). The coin flip of CR 705 is another action, `rules/coin-flip.ts`.
 */
import type { Effect } from '../ast/types';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { isFlipped } from './flip';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/** Runs a `flip` effect for the permanents its selector names right now. */
export function runFlip(
  state: GameState,
  _res: ResolutionContext,
  node: Extract<Effect, { kind: 'flip' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  // CR 608.2c: "you may flip ~. If you do, ..." reads whether a permanent was flipped (`performed`).
  let flipped = 0;
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = next.objects[id];
    // CR 110.5d: only a permanent has status; a permanent that left is another object (CR 400.7) and the old one is gone.
    if (obj?.zone !== 'battlefield') continue;
    // CR 710.4: a flipped permanent is not flipped again.
    if (isFlipped(obj)) continue;
    // CR 110.5c: the status is kept even where it means nothing (a copy of a card that is not a flip card), so it is set on any permanent told to flip.
    next = patchObject(next, id, { flipped: true });
    events.push({ kind: 'flipped', object: id });
    flipped += 1;
  }
  return { ...done(next, events), performed: flipped };
}
