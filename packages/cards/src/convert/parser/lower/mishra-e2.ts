/**
 * Lowerings of group E2 of the Mishra deck: "Exile a nonland card at random from your graveyard. Copy it. You may cast the copy without paying its mana cost." (Wondrous Crucible, CR 701.13,
 * 707.12, 608.2g, 118.9): the engine's `exile` of one nonland card of the graveyard picked at random, then `copyCardAndCast` of the card it moved.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const EXILE_NONLAND_AT_RANDOM_COPY_CAST: Lowering<IrClause, Effects> = {
  head: 'exileNonlandAtRandomCopyCast',
  id: 'lower.exile-nonland-at-random-copy-cast',
  needs: ['effect:exile', 'effect:copyCardAndCast', 'selector:moved'],
  lower(clause) {
    const exile: Effect = {
      kind: 'exile',
      objects: {
        kind: 'each',
        filter: { zone: 'graveyard', controller: 'you', notTypes: ['land'] },
      },
      atRandom: true,
    };
    const copy: Effect = { kind: 'copyCardAndCast', objects: { kind: 'moved' } };
    return { ok: true, value: [exile, copy], rule: clause.rule };
  },
};

/**
 * "Reveal the top eight cards of your library. Put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact's mana value from among them onto the
 * battlefield and the rest on the bottom of your library in a random order." (Smelting Vat, CR 701.20a, 202.3, 608.2h, 113.7a): the engine's `lookAtTop` of a reveal with the total read from the
 * permanent sacrificed to pay the cost, so only in an activated ability whose cost sacrifices something (`validateCard` checks it).
 */
const REVEAL_PUT_TOTAL_SACRIFICED: Lowering<IrClause, Effects> = {
  head: 'revealPutTotalSacrificed',
  id: 'lower.reveal-put-total-sacrificed',
  needs: ['effect:lookAtTop', 'ability:lookTakeTotalAtMost', 'selector:sacrificedCost'],
  lower(clause) {
    const count = arg(clause, 'count');
    const most = arg(clause, 'most');
    if (count?.kind !== 'number' || most?.kind !== 'number') return failure(clause);
    const effect: Effect = {
      kind: 'lookAtTop',
      count: count.value,
      revealAll: true,
      take: {
        filter: { types: ['artifact'], notTypes: ['creature'] },
        max: most.value,
        to: 'battlefield',
        totalManaValueAtMost: { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } },
      },
      rest: 'bottomRandom',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const MISHRA_E2_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_NONLAND_AT_RANDOM_COPY_CAST,
  REVEAL_PUT_TOTAL_SACRIFICED,
];
