/**
 * SYNTHETIC CARD FOR THE REVEAL AND PAY LIFE PROCESS. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of `revealTopPayLife`: "At the beginning of your upkeep, repeat the following process for each opponent in turn order. Reveal the top card of your library.
 * That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand." Name starts with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and this is not the definition of a real card.
 *
 * SYNTHETIC Sin Goad is invented for the tests of `revealTopAnyOpponentMay` (the Obeka deck, issue 1130); the real card, Sin Prodder, is read by the grammar in the tests of the cards
 * package.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_REVEAL_PAY_LIFE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Reveal Toll',
    manaCost: ['2', 'B'],
    types: ['enchantment'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "At the beginning of your upkeep, repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: { kind: 'revealTopPayLife', players: { kind: 'eachOpponent' } },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Sin Goad',
    manaCost: ['2', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "At the beginning of your upkeep, reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, this enchantment deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: { kind: 'revealTopAnyOpponentMay' },
      },
    ],
  }),
];
