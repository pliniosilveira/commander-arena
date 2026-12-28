/**
 * The lowering of `rules/effect/damage-count-of-player.ts`: "~ deals damage to each opponent equal to the number of lands that player controls." (Treacherous Terrain, CR 120.3, 109.4,
 * 608.2c, 101.4): the engine's `forEachPlayer` of each opponent, run as that player (`runsAs: 'each'`, so "you" is the opponent), of `dealDamage` to that player for the number of
 * permanents of the kind they control. The damage is dealt by the spell, whoever the opponent is.
 */
import type { CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const KINDS: readonly CardType[] = ['artifact', 'creature', 'enchantment', 'land'];

const DAMAGE_EACH_OPPONENT_COUNT: Lowering<IrClause, Effects> = {
  head: 'damageEachOpponentCount',
  id: 'lower.damage-each-opponent-count',
  needs: ['effect:forEachPlayer', 'effect:dealDamage', 'amount:countOf'],
  lower: (clause) => {
    const type = arg(clause, 'type');
    const kind = type?.kind === 'name' ? KINDS.find((k) => k === type.name) : undefined;
    if (kind === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: { kind: 'eachOpponent' },
          runsAs: 'each',
          effect: {
            kind: 'dealDamage',
            amount: {
              kind: 'countOf',
              filter: { zone: 'battlefield', types: [kind], controller: 'you' },
            },
            to: { kind: 'you' },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Each player" or "each opponent" is dealt damage equal to (twice) the number of a kind of permanent they control (Price of Progress; CR 109.4): one `dealDamage`, each recipient's own count. */
const DAMAGE_EACH_PLAYER_COUNT: Lowering<IrClause, Effects> = {
  head: 'damageEachPlayerCount',
  id: 'lower.damage-each-player-count',
  needs: ['effect:dealDamage', 'amount:permanentsOfAffected', 'selector:notSupertypes'],
  lower: (clause) => {
    const type = arg(clause, 'type');
    const players = arg(clause, 'players');
    if (type?.kind !== 'name' || players?.kind !== 'name') return failure(clause);
    const nonbasic = type.name === 'nonbasic lands';
    const kind = nonbasic ? 'land' : KINDS.find((k) => `${k}s` === type.name);
    if (kind === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'dealDamage',
          amount: {
            kind: 'permanentsOfAffected',
            filter: {
              zone: 'battlefield',
              types: [kind],
              ...(nonbasic ? { notSupertypes: ['basic' as const] } : {}),
            },
            ...(arg(clause, 'twice') === undefined ? {} : { factor: 2 }),
          },
          to: { kind: players.name === 'player' ? 'eachPlayer' : 'eachOpponent' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures they control." (Incite Rebellion; CR 120.3, 608.2c, 101.4):
 * `forEachPlayer` of each player in turn order, run as that player, of damage to that player and to each creature they control, the count of the creatures they control. No
 * state-based action is checked while the spell resolves (CR 608.2c, 704.3), so the count is the same for both instructions.
 */
const DAMAGE_EACH_PLAYER_AND_CREATURES_COUNT: Lowering<IrClause, Effects> = {
  head: 'damageEachPlayerAndCreaturesCount',
  id: 'lower.damage-each-player-and-creatures-count',
  needs: ['effect:forEachPlayer', 'effect:dealDamage', 'amount:countOf', 'selector:each'],
  lower: (clause) => {
    const creatures = { zone: 'battlefield', types: ['creature'], controller: 'you' } as const;
    const amount = { kind: 'countOf', filter: creatures } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: { kind: 'eachPlayer' },
          runsAs: 'each',
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'dealDamage', amount, to: { kind: 'you' } },
              { kind: 'dealDamage', amount, to: { kind: 'each', filter: creatures } },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DAMAGE_COUNT_OF_PLAYER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DAMAGE_EACH_OPPONENT_COUNT,
  DAMAGE_EACH_PLAYER_AND_CREATURES_COUNT,
  DAMAGE_EACH_PLAYER_COUNT,
];
