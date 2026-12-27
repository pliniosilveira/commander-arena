/**
 * The lowerings of `rules/effect/stack-spells-d.ts` (Explorers of the Deep deck, group D): the copies of a spell made by its own cast trigger, and the shuffle of every hand and
 * graveyard into the libraries followed by a draw for every player.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

/**
 * "Copy ~ twice. You may choose new targets for the copies." (Bygone Marvels, CR 707.10, 707.10c, 603.2): only in the body of "When you cast this spell", where the spell that was
 * cast is the `triggerSubject`. Two copies, each with the choice of new targets for its controller.
 */
const COPY_THIS_SPELL_TWICE: Lowering<IrClause, Effects> = {
  head: 'copyThisSpellTwice',
  id: 'lower.copy-this-spell-twice',
  needs: ['effect:copySpell', 'selector:triggerSubject', 'trigger:castSpell'],
  lower: (clause, ctx) => {
    // "~" is the spell only in the ability of the spell itself; anywhere else it is a permanent or a card (CR 707.10).
    if (!ctx.selfCast) return failure(clause);
    const missing = missingFeatures(['effect:copySpell', 'selector:triggerSubject']);
    if (missing.length > 0) return failure(clause, missing);
    return {
      ok: true,
      value: [
        { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may', count: 2 },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player shuffles their hand and graveyard into their library, then draws seven cards." (Memory, CR 701.24, 402.1, 404.1, 121.1, 101.4): each player in turn order puts every card
 * of their hand and of their graveyard into their library (a commander may go to the command zone, CR 903.9a) and shuffles it; then every player draws.
 */
const EACH_PLAYER_SHUFFLES_HAND_GRAVEYARD_DRAWS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerShufflesHandGraveyardDraws',
  id: 'lower.each-player-shuffles-hand-graveyard-draws',
  needs: [
    'effect:forEachPlayer',
    'effect:moveToZone',
    'effect:shuffle',
    'effect:draw',
    'selector:each',
  ],
  lower: (clause, ctx) => {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const shuffle: Effect = {
      kind: 'forEachPlayer',
      players: { kind: 'eachPlayer' },
      runsAs: 'each',
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: { kind: 'each', filter: { zone: 'hand', controller: 'you' } },
            to: 'library',
          },
          {
            kind: 'moveToZone',
            objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you' } },
            to: 'library',
          },
          { kind: 'shuffle', player: { kind: 'you' } },
        ],
      },
    };
    return {
      ok: true,
      value: [shuffle, { kind: 'draw', player: { kind: 'eachPlayer' }, count: count.value }],
      rule: clause.rule,
    };
  },
};

/** "Each player shuffles the cards from their hand into their library, then draws that many cards." (Winds of Change, CR 701.24, 608.2c, 121.1): each player draws their own number. */
const EACH_PLAYER_SHUFFLES_HAND_DRAWS_THAT_MANY: Lowering<IrClause, Effects> = {
  head: 'eachPlayerShufflesHandDrawsThatMany',
  id: 'lower.each-player-shuffles-hand-draws-that-many',
  needs: [
    'effect:forEachPlayer',
    'effect:moveToZone',
    'effect:shuffle',
    'effect:draw',
    'selector:each',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'forEachPlayer',
        players: { kind: 'eachPlayer' },
        runsAs: 'each',
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: { kind: 'each', filter: { zone: 'hand', controller: 'you' } },
              to: 'library',
            },
            { kind: 'shuffle', player: { kind: 'you' } },
          ],
        },
      },
      {
        kind: 'draw',
        player: { kind: 'eachPlayer' },
        count: { kind: 'thisWay', what: 'handPutByAffected' },
      },
    ],
    rule: clause.rule,
  }),
};

/** "Each player shuffles their graveyard into their library." (Struggle // Survive, CR 701.24, 404.1, 101.4): each player in turn order puts their graveyard into their library and shuffles it. */
const EACH_PLAYER_SHUFFLES_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'eachPlayerShufflesGraveyardIntoLibrary',
  id: 'lower.each-player-shuffles-graveyard-into-library',
  needs: ['effect:forEachPlayer', 'effect:moveToZone', 'effect:shuffle', 'selector:each'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'forEachPlayer',
        players: { kind: 'eachPlayer' },
        runsAs: 'each',
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you' } },
              to: 'library',
            },
            { kind: 'shuffle', player: { kind: 'you' } },
          ],
        },
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards." (Step Between Worlds, CR 101.4, 608.2d, 701.24, 121.1): every player
 * answers in turn order before anything is done (`playersMay`); each who accepted puts their hand and graveyard into their library and shuffles it (a commander may go to the command zone,
 * CR 903.9a); only then do the players who accepted draw (`actedThisWay` `accepted`), as the second sentence comes after every shuffle.
 */
const EACH_PLAYER_MAY_SHUFFLE_HAND_GRAVEYARD_DRAWS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerMayShuffleHandGraveyardDraws',
  id: 'lower.each-player-may-shuffle-hand-graveyard-draws',
  needs: [
    'effect:playersMay',
    'effect:moveToZone',
    'effect:shuffle',
    'effect:draw',
    'selector:each',
    'selector:actedThisWay',
  ],
  lower: (clause, ctx) => {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const shuffleIn: Effect = {
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: { zone: 'hand', controller: 'you' } },
          to: 'library',
        },
        {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you' } },
          to: 'library',
        },
        { kind: 'shuffle', player: { kind: 'you' } },
      ],
    };
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'eachPlayer' },
          runsAs: 'chooser',
          effect: shuffleIn,
        },
        { kind: 'draw', player: { kind: 'actedThisWay', act: 'accepted' }, count: count.value },
      ],
      rule: clause.rule,
    };
  },
};

export const STACK_SPELLS_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COPY_THIS_SPELL_TWICE,
  EACH_PLAYER_SHUFFLES_HAND_GRAVEYARD_DRAWS,
  EACH_PLAYER_MAY_SHUFFLE_HAND_GRAVEYARD_DRAWS,
  EACH_PLAYER_SHUFFLES_GRAVEYARD,
  EACH_PLAYER_SHUFFLES_HAND_DRAWS_THAT_MANY,
];
