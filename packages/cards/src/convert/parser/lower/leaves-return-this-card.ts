/**
 * Lowering of "When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control." (Lucius the Eternal, issue 163; CR 603.7, 603.7c,
 * 603.6c, 400.7, 110.2): the engine's `delayedLeaves` about the one target of the ability, returning the card the exile before it moved (`moved`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import type { Lowering } from './types';

const NEEDS: readonly FeatureRef[] = [
  'effect:delayedLeaves',
  'effect:moveToZone',
  'selector:target',
  'selector:moved',
];

/**
 * Read only right after "exile it" of the card the permanent with the ability became (a "dies" trigger of `~`, `thisCard`), with the one target of the ability chosen by a sentence
 * before it (a permanent on the battlefield): "that creature" is that target and "this card" is what the exile moved. Anywhere else it is refused, never guessed.
 */
const LEAVES_RETURN_THIS_CARD: Lowering<IrClause, Effects> = {
  head: 'thatCreatureLeavesReturnThisCard',
  id: 'lower.that-creature-leaves-return-this-card',
  needs: NEEDS,
  lower(clause, ctx) {
    const [target, ...others] = ctx.targets;
    if (
      !ctx.selfGone ||
      !ctx.exiledThisCard ||
      ctx.lastEffectKind !== 'exile' ||
      target === undefined ||
      others.length > 0 ||
      target.what.kind !== 'object' ||
      target.what.filter.zone !== 'battlefield' ||
      target.min !== undefined ||
      target.max !== undefined
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(NEEDS);
    if (blocked.length > 0) return failure(clause, blocked);
    const effect: Effect = {
      kind: 'delayedLeaves',
      objects: { kind: 'target', id: target.id },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'moved' },
        to: 'battlefield',
        controller: 'owner',
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const LEAVES_RETURN_THIS_CARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  LEAVES_RETURN_THIS_CARD,
];

/** Features the lowering can name, for the dimension test. */
export const LEAVES_RETURN_THIS_CARD_NEEDS: readonly FeatureRef[] = NEEDS;
