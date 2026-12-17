/**
 * Clause lowerings of "each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the
 * battlefield" (Living Death; CR 404.1, 608.2c, 400.7j, 110.2). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter, playerSelectorOf } from './nouns';
import type { LowerContext, Lowering } from './types';

/**
 * "Each player exiles all creature cards from their graveyard": the engine's `exile` of every card the filter names in every graveyard (each player's own cards are in their own
 * graveyard, so with each player named that is all of them). What it exiled is `moved` for the instructions after it, and `ctx.exiledOwnGraveyards` lets "puts all cards they exiled this
 * way onto the battlefield" say so.
 */
export const EXILE_OWN_GRAVEYARD_CARDS: Lowering<IrClause, Effects> = {
  head: 'exileOwnGraveyardCards',
  id: 'lower.exile-own-graveyard-cards',
  needs: ['effect:exile', 'selector:each'],
  lower(clause) {
    const who = arg(clause, 'player');
    const what = arg(clause, 'objects');
    if (who?.kind !== 'noun' || who.det !== 'eachPlayer' || what?.kind !== 'noun') {
      return failure(clause);
    }
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    if (filter.value.zone !== 'graveyard' || filter.value.controller !== undefined) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [{ kind: 'exile', objects: { kind: 'each', filter: filter.value } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player puts all cards they exiled this way onto the battlefield": the engine's `moveToZone` of `moved` to the battlefield, each card under its owner's control, which is the
 * player who exiled it from their own graveyard (CR 110.2). Read only when the cards of the exile before it in the same text are what `moved` names (`ctx.exiledOwnGraveyards`); a
 * sacrifice between the two does not change what `moved` is, so a creature a replacement effect exiles instead of letting it die is not one of them.
 */
export const PUT_EXILED_CARDS_THIS_WAY: Lowering<IrClause, Effects> = {
  head: 'putExiledCardsThisWay',
  id: 'lower.put-exiled-cards-this-way',
  needs: ['effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun' || who.det !== 'eachPlayer' || !ctx.exiledOwnGraveyards) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'owner' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target player exiles a card from their graveyard" (Relic of Progenitus; CR 701.13, 101.4): the engine's `exileOwnGraveyardCard` of the players the subject names (a chosen
 * player, each opponent, ...), each choosing a card of their own graveyard as it resolves.
 */
/** What `ctx.exiledRef` holds after a player exiled a card from their hand: the card is what "that card" names (no target of the text names it). */
const OWN_HAND_EXILE = 'own-hand-exile';

export const EXILE_OWN_GRAVEYARD_CARD: Lowering<IrClause, Effects> = {
  head: 'exileOwnGraveyardCard',
  id: 'lower.exile-own-graveyard-card',
  needs: ['effect:exileOwnGraveyardCard'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(who, ctx);
    if (!players.ok) return players;
    return {
      ok: true,
      value: [{ kind: 'exileOwnGraveyardCard', players: players.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "Target player draws a card, then exiles a card from their hand" (Arcane Artisan; CR 701.13, 402.1, 101.4): the engine's `exileOwnHandCard` of the players the subject names, each
 * choosing a card of their own hand as it resolves. The card exiled is "that card" of the instructions after it, which the engine names `moved`.
 */
export const EXILE_OWN_HAND_CARD: Lowering<IrClause, Effects> = {
  head: 'exileOwnHandCard',
  id: 'lower.exile-own-hand-card',
  needs: ['effect:exileOwnHandCard'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(who, ctx);
    if (!players.ok) return players;
    // "If a creature card is exiled this way" and "a copy of that card" read the card this instruction exiled, as they read the one an exile of the text names.
    ctx.exiledRef = OWN_HAND_EXILE;
    ctx.chosenExiled = true;
    return {
      ok: true,
      value: [{ kind: 'exileOwnHandCard', players: players.value }],
      rule: clause.rule,
    };
  },
};

/**
 * Whether the cards the last exile of "each player exiles all ... from their graveyard" exiled are still what `moved` names after this clause: true right after that exile, kept
 * through a sacrifice (which does not change `moved`), false after any other instruction that moves, destroys or exiles objects.
 */
export function noteExiledOwnGraveyards(
  clause: IrClause,
  effects: readonly Effect[],
  ctx: LowerContext,
): void {
  if (clause.verb === 'exileOwnGraveyardCards') {
    ctx.exiledOwnGraveyards = true;
    return;
  }
  if (effects.some((e) => ['moveToZone', 'destroy', 'exile'].includes(e.kind))) {
    ctx.exiledOwnGraveyards = false;
  }
}

/**
 * "Target player returns a creature card from their graveyard to their hand" (Obscura Confluence; CR 608.2d, 400.3): each player the subject names, as themselves, chooses a card of the
 * kind in their own graveyard (a card must be chosen when they have one) and puts it into their hand. The engine's `forEachPlayer` that runs as each player, around a `moveToZone` of a chosen card.
 */
export const PLAYER_RETURNS_OWN_CARD: Lowering<IrClause, Effects> = {
  head: 'playerReturnsOwnCard',
  id: 'lower.player-returns-own-card',
  needs: ['effect:forEachPlayer', 'effect:moveToZone', 'selector:choose'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    const what = arg(clause, 'objects');
    if (who?.kind !== 'noun' || what?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(who, ctx);
    if (!players.ok) return players;
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    if (filter.value.zone !== 'graveyard') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: players.value,
          runsAs: 'each',
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'choose', filter: filter.value, count: 1 },
            to: 'hand',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target player returns each commander they control from the battlefield to the command zone" (Leadership Vacuum; CR 903.9, 400.3): the engine's `forEachPlayer` that runs as the player the
 * subject names, around a `moveToZone` of each commander on the battlefield that player controls (each goes to the command zone of its owner, no commander tax is added).
 */
export const PLAYER_RETURNS_COMMANDERS: Lowering<IrClause, Effects> = {
  head: 'playerReturnsCommanders',
  id: 'lower.player-returns-commanders',
  needs: [
    'effect:forEachPlayer',
    'effect:moveToZone',
    'selector:each',
    'ability:moveToCommandZone',
  ],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(who, ctx);
    if (!players.ok) return players;
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: players.value,
          runsAs: 'each',
          effect: {
            kind: 'moveToZone',
            objects: {
              kind: 'each',
              filter: { zone: 'battlefield', commander: true, controller: 'you' },
            },
            to: 'command',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILE_OWN_GRAVEYARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_OWN_GRAVEYARD_CARDS,
  EXILE_OWN_GRAVEYARD_CARD,
  EXILE_OWN_HAND_CARD,
  PUT_EXILED_CARDS_THIS_WAY,
  PLAYER_RETURNS_OWN_CARD,
  PLAYER_RETURNS_COMMANDERS,
];
