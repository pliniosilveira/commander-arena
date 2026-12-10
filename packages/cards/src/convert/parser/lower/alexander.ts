/**
 * Lowerings of the Klingon Fury deck, Alexander, Ship's Fool: "Each player reveals the top card of their library, then draws a card. ~ deals X damage to a random opponent, where X is the
 * greatest mana value among cards revealed this way." (CR 701.20a, 121.1, 120.3, 202.3, 608.2c).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import type { Lowering } from './types';

/** The engine's `revealTopCard` of every player, then a `draw` of one card for every player: every card is revealed before any is drawn (CR 701.20a). */
export const EACH_PLAYER_REVEALS_TOP_THEN_DRAWS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRevealsTopThenDraws',
  id: 'lower.each-player-reveals-top-then-draws',
  needs: ['effect:revealTopCard', 'effect:draw', 'selector:eachPlayer'],
  lower(clause) {
    if (clause.optional) return failure(clause);
    const everyone = { kind: 'eachPlayer' } as const;
    const effects: Effect[] = [
      { kind: 'revealTopCard', player: everyone },
      { kind: 'draw', player: everyone, count: 1 },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * The engine's `dealDamage` from the source to one random opponent (`randomOpponent`), for the `thisWay` `revealedGreatest` of an earlier `revealTopCard` of the same text; the engine's
 * validation refuses the text without one before it.
 */
export const DAMAGE_RANDOM_OPPONENT_GREATEST_REVEALED: Lowering<IrClause, Effects> = {
  head: 'damageRandomOpponentGreatestRevealed',
  id: 'lower.damage-random-opponent-greatest-revealed',
  needs: ['effect:dealDamage', 'selector:eachOpponent', 'amount:thisWay'],
  lower(clause) {
    if (clause.optional) return failure(clause);
    const blocked = missingFeatures(['selector:this']);
    if (blocked.length > 0) return failure(clause, blocked);
    const effect: Effect = {
      kind: 'dealDamage',
      amount: { kind: 'thisWay', what: 'revealedGreatest' },
      to: { kind: 'eachOpponent' },
      randomOpponent: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const ALEXANDER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_REVEALS_TOP_THEN_DRAWS,
  DAMAGE_RANDOM_OPPONENT_GREATEST_REVEALED,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const ALEXANDER_NEEDS: readonly FeatureRef[] = [
  'effect:revealTopCard',
  'effect:draw',
  'effect:dealDamage',
  'selector:eachPlayer',
  'selector:eachOpponent',
  'amount:thisWay',
];
