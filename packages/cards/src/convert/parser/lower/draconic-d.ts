/**
 * Lowerings of `rules/effect/draconic-d.ts` (issue 215, group D).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/** "That player reveals their hand and discards all cards of that color" (CR 701.20a, 701.9, 105.2). */
const REVEAL_HAND_DISCARD_CHOSEN_COLOR: Lowering<IrClause, Effects> = {
  head: 'revealHandDiscardAllOfChosenColor',
  id: 'lower.reveal-hand-discard-chosen-color',
  needs: ['effect:discard', 'selector:discardRevealsHand', 'selector:chosenColor'],
  lower(clause, ctx) {
    const owner = arg(clause, 'player');
    if (owner?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(owner, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [
        {
          kind: 'discard',
          player: player.value,
          count: 0,
          hand: true,
          revealsHand: true,
          cards: { chosenColor: true },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Fortunate Few (CR 608.2c, 608.2d, 101.4, 701.8): each player in turn spares one nonland permanent they don't control, then the rest are destroyed. */
const EACH_PLAYER_SPARES_ONE_DESTROY_REST: Lowering<IrClause, Effects> = {
  head: 'eachPlayerSparesOneDestroyRest',
  id: 'lower.each-player-spares-one-destroy-rest',
  needs: [
    'effect:chooseObjects',
    'selector:chooseObjectsUnchosen',
    'effect:destroy',
    'selector:chosen',
  ],
  lower(clause) {
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: 'spared',
        filter: { notTypes: ['land'], controller: 'opponent' },
        count: 1,
        exactly: true,
        perPlayer: true,
        startingWithYou: true,
        byChoosingPlayer: true,
        unchosen: true,
      },
      {
        kind: 'destroy',
        objects: {
          kind: 'each',
          filter: { notTypes: ['land'] },
          except: { kind: 'chosen', id: 'spared' },
        },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** Scion of the Ur-Dragon (CR 701.23, 707.2, 514.2): the card found goes to the graveyard and the permanent is a copy of it until end of turn, if it got there. */
const SEARCH_CREATURE_GRAVEYARD_BECOME_COPY: Lowering<IrClause, Effects> = {
  head: 'searchCreatureGraveyardBecomeCopy',
  id: 'lower.search-creature-graveyard-become-copy',
  needs: ['effect:search', 'effect:becomeCopy', 'selector:moved', 'selector:this'],
  lower(clause, ctx) {
    const type = arg(clause, 'type');
    if (ctx.owner !== 'ability' || type?.kind !== 'name') return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'search',
        player: { kind: 'you' },
        filter: {
          subtypes: [type.name],
          anyOf: (
            ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'] as const
          ).map((t) => ({ types: [t] })),
        },
        max: 1,
        destinations: [{ zone: 'graveyard', count: 1 }],
        reveal: false,
        shuffle: true,
      },
      {
        kind: 'conditional',
        condition: {
          kind: 'objectMatches',
          of: { kind: 'moved' },
          filter: {},
          inZone: 'graveyard',
        },
        effect: {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'moved' },
          duration: 'untilEndOfTurn',
        },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const DRACONIC_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_HAND_DISCARD_CHOSEN_COLOR,
  EACH_PLAYER_SPARES_ONE_DESTROY_REST,
  SEARCH_CREATURE_GRAVEYARD_BECOME_COPY,
];
