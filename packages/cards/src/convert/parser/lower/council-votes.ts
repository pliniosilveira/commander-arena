/**
 * Lowerings of the council cards of the Elven Council deck (issue 17): "Each player returns up to two cards from their graveyard to their hand" (Sail into the West) and the repeat of one
 * instruction "for each Redhorn Pass vote" (Travel Through Caradhras, `repeatFor`, applied by `lowerClause`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Each player returns up to two cards from their graveyard to their hand" (CR 101.4, 608.2d, 400.3): every player in turn order, as themselves, chooses none to two cards of their
 * own graveyard, which go to their hand. The engine's `forEachPlayer` with `runsAs: 'each'` of a `moveToZone` of a chosen card.
 */
export const EACH_PLAYER_RETURNS_UP_TO: Lowering<IrClause, Effects> = {
  head: 'eachPlayerReturnsUpTo',
  id: 'lower.each-player-returns-up-to',
  needs: ['effect:forEachPlayer', 'effect:moveToZone', 'selector:choose'],
  lower(clause) {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number') return failure(clause);
    const effect: Effect = {
      kind: 'forEachPlayer',
      players: { kind: 'eachPlayer' },
      runsAs: 'each',
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { zone: 'graveyard', controller: 'you' },
          count: count.value,
          optional: true,
        },
        to: 'hand',
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Each player returns each creature card from their graveyard to the battlefield" (Magister of Worth, CR 101.4, 400.3, 110.2a): every player in turn order, as themselves, puts every card of
 * the kind from their own graveyard onto the battlefield under their own control. The engine's one `moveToZone` of each such card of every graveyard, under its owner, so they all enter together.
 */
export const EACH_PLAYER_RETURNS_ALL: Lowering<IrClause, Effects> = {
  head: 'eachPlayerReturnsAll',
  id: 'lower.each-player-returns-all',
  needs: ['effect:moveToZone'],
  lower(clause) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    // Every graveyard's cards at once (CR 101.4: they are all put onto the battlefield at the same time), each under its owner.
    const { controller: _own, ...anyOwner } = filter.value;
    const effect: Effect = {
      kind: 'moveToZone',
      objects: { kind: 'each', filter: anyOwner },
      to: 'battlefield',
      controller: 'owner',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "That player returns a card from their graveyard to their hand" after "choose an opponent" (Skullwinder, CR 608.2d, 400.3): the player the `choosePlayer` before it chose, as themselves,
 * chooses a card of their own graveyard (not optional: a card must be returned when they have one), which goes to their hand. Refused with no such choice before it in the ability.
 */
export const CHOSEN_PLAYER_RETURNS_CARD: Lowering<IrClause, Effects> = {
  head: 'chosenPlayerReturnsCard',
  id: 'lower.chosen-player-returns-card',
  needs: ['effect:forEachPlayer', 'effect:moveToZone', 'selector:choose', 'selector:chosenPlayer'],
  lower(clause, ctx) {
    if (!ctx.choseAPlayer) return failure(clause);
    const effect: Effect = {
      kind: 'forEachPlayer',
      players: { kind: 'chosenPlayer' },
      runsAs: 'each',
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: { zone: 'graveyard', controller: 'you' },
          count: 1,
        },
        to: 'hand',
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Put a +1/+1 counter on your Ring-bearer" (CR 701.54e, 122.6): the engine's `addCounters` on the `ringBearer` object of the controller (nothing when they have none).
 */
export const ADD_COUNTERS_RING_BEARER: Lowering<IrClause, Effects> = {
  head: 'addCountersRingBearer',
  id: 'lower.add-counters-ring-bearer',
  needs: ['effect:addCounters', 'selector:ringBearer'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'counterSpec') return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const effect: Effect = {
      kind: 'addCounters',
      objects: { kind: 'ringBearer' },
      counter: counter.name,
      count: count.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const COUNCIL_VOTES_NEEDS: readonly FeatureRef[] = [
  'effect:forEachPlayer',
  'effect:moveToZone',
  'selector:choose',
  'effect:repeat',
  'effect:addCounters',
  'selector:ringBearer',
  'selector:chosenPlayer',
  'amount:votesFor',
];

/** "For each time vote, take an extra turn after this one." (Expropriate, CR 500.7): as many extra turns of the controller as the votes. */
const FOR_EACH_VOTE_EXTRA_TURN: Lowering<IrClause, Effects> = {
  head: 'forEachVoteExtraTurn',
  id: 'lower.for-each-vote-extra-turn',
  needs: ['effect:extraTurn', 'amount:votesFor'],
  lower(clause) {
    const option = arg(clause, 'option');
    if (option?.kind !== 'name') return failure(clause);
    const effect: Effect = {
      kind: 'extraTurn',
      player: { kind: 'you' },
      count: { kind: 'votesFor', option: option.name },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "For each money vote, choose a permanent owned by the voter and gain control of it." (Expropriate, CR 108.3, 613.1b): the choices of every vote, then the control for good. */
const FOR_EACH_VOTE_TAKE_OWNED: Lowering<IrClause, Effects> = {
  head: 'forEachVoteTakeOwned',
  id: 'lower.for-each-vote-take-owned',
  needs: ['effect:chooseObjects', 'effect:gainControl'],
  lower(clause) {
    const option = arg(clause, 'option');
    if (option?.kind !== 'name') return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: 'taken-by-vote',
        filter: { zone: 'battlefield' },
        count: 1,
        exactly: true,
        perVote: option.name,
        ownedByVoter: true,
      },
      {
        kind: 'gainControl',
        objects: { kind: 'chosen', id: 'taken-by-vote' },
        duration: 'permanent',
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const COUNCIL_VOTES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  FOR_EACH_VOTE_EXTRA_TURN,
  FOR_EACH_VOTE_TAKE_OWNED,
  EACH_PLAYER_RETURNS_UP_TO,
  EACH_PLAYER_RETURNS_ALL,
  CHOSEN_PLAYER_RETURNS_CARD,
  ADD_COUNTERS_RING_BEARER,
];
