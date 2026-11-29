/**
 * SYNTHETIC SECRET-PLAYER CREATURE. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of a player chosen secretly as a permanent enters and revealed as a cost (`choosePlayer.secret`, the cost `revealChosenPlayer`, the exile of an attacker of that player
 * checked as the ability resolves, activated only once): the hidden state of the view and of the sample an agent plays on, and the agents. Names start with "SYNTHETIC "; oracleId is null.
 * The text describes what the AST does; it is not Oracle text. The parser test of the real card (`packages/cards/test/convert-grammar-engine-secret-player.test.ts`) reads the real Oracle
 * text and plays it.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SECRET_PLAYER_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Stalking Cat',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Cat'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 3,
    toughness: 3,
    oracleText:
      "When this creature enters, secretly choose an opponent.\nReveal the player you chose: Exile target creature that's attacking you if it's controlled by the chosen player. Activate only once.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'choosePlayer', among: 'opponent', secret: true },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'revealChosenPlayer' }],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], attackingYou: true },
            },
          },
        ],
        effect: {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: { kind: 'target', id: 't1' },
            filter: { controller: 'chosenPlayer' },
          },
          effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        },
        exhaust: true,
      },
    ],
  }),
];
