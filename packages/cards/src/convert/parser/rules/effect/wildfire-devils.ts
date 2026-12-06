/**
 * Effect rules of Wildfire Devils (issue 156): "Choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy
 * without paying its mana cost." One rule for each sentence; the lowerings (`lower/wildfire-devils.ts`) only read them in that order (the chosen player, the card they exiled, the copy).
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.choose-player-at-random`: "choose a player at random" (CR 701.13, 102.2, 608.2d): any player still in the game, the controller included; the sentences after it say "that player".
 * Not read: "choose an opponent at random" (`effect.choose-opponent-at-random`), "choose a player" (the controller chooses), "choose two players at random", a missing "at random", more words after.
 */
export const EFFECT_CHOOSE_PLAYER_AT_RANDOM = defineRule<Clauses>({
  id: 'effect.choose-player-at-random',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 701.13 (Randomize)',
    'CR 102.2 (Players and Opponents)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['choose a player at random', 'Choose a player at random'],
  rejects: [
    'choose a player',
    'choose an opponent at random',
    'choose two players at random',
    'choose a player at random and draw a card',
    'choose players at random',
    'choose a player at randomly',
  ],
  parse: single(
    'effect.choose-player-at-random',
    pattern(new RegExp(`choose a player at random${BOUNDARY}`, 'iu')),
    () => ({ verb: 'choosePlayerAtRandom', args: {} }),
  ),
});

/**
 * `effect.chosen-player-exiles-instant-or-sorcery`: "that player exiles an instant or sorcery card from their graveyard" (CR 701.13, 404.1, 608.2d): the player an earlier choice named
 * chooses one of the instant and sorcery cards of their own graveyard and exiles it. Not read: another card type, a count ("two cards"), another zone, "all", "up to one", "you",
 * "each player", more words after.
 */
export const EFFECT_CHOSEN_PLAYER_EXILES_INSTANT_OR_SORCERY = defineRule<Clauses>({
  id: 'effect.chosen-player-exiles-instant-or-sorcery',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 404.1 (Graveyard)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'that player exiles an instant or sorcery card from their graveyard',
    'That player exiles an instant or sorcery card from their graveyard',
  ],
  rejects: [
    'that player exiles an instant card from their graveyard',
    'that player exiles two instant or sorcery cards from their graveyard',
    'that player exiles all instant or sorcery cards from their graveyard',
    'that player exiles up to one instant or sorcery card from their graveyard',
    'that player exiles an instant or sorcery card from your graveyard',
    'that player exiles an instant or sorcery card from their hand',
    'that player exiles an instant or sorcery card from their graveyard and draws a card',
    'each player exiles an instant or sorcery card from their graveyard',
    'that player exiles an instant or sorcery card',
  ],
  parse: single(
    'effect.chosen-player-exiles-instant-or-sorcery',
    pattern(
      new RegExp(
        `that player exiles an instant or sorcery card from their graveyard${BOUNDARY}`,
        'iu',
      ),
    ),
    () => ({ verb: 'chosenPlayerExilesInstantOrSorcery', args: {} }),
  ),
});

/**
 * `effect.copy-that-card-and-cast`: "copy that card. you may cast the copy without paying its mana cost" (CR 707.12, 608.2g, 118.9): the copy of the card the sentence before exiled,
 * cast by the controller of the ability. The two sentences are one instruction (`segment.ts` keeps them together). Not read: "it", "that spell", a copy that is not cast, a cost, "must",
 * more words after.
 */
export const EFFECT_COPY_THAT_CARD_AND_CAST = defineRule<Clauses>({
  id: 'effect.copy-that-card-and-cast',
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.12 (Copying Objects)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    'copy that card. you may cast the copy without paying its mana cost',
    'Copy that card. You may cast the copy without paying its mana cost',
  ],
  rejects: [
    'copy that card',
    'copy that card. you may cast the copy',
    'copy that card. you may cast it without paying its mana cost',
    'copy that card. you must cast the copy without paying its mana cost',
    'copy that card. you may cast the copy by paying its mana cost',
    'copy that card. you may cast the copy without paying its mana cost and draw a card',
    'copy it. you may cast the copy without paying its mana cost',
    'copy that spell. you may cast the copy without paying its mana cost',
  ],
  parse: single(
    'effect.copy-that-card-and-cast',
    pattern(
      new RegExp(
        `copy that card\\. you may cast the copy without paying its mana cost${BOUNDARY}`,
        'iu',
      ),
    ),
    () => ({ verb: 'copyChosenPlayersCard', args: {} }),
  ),
});

/** Quiet: they start like rules that read other lines ("choose ...", "that ...", "copy ...") and must leave those where they were. */
export const WILDFIRE_DEVILS_EFFECT_RULES = [
  quietly(EFFECT_CHOOSE_PLAYER_AT_RANDOM),
  quietly(EFFECT_CHOSEN_PLAYER_EXILES_INSTANT_OR_SORCERY),
  quietly(EFFECT_COPY_THAT_CARD_AND_CAST),
];
