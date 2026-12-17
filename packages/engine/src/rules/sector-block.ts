/**
 * Runs `blockSameSector` (Space Beleren, +1): one continuous effect until end of turn that `rules/combat-legality.ts` reads where a block is checked. It names no object, so it is
 * kept on the source of the ability; a source that has left the battlefield by then still sets it (the ability resolves on its own).
 */
import { allocateTimestamp } from '../state/ops';
import type { GameState } from '../state/types';
import type { SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runBlockSameSector(state: GameState, ctx: SelectContext): StepOutcome {
  const [stamp, stamped] = allocateTimestamp(state);
  return done({
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${stamp}`,
        timestamp: stamp,
        objects: ctx.source === null ? [] : [ctx.source],
        until: 'endOfTurn',
        change: { kind: 'blockSameSector' },
      },
    ],
  });
}
