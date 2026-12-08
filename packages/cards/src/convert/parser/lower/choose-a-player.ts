/**
 * Lowerings of "You may choose a player. They return a creature they control to its owner's hand." (Multiple Choice; CR 608.2d, 102.1, 101.4): the engine's `choosePlayer` among every
 * player, and a `moveToZone` of a `choose` made by that player (`players` `chosenPlayer`). Read by `rules/effect/choose-a-player.ts`.
 */
import type { ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const flagOf = (clause: IrClause, name: string): boolean | null => {
  const value = arg(clause, name);
  return value?.kind === 'flag' ? value.value : null;
};

/** "You may choose a player": the controller may choose among every player still in the game; the answer is who "they" is in the sentence after it. */
export const CHOOSE_ANY_PLAYER: Lowering<IrClause, Effects> = {
  head: 'mayChooseAnyPlayer',
  id: 'lower.choose-any-player',
  needs: ['effect:choosePlayer', 'effect:may'],
  lower(clause, ctx) {
    ctx.choseAPlayer = true;
    const choose = { kind: 'choosePlayer' as const, among: 'player' as const };
    return {
      ok: true,
      value: [{ kind: 'may', effect: choose }],
      rule: clause.rule,
    };
  },
};

/** "They return a creature they control to its owner's hand": the player chosen before it chooses among their own permanents. Refused when no player was chosen before it. */
export const CHOSEN_PLAYER_RETURNS: Lowering<IrClause, Effects> = {
  head: 'chosenPlayerReturns',
  id: 'lower.chosen-player-returns',
  needs: ['effect:moveToZone', 'selector:choose', 'selector:chosenPlayer'],
  lower(clause, ctx) {
    const nonland = flagOf(clause, 'nonland');
    const creature = flagOf(clause, 'creature');
    if (!ctx.choseAPlayer || nonland === null || creature === null) return failure(clause);
    const filter: ObjectFilter = {
      controller: 'you',
      ...(creature ? { types: ['creature'] } : {}),
      ...(nonland ? { notTypes: ['land'] } : {}),
    };
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter, players: { kind: 'chosenPlayer' } },
          to: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const CHOOSE_A_PLAYER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_ANY_PLAYER,
  CHOSEN_PLAYER_RETURNS,
];
