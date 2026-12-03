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

/**
 * "Put this card from your hand onto the battlefield" (Talon Gates of Madara, CR 113.6b, 602.2, 110.2a): an ability of the card itself that works from the hand, which only an ordinary
 * activated ability can be (`ctx.activatedBody`). The engine's `moveToZone` of `this` onto the battlefield; the player who activates it controls it.
 */
const PUT_THIS_FROM_HAND: Lowering<IrClause, Effects> = {
  head: 'putThisFromHand',
  id: 'lower.put-this-from-hand',
  needs: ['effect:moveToZone', 'selector:this'],
  lower(clause, ctx) {
    if (!ctx.activatedBody) return failure(clause);
    ctx.usedHandSource = true;
    return {
      ok: true,
      value: [{ kind: 'moveToZone', objects: { kind: 'this' }, to: 'battlefield' }],
      rule: clause.rule,
    };
  },
};

export const TRICKY_TERRAIN_MISC_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_FROM_AMONG_MILLED,
  PUT_THIS_FROM_HAND,
];
