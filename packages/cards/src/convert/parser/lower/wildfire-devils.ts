/**
 * Lowerings of Wildfire Devils (issue 156): "Choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy without
 * paying its mana cost." The engine's `choosePlayer` among the players at random, `exileOwnGraveyardCard` of the chosen player with a filter, and `copyCardAndCast` of `moved`
 * (CR 701.13, 102.2, 608.2d, 707.12, 608.2g). Each one is only read after the one before it in the same text.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import { failure } from './clauses';
import type { Lowering } from './types';

/** What `ctx.exiledRef` holds after the exile of a chosen player's card: the card is what "that card" names (no target of the text names it). */
const CHOSEN_PLAYER_EXILE = 'chosen-player-exile';

const CHOOSE_PLAYER_AT_RANDOM: Lowering<IrClause, Effects> = {
  head: 'choosePlayerAtRandom',
  id: 'lower.choose-player-at-random',
  needs: ['effect:choosePlayer'],
  lower(clause, ctx) {
    ctx.choseAPlayer = true;
    ctx.choseRandomPlayer = true;
    const effect: Effect = { kind: 'choosePlayer', among: 'player', random: true };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const CHOSEN_PLAYER_EXILES_INSTANT_OR_SORCERY: Lowering<IrClause, Effects> = {
  head: 'chosenPlayerExilesInstantOrSorcery',
  id: 'lower.chosen-player-exiles-instant-or-sorcery',
  needs: ['effect:exileOwnGraveyardCard', 'selector:chosenPlayer'],
  lower(clause, ctx) {
    // "That player" is the player a choice before it in the same text named.
    if (!ctx.choseAPlayer) return failure(clause);
    ctx.exiledRef = CHOSEN_PLAYER_EXILE;
    const effect: Effect = {
      kind: 'exileOwnGraveyardCard',
      players: { kind: 'chosenPlayer' },
      filter: { zone: 'graveyard', anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const COPY_CHOSEN_PLAYERS_CARD: Lowering<IrClause, Effects> = {
  head: 'copyChosenPlayersCard',
  id: 'lower.copy-chosen-players-card',
  needs: ['effect:copyCardAndCast', 'selector:moved'],
  lower(clause, ctx) {
    // "That card" is the card the exile before it moved: the card a chosen player exiled (Wildfire Devils), or the target the text exiled (Flawless Forgery, CR 707.12).
    if (ctx.exiledRef === null || ctx.exiledRef === 'self') return failure(clause);
    const effect: Effect = { kind: 'copyCardAndCast', objects: { kind: 'moved' } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const WILDFIRE_DEVILS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_PLAYER_AT_RANDOM,
  CHOSEN_PLAYER_EXILES_INSTANT_OR_SORCERY,
  COPY_CHOSEN_PLAYERS_CARD,
];
