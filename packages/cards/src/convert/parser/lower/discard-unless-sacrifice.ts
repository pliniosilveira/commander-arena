/**
 * The lowering of `rules/effect/discard-unless-sacrifice.ts`: "For each card drawn this way, discard a card unless you sacrifice a permanent." (Read the Runes; CR 701.9, 701.21a, 608.2c,
 * 608.2d). The rulings of the card say how it is done: the player is never forced to sacrifice; they first sacrifice as many of those permanents as they like (none up to the count),
 * then discard the count less the number they sacrificed, with no chance to play anything in between, and a smaller hand is discarded whole. So three engine instructions in a row:
 * a `sacrifice` of a `choose` with `upTo` the count; a `discard` of the count less `thisWay` `sacrificed` (CR 107.1b: never below 0). Only what was really sacrificed is counted: a
 * permanent that can't be sacrificed (CR 101.2) does not stand in for a discard.
 */
import type { Amount } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const DISCARD_UNLESS_SACRIFICE: Lowering<IrClause, Effects> = {
  head: 'discardUnlessSacrifice',
  id: 'lower.discard-unless-sacrifice',
  needs: [
    'effect:sacrifice',
    'effect:discard',
    'selector:choose',
    'selector:upTo',
    'amount:subtract',
    'amount:thisWay',
  ],
  lower(clause, ctx) {
    const what = arg(clause, 'objects');
    // One permanent of a kind the player chooses among those they control (CR 701.21a): never "~", a target or a count.
    if (
      what?.kind !== 'noun' ||
      what.det !== 'a' ||
      what.plural ||
      what.count !== undefined ||
      what.anyNumber === true ||
      what.upTo === true ||
      (what.filter.controller !== undefined && what.filter.controller !== 'you')
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['selector:choose', 'selector:upTo', 'amount:subtract']);
    if (blocked.length > 0) return failure(clause, blocked);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    ctx.thisWay = 'sacrificed';
    ctx.couldntAfter = 'discard';
    const rest: Amount = {
      kind: 'subtract',
      of: [count.value, { kind: 'thisWay', what: 'sacrificed' }],
    };
    return {
      ok: true,
      value: [
        {
          kind: 'sacrifice',
          objects: { kind: 'choose', filter: filter.value, count: count.value, upTo: true },
        },
        { kind: 'discard', player: { kind: 'you' }, count: rest },
      ],
      rule: clause.rule,
    };
  },
};

export const DISCARD_UNLESS_SACRIFICE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DISCARD_UNLESS_SACRIFICE,
];
