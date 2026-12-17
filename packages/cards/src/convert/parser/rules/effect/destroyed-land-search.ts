/**
 * `effect.each-destroyed-land-controller-searches`: "for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then
 * each player who searched their library this way shuffles" (From the Ashes; CR 701.23, 701.24, 608.2c, 101.4): after a `destroy` of the same resolution, each player who controlled a land
 * it destroyed may search, once for each such land, for a basic land card that enters untapped; each who searched shuffles. Two sentences the segmenter keeps together. The engine's
 * `search` of every player with `perDestroyedLand`. Not read: "tapped", another kind of card, a permanent other than a land, "sacrificed this way".
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-destroyed-land-controller-searches';

export const EFFECT_EACH_DESTROYED_LAND_CONTROLLER_SEARCHES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.23 (Search)',
    'CR 701.24 (Shuffle)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (General)',
  ],
  examples: [
    'for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
  ],
  rejects: [
    'for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield',
    'for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield tapped. Then each player who searched their library this way shuffles',
    'for each creature destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
    'for each land sacrificed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield\. then each player who searched their library this way shuffles(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(ID, 'eachDestroyedLandControllerSearches', {}, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});
