/** Lowering of Library of Leng's "If an effect causes you to discard a card, ... you may put it on top of your library instead" (CR 614.1a, 701.9): the engine's static `discardToLibraryTop`. */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

export const isDiscardToLibraryTop = (effect: IrStaticEffect): boolean =>
  effect.kind === 'discardToLibraryTop';

function failed(node: Static, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** The statement is the one whole sentence: one effect, no condition or second part. */
export function lowerDiscardToLibraryTop(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  if (
    statement.effects.length !== 1 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:discardToLibraryTop']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'discardToLibraryTop' } }],
    rule: ability.rule,
  };
}
