/**
 * Lowering of the mutual turn control (CR 723.1: two target players, "another" making them different, CR 115.3) and of the random pile sacrifice (CR 700.3, 701.21).
 */
import type { TargetSpec } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const PLAYER_TARGET = { kind: 'player', filter: 'any' } as const;

const MUTUAL_TURN_CONTROL: Lowering<IrClause, Effects> = {
  head: 'mutualTurnControl',
  id: 'lower.mutual-turn-control',
  needs: ['effect:controlNextTurn'],
  lower(clause, ctx) {
    // The sentence declares both targets itself; earlier ones would make "the first player" ambiguous.
    if (ctx.targets.length > 0) return failure(clause);
    const first: TargetSpec = { id: 't1', what: PLAYER_TARGET };
    const second: TargetSpec = { id: 't2', what: PLAYER_TARGET, differentFrom: 't1' };
    ctx.targets.push(first, second);
    const one = { kind: 'target', id: 't1' } as const;
    const two = { kind: 'target', id: 't2' } as const;
    return {
      ok: true,
      value: [
        { kind: 'controlNextTurn', player: two, by: one },
        { kind: 'controlNextTurn', player: one, by: two },
      ],
      rule: clause.rule,
    };
  },
};

const CONTROL_OPPONENT_THEN_EXTRA_TURN: Lowering<IrClause, Effects> = {
  head: 'controlOpponentThenExtraTurn',
  id: 'lower.control-opponent-then-extra-turn',
  needs: ['effect:controlNextTurn', 'ability:extraTurnAfterControlledTurn'],
  lower(clause, ctx) {
    // The sentence declares its one target itself.
    if (ctx.targets.length > 0) return failure(clause);
    ctx.targets.push({ id: 't1', what: { kind: 'player', filter: 'opponent' } });
    return {
      ok: true,
      value: [
        { kind: 'controlNextTurn', player: { kind: 'target', id: 't1' }, thenExtraTurn: true },
      ],
      rule: clause.rule,
    };
  },
};

const SACRIFICE_RANDOM_PILE: Lowering<IrClause, Effects> = {
  head: 'sacrificeRandomPile',
  id: 'lower.sacrifice-random-pile',
  needs: ['effect:sacrificeRandomPile'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'sacrificeRandomPile', piles: 3 }], rule: clause.rule };
  },
};

export const TURN_CONTROL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  MUTUAL_TURN_CONTROL,
  CONTROL_OPPONENT_THEN_EXTRA_TURN,
  SACRIFICE_RANDOM_PILE,
];
