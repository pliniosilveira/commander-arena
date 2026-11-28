/**
 * Lowerings of the cards that reward or punish what the players chose or voted (Mob Verdict, Prisoner's Dilemma; CR 701.38, 101.4). Each is the engine's node for one template
 * (`rules/effect/secret-choices.ts`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

const YOU = { kind: 'you' } as const;

/** "For each vote an opponent received, ~ deals 2 damage to that player and each creature that player controls." (CR 701.38a, 120.3, 101.4). */
export const DAMAGE_PER_OPPONENT_VOTE: Lowering<IrClause, Effects> = {
  head: 'damagePerOpponentVote',
  id: 'lower.damage-per-opponent-vote',
  needs: [
    'effect:forEachPlayer',
    'effect:repeat',
    'effect:dealDamage',
    'amount:votesReceived',
    'selector:each',
  ],
  lower(clause, ctx) {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    // Each opponent, as themselves ("you" is that player): once for each vote they received, the damage goes to them and to each creature they control.
    const effect: Effect = {
      kind: 'forEachPlayer',
      players: { kind: 'eachOpponent' },
      runsAs: 'each',
      effect: {
        kind: 'repeat',
        times: { kind: 'votesReceived' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'dealDamage', amount: amount.value, to: YOU },
            {
              kind: 'dealDamage',
              amount: amount.value,
              to: {
                kind: 'each',
                filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
              },
            },
          ],
        },
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "For each vote you received, draw a card." (CR 701.38a, 121.1). */
export const DRAW_PER_VOTE_RECEIVED: Lowering<IrClause, Effects> = {
  head: 'drawPerVoteReceived',
  id: 'lower.draw-per-vote-received',
  needs: ['effect:draw', 'amount:votesReceived'],
  lower(clause) {
    const effect: Effect = { kind: 'draw', player: YOU, count: { kind: 'votesReceived' } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "~ deals 4 damage to each of them." after "if each opponent chose ..." (CR 120.3). */
export const DAMAGE_EACH_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'damageEachOpponent',
  id: 'lower.damage-each-opponent',
  needs: ['effect:dealDamage'],
  lower(clause, ctx) {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    const effect: Effect = {
      kind: 'dealDamage',
      amount: amount.value,
      to: { kind: 'eachOpponent' },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "~ deals 12 damage to each opponent who chose silence." (CR 120.3, 101.4). */
export const DAMAGE_OPPONENTS_WHO_CHOSE: Lowering<IrClause, Effects> = {
  head: 'damageOpponentsWhoChose',
  id: 'lower.damage-opponents-who-chose',
  needs: ['effect:dealDamage', 'selector:eachPlayerWhoChose'],
  lower(clause, ctx) {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    const option = arg(clause, 'option');
    if (option?.kind !== 'name') return failure(clause);
    const effect: Effect = {
      kind: 'dealDamage',
      amount: amount.value,
      to: { kind: 'eachPlayerWhoChose', option: option.name },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const SECRET_CHOICES_NEEDS: readonly FeatureRef[] = [
  'effect:forEachPlayer',
  'effect:repeat',
  'effect:dealDamage',
  'effect:draw',
  'amount:votesReceived',
  'selector:each',
  'selector:eachPlayerWhoChose',
];

export const SECRET_CHOICES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DAMAGE_PER_OPPONENT_VOTE,
  DRAW_PER_VOTE_RECEIVED,
  DAMAGE_EACH_OPPONENT,
  DAMAGE_OPPONENTS_WHO_CHOSE,
];
