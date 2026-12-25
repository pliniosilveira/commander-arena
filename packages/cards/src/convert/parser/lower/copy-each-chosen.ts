/**
 * Lowerings of March of Progress (and of Kindred Charge, the creatures of a chosen type): "Choose target artifact creature you control. For each creature chosen this way, create a token that's a copy of it." (CR 115.1, 608.2c, 707.2, 702.96a).
 * The engine's `createCopies` of the target the sentence before chose; the overload change of "target" to "each" (`ast/overload.ts`) reads that selector.
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

const CREATE_COPIES_OF_CHOSEN_TARGET: Lowering<IrClause, Effects> = {
  head: 'createCopiesOfChosenTarget',
  id: 'lower.create-copies-of-chosen-target',
  needs: ['effect:createCopies', 'selector:target'],
  lower(clause, ctx) {
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'createCopies', objects }),
      'objects',
    );
    if (!lowered.ok) return lowered;
    // Only the target the sentence before chose: a new target here would be another choice.
    const [only, ...more] = lowered.value;
    if (only === undefined || more.length > 0) return failure(clause);
    if (only.kind !== 'createCopies' || only.objects.kind !== 'target') return failure(clause);
    return lowered;
  },
};

/** "For each creature you control of the chosen type, create a token that's a copy of that creature" (Kindred Charge): `createCopies` of the creatures the choice before it names. */
const CREATE_COPIES_OF_CHOSEN_TYPE: Lowering<IrClause, Effects> = {
  head: 'createCopiesOfChosenType',
  id: 'lower.create-copies-of-chosen-type',
  needs: ['effect:createCopies', 'selector:each', 'selector:chosenType'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'chooseCreatureType') return failure(clause);
    return eachObject(clause, ctx, (objects) => ({ kind: 'createCopies', objects }), 'objects');
  },
};

export const COPY_EACH_CHOSEN_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CREATE_COPIES_OF_CHOSEN_TARGET,
  CREATE_COPIES_OF_CHOSEN_TYPE,
];
