/**
 * Effect rules of the Klingon Fury deck, Alexander, Ship's Fool: "{T}: Each player reveals the top card of their library, then draws a card. ~ deals X damage to a random opponent, where X is
 * the greatest mana value among cards revealed this way." The two sentences are two instructions of one ability (the engine's `thisWay` `revealedGreatest` joins them).
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.each-player-reveals-top-then-draws`: "each player reveals the top card of their library, then draws a card" (CR 701.20a: revealing shows the card to every player and it stays on
 * top, so the draw takes it; CR 121.1; CR 608.2c). The engine's `revealTopCard` of every player and a `draw` of one card for every player. Not read: another count of cards, another
 * library, "each opponent", a draw but one card, a sentence about the cards revealed after it (the rule of the counter, `effect.each-player-reveals-then-draws`, reads those).
 */
export const EFFECT_EACH_PLAYER_REVEALS_TOP_THEN_DRAWS = defineRule<Clauses>({
  id: 'effect.each-player-reveals-top-then-draws',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['each player reveals the top card of their library, then draws a card'],
  rejects: [
    'each player reveals the top two cards of their library, then draws a card',
    'each player reveals the top card of their library, then draws two cards',
    'each opponent reveals the top card of their library, then draws a card',
    'each player reveals the top card of your library, then draws a card',
    'each player reveals the top card of their library, then draws a card. For each nonland card revealed this way, put a +1/+1 counter on ~',
    'each player reveals the top card of their library, then draws a card and loses 1 life',
  ],
  parse: single(
    'effect.each-player-reveals-top-then-draws',
    pattern(
      /each player reveals the top card of their library, then draws a card(?![\p{L}\p{N}])(?!\.\s*For each)(?! and\b)/iu,
    ),
    () => ({ verb: 'eachPlayerRevealsTopThenDraws', args: {} }),
  ),
});

/**
 * `effect.damage-random-opponent-greatest-revealed`: "~ deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way" (CR 120.3, CR 101.4, CR
 * 202.3, CR 608.2c). The engine's `dealDamage` from the source to one opponent picked by the game's generator, for the greatest mana value among the cards an earlier `revealTopCard` of the
 * same text revealed (`thisWay` `revealedGreatest`). Not read: another recipient, "each opponent", a number, another measure ("total"), another verb ("exiled this way").
 */
export const EFFECT_DAMAGE_RANDOM_OPPONENT_GREATEST_REVEALED = defineRule<Clauses>({
  id: 'effect.damage-random-opponent-greatest-revealed',
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 101.4 (APNAP)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way',
  ],
  rejects: [
    '~ deals X damage to each opponent, where X is the greatest mana value among cards revealed this way',
    '~ deals X damage to a random opponent, where X is the total mana value of cards revealed this way',
    '~ deals X damage to a random opponent, where X is the greatest mana value among cards exiled this way',
    '~ deals 3 damage to a random opponent',
    '~ deals X damage to target opponent, where X is the greatest mana value among cards revealed this way',
    '~ deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way and you gain 1 life',
  ],
  parse: single(
    'effect.damage-random-opponent-greatest-revealed',
    pattern(
      /~ deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way(?![\p{L}\p{N}])(?! and\b)/iu,
    ),
    () => ({ verb: 'damageRandomOpponentGreatestRevealed', args: {} }),
  ),
});

export const ALEXANDER_EFFECT_RULES = [
  EFFECT_EACH_PLAYER_REVEALS_TOP_THEN_DRAWS,
  EFFECT_DAMAGE_RANDOM_OPPONENT_GREATEST_REVEALED,
];
