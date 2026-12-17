/**
 * Lowering of `effect.exile-manifest-pile` (Ghastly Conscription; CR 406.3, 701.24, 701.40a, 701.40e): an `exile` of the cards the clause names with `faceDown`, then a `moveToZone` of the
 * cards `moved` onto the battlefield with `faceDownAs` `manifest` and `random` (the shuffle of the pile), under the control of the player who manifests (the controller of the effect).
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject } from './clauses';
import type { Lowering } from './types';

export const EXILE_MANIFEST_PILE: Lowering<IrClause, Effects> = {
  head: 'manifestPile',
  id: 'lower.exile-manifest-pile',
  needs: ['effect:exile', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const exiled = eachObject(clause, ctx, (objects) => ({
      kind: 'exile',
      objects,
      faceDown: true,
    }));
    if (!exiled.ok) return exiled;
    return {
      ...exiled,
      value: [
        ...exiled.value,
        {
          kind: 'moveToZone',
          objects: { kind: 'moved' },
          to: 'battlefield',
          faceDownAs: 'manifest',
          random: true,
        },
      ],
    };
  },
};
