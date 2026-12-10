/**
 * Lowering of Audacious Swap (issue 173): "The owner of target nonenchantment permanent shuffles it into their library, then exiles the top card of their library. If it's a land card, they put it
 * onto the battlefield. Otherwise, they may cast it without paying its mana cost." (CR 701.24, 701.13, 400.7, 608.2g, 118.9): the permanent goes into its owner's library and the owner shuffles;
 * then the owner, as "you" of a `forEachPlayer` that runs as each player, exiles the top card of their library, puts it onto the battlefield when it is a land card and otherwise may cast it
 * without paying its mana cost (`castFree` of the card moved, an offer that may be declined, with the owner as the player who casts).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { lowerFilter, objectRefOf } from './nouns';
import type { Lowering } from './types';

const OWNER_SHUFFLES_EXILES_TOP: Lowering<IrClause, Effects> = {
  head: 'ownerShufflesExilesTop',
  id: 'lower.owner-shuffles-exiles-top',
  needs: [
    'effect:moveToZone',
    'effect:shuffle',
    'effect:forEachPlayer',
    'effect:exileTop',
    'effect:conditional',
    'effect:castFree',
    'condition:objectMatches',
    'selector:target',
    'selector:ownerOf',
    'selector:moved',
  ],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    const target = objectRefOf(objects, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    const land = lowerFilter({
      kind: 'noun',
      det: 'a',
      filter: { types: ['land'], card: true, raw: 'land card' },
      upTo: false,
      plural: false,
      other: false,
      span: objects.span,
      rule: clause.rule,
    });
    if (!land.ok) return land;
    const owner = { kind: 'ownerOf', of: target.value } as const;
    const moved = { kind: 'moved' } as const;
    const effects: Effect[] = [
      { kind: 'moveToZone', objects: target.value, to: 'library' },
      { kind: 'shuffle', player: owner },
      {
        kind: 'forEachPlayer',
        players: owner,
        runsAs: 'each',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileTop', count: 1 },
            {
              kind: 'conditional',
              condition: { kind: 'objectMatches', of: moved, filter: land.value },
              effect: { kind: 'moveToZone', objects: moved, to: 'battlefield' },
              else: { kind: 'castFree', objects: moved, player: owner },
            },
          ],
        },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const OWNER_SHUFFLE_EXILE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OWNER_SHUFFLES_EXILES_TOP,
];
