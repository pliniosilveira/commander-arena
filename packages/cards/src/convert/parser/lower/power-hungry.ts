/**
 * Lowerings of the Power Hungry precon (issue 241): Reincarnation, Capricious Efreet and Widespread Panic.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** CR 603.7, 608.2d, 110.2a: the card is chosen as the delayed ability resolves, from the graveyard of the owner of the creature that died. */
const DELAYED_DIES_RETURN_FROM_OWNER: Lowering<IrClause, Effects> = {
  head: 'delayedDiesReturnFromOwner',
  id: 'lower.delayed-dies-return-from-owner',
  needs: [
    'effect:delayedDies',
    'effect:moveToZone',
    'selector:target',
    'selector:choose',
    'selector:ownerOf',
    'selector:triggerSubject',
  ],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun' || noun.det !== 'target') return failure(clause);
    const objects = objectSelectorOf(noun, ctx);
    if (!objects.ok) return objects;
    const effect: Effect = {
      kind: 'delayedDies',
      objects: objects.value,
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
          fromGraveyardOf: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
        },
        to: 'battlefield',
        controller: 'owner',
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** CR 608.2b, 701.8: one of the targets still legal is destroyed, picked by the game. */
const DESTROY_ONE_AT_RANDOM: Lowering<IrClause, Effects> = {
  head: 'destroyOneAtRandom',
  id: 'lower.destroy-one-at-random',
  needs: ['effect:destroy', 'ability:destroyOneAtRandom', 'selector:target'],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    const others = operand(clause, 'others');
    if (noun?.kind !== 'noun' || others?.kind !== 'noun') return failure(clause);
    const first = objectSelectorOf(noun, ctx);
    if (!first.ok) return first;
    const rest = objectSelectorOf(others, ctx);
    if (!rest.ok) return rest;
    if (first.value.kind !== 'target' || rest.value.kind !== 'target') return failure(clause);
    const effect: Effect = {
      kind: 'destroy',
      objects: first.value,
      oneAtRandomWith: [rest.value],
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** CR 401.4: "that player" is the one player the trigger is about. */
const THAT_PLAYER_PUTS_HAND_ON_TOP: Lowering<IrClause, Effects> = {
  head: 'thatPlayerPutsHandOnTop',
  id: 'lower.that-player-puts-hand-on-top',
  needs: ['effect:putFromHandOnTop', 'ability:putOnTopByPlayer'],
  lower(clause, ctx) {
    const player = ctx.thatPlayer?.selector;
    if (player?.kind !== 'triggerPlayer') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'putFromHandOnTop', count: 1, player }],
      rule: clause.rule,
    };
  },
};

export const POWER_HUNGRY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DELAYED_DIES_RETURN_FROM_OWNER,
  DESTROY_ONE_AT_RANDOM,
  THAT_PLAYER_PUTS_HAND_ON_TOP,
];
