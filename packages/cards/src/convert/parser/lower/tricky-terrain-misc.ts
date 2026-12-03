/**
 * Lowerings of the Tricky Terrain deck (issue 117), miscellaneous group: "Put any number of land cards from among them onto the battlefield tapped." after a mill (Rampant Frogantua).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Put any number of land cards from among them onto the battlefield tapped" (CR 608.2c, 608.2d, 110.2a, 400.7j): the engine's `moveToZone` onto the battlefield, tapped, of a `choose`
 * selector over the cards in the controller's graveyard that the mill before it put there (`fromMoved`), none or as many as the player chooses (`anyNumber`, `optional`). Refused after any
 * instruction but a mill, since "them" is the cards that instruction moved.
 */
const PUT_FROM_AMONG_MILLED: Lowering<IrClause, Effects> = {
  head: 'putFromAmongMilled',
  id: 'lower.put-from-among-milled',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseAmongMoved', 'selector:anyNumber'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    const tapped = arg(clause, 'tapped');
    if (
      ctx.lastEffectKind !== 'mill' ||
      objects?.kind !== 'noun' ||
      objects.anyNumber !== true ||
      tapped?.kind !== 'flag' ||
      !tapped.value
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['selector:anyNumber']);
    if (blocked.length > 0) return failure(clause, blocked);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { ...filter.value, zone: 'graveyard', controller: 'you' },
            optional: true,
            fromMoved: true,
            anyNumber: true,
          },
          to: 'battlefield',
          tapped: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const TRICKY_TERRAIN_MISC_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_FROM_AMONG_MILLED,
];
