/**
 * `effect.each-destroyed-land-controller-searches`: "for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then
 * each player who searched their library this way shuffles" (From the Ashes; CR 701.23, 701.24, 608.2c, 101.4): after a `destroy` of the same resolution, each player who controlled a land
 * it destroyed may search, once for each such land, for a basic land card; each who searched shuffles. Two sentences the segmenter keeps together. The engine's `search` of every player
 * with `perDestroyedLand`, or for "sacrificed this way" (Wave of Vitriol, CR 701.21a) with `perSacrificedLand`; "tapped" enters the card tapped. Not read: another kind of card, a
 * permanent other than a land.
 */
import { pattern } from '../../combinators';
import type { IrFlag } from '../../ir/types';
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
    'for each land sacrificed this way, its controller may search their library for a basic land card and put it onto the battlefield tapped. Then each player who searched their library this way shuffles',
    'for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield tapped. Then each player who searched their library this way shuffles',
    'for each land sacrificed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
  ],
  rejects: [
    'for each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield',
    'for each creature destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
    'for each land sacrificed this way, you may search your library for a basic land card and put it onto the battlefield tapped. Then each player who searched their library this way shuffles',
    'for each land exiled this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each land (destroyed|sacrificed) this way, its controller may search their library for a basic land card and put it onto the battlefield( tapped)?\. then each player who searched their library this way shuffles(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const flagOf = (value: boolean): IrFlag => ({
      kind: 'flag',
      value,
      span: { start: pos, end: r.pos },
      rule: ID,
    });
    const sacrificed = r.value[1]?.toLowerCase() === 'sacrificed';
    const tapped = r.value[2] !== undefined;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'eachDestroyedLandControllerSearches',
          { sacrificed: flagOf(sacrificed), tapped: flagOf(tapped) },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

const EXILED_ID = 'effect.each-exiled-creature-controller-searches';

/**
 * `effect.each-exiled-creature-controller-searches`: "for each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards onto
 * the battlefield tapped, then shuffle" (Winds of Abandon; CR 701.23, 701.24, 608.2c, 101.4): after an `exile` of the same resolution, each player whose creatures were exiled searches for
 * that many basic lands. Two sentences the segmenter keeps together. Not read: "may", another kind of card, untapped, a permanent other than a creature.
 */
export const EFFECT_EACH_EXILED_CREATURE_CONTROLLER_SEARCHES = defineRule<Clauses>({
  id: EXILED_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.23 (Search)',
    'CR 701.24 (Shuffle)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (General)',
  ],
  examples: [
    'for each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards onto the battlefield tapped, then shuffle',
  ],
  rejects: [
    'for each creature exiled this way, its controller may search their library for a basic land card. Those players put those cards onto the battlefield tapped, then shuffle',
    'for each creature exiled this way, its controller searches their library for a basic land card',
    'for each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards into their hand, then shuffle',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each creature exiled this way, its controller searches their library for a basic land card\. those players put those cards onto the battlefield tapped, then shuffle(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          EXILED_ID,
          'eachExiledCreatureControllerSearches',
          {},
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});
