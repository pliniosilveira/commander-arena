/**
 * Lowering of "Each opponent chooses a creature they control. You gain control of those creatures." (Riches; CR 101.4, 608.2d, 613.1b, 611.2a): a `chooseObjects` made by each opponent among their
 * own permanents (`perOpponent` with `byChoosingPlayer`, forced), then a `gainControl` of the permanents chosen with no duration. Read by `rules/effect/each-opponent-chooses-gain-control.ts`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CHOSEN_ID = 'opponentsChose';
const TYPES = new Set(['artifact', 'creature', 'enchantment', 'land', 'planeswalker']);

export const EACH_OPPONENT_CHOOSES_GAIN_CONTROL: Lowering<IrClause, Effects> = {
  head: 'eachOpponentChoosesGainControl',
  id: 'lower.each-opponent-chooses-gain-control',
  needs: ['effect:chooseObjects', 'effect:gainControl', 'selector:chosen'],
  lower(clause) {
    const types = arg(clause, 'types');
    const type = types?.kind === 'typeList' ? types.cardTypes?.[0] : undefined;
    if (type === undefined || !TYPES.has(type)) return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: CHOSEN_ID,
        filter: { zone: 'battlefield', types: [type as 'creature'] },
        count: 1,
        exactly: true,
        perOpponent: true,
        byChoosingPlayer: true,
      },
      { kind: 'gainControl', objects: { kind: 'chosen', id: CHOSEN_ID }, duration: 'permanent' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};
