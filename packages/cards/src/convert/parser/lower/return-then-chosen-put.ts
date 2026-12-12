/**
 * Lowering of `effect.may-have-player-return-then-chosen-put` (Neyam Shai Murad; CR 115.1, 608.2c, 608.2d, 110.2a, 603.2): a move of the target card to its
 * owner's hand (the player the trigger is about owns it, and returns it); when it was done (`movedAtLeast` 1: the card did move), the player the trigger is about chooses a permanent card in the controller's
 * graveyard (`chosenBy` `triggerPlayer`) and it is put onto the battlefield under the controller's control (CR 110.2a).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** A permanent card (CR 110.1, 110.4): a card of one of the permanent types. */
const PERMANENT_TYPES = [
  'artifact',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
] as const;

export const MAY_HAVE_PLAYER_RETURN_THEN_CHOSEN_PUT: Lowering<IrClause, Effects> = {
  head: 'mayHavePlayerReturnThenChosenPut',
  id: 'lower.may-have-player-return-then-chosen-put',
  needs: [
    'effect:moveToZone',
    'effect:conditional',
    'condition:movedAtLeast',
    'ability:chosenByTriggerPlayer',
  ],
  // "You may" is the ability's own offer (`optional` of the triggered ability), asked once for both sentences: a decline does neither.
  acceptsOptional: true,
  lower(clause, ctx) {
    const target = arg(clause, 'target');
    if (target?.kind !== 'noun') return failure(clause);
    const objects = objectSelectorOf(target, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        { kind: 'moveToZone', objects: objects.value, to: 'hand' },
        {
          kind: 'conditional',
          condition: { kind: 'movedAtLeast', count: 1 },
          effect: {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: {
                zone: 'graveyard',
                controller: 'you',
                anyOf: PERMANENT_TYPES.map((type) => ({ types: [type] })),
              },
              chosenBy: 'triggerPlayer',
            },
            to: 'battlefield',
            controller: 'you',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};
