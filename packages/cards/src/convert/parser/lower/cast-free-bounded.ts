/**
 * Lowering of the free casts with a mana value limit (Muse Vortex, Prismari Performance deck group C): "Exile the top X cards of your library. You may cast an instant or sorcery spell
 * with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the
 * bottom of your library in a random order." (CR 701.13, 608.2g, 118.9, 202.3, 401.4, 107.3a).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * The engine's `exileTop` of X cards of the controller's library, the `castFree` of an instant or sorcery card among them (`moved`) with mana value at most the X of the spell (a spell with
 * {X} in its cost is cast with X as 0, CR 107.3b, so the limit is the X announced for this one), and a `moveToZone` of the cards still exiled (a card cast is a new object on the stack) that
 * splits them: the instants and sorceries into the hand, every other card on the bottom of its owner's library in a random order. A card with no X in its cost cannot name it: the engine's
 * validation refuses the card then.
 */
const EXILE_TOP_X_CAST_FREE_SPLIT: Lowering<IrClause, Effects> = {
  head: 'exileTopXCastFreeSplit',
  id: 'lower.exile-top-x-cast-free-split',
  needs: [
    'effect:exileTop',
    'effect:castFree',
    'effect:moveToZone',
    'selector:moved',
    'ability:moveRestToBottomRandom',
  ],
  lower(clause, ctx) {
    // Reading the amount marks the spell as one that uses an X (`usesX`), which the card checks against its mana cost.
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'object' || count.value.kind !== 'x') return failure(clause);
    const spells = { anyOf: [{ types: ['instant' as const] }, { types: ['sorcery' as const] }] };
    const effects: Effect[] = [
      { kind: 'exileTop', count: count.value },
      {
        kind: 'castFree',
        objects: { kind: 'moved' },
        filter: { ...spells, manaValueAtMost: { kind: 'x' } },
      },
      {
        kind: 'moveToZone',
        objects: { kind: 'moved' },
        to: 'hand',
        restToBottomRandom: spells,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const CAST_FREE_BOUNDED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_TOP_X_CAST_FREE_SPLIT,
];
