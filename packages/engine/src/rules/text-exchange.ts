/**
 * Runs `exchangeTextBoxes` (CR 612.5, 613.1c, 611.2b; Exchange of Words): the two permanents the selector names swap their printed abilities, for as long as the permanent with the ability
 * remains on the battlefield. The exchange is made whole or not at all (CR 701.12a): both must be permanents on the battlefield as it resolves. Each side gets a layer 3 effect
 * (`exchangeText`, read by `rules/text-change.ts`) with its own timestamp (CR 613.7b).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runExchangeTextBoxes(
  state: GameState,
  node: Extract<Effect, { kind: 'exchangeTextBoxes' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const named = resolveObjects(state, node.objects, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  const source = ctx.source === null ? undefined : state.objects[ctx.source];
  const [first, second, ...more] = named;
  if (
    first === undefined ||
    second === undefined ||
    more.length > 0 ||
    first === second ||
    source === undefined ||
    source.zone !== 'battlefield'
  ) {
    return done(state);
  }
  const [stampA, stampedA] = allocateTimestamp(state);
  const [stampB, stampedB] = allocateTimestamp(stampedA);
  const make = (id: typeof first, other: typeof first, timestamp: number): ContinuousEffect => ({
    id: `ce${timestamp}`,
    timestamp,
    objects: [id],
    until: { kind: 'whileOnBattlefield', source: source.id },
    change: { kind: 'exchangeText', with: other },
  });
  return done({
    ...stampedB,
    continuousEffects: [
      ...stampedB.continuousEffects,
      make(first, second, stampA),
      make(second, first, stampB),
    ],
  });
}
