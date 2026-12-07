/**
 * SYNTHETIC CARD FOR A CREATURE THAT HAS A PLAYER CHOSEN AT RANDOM EXILE AN INSTANT OR SORCERY CARD AND CASTS A COPY OF IT. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of Wildfire Devils (issue 156): "When this creature enters, choose a player at random. That player exiles an instant or sorcery card from their graveyard.
 * Copy that card. You may cast the copy without paying its mana cost." (`choosePlayer` among the players at random, `exileOwnGraveyardCard` of `chosenPlayer` with a filter,
 * `copyCardAndCast` of `moved`; CR 701.13, 102.2, 608.2d, 707.12, 608.2g). Name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle
 * text, and it is not the definition of a real card (the real one is read from the golden corpus by the grammar and has the same abilities).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_WILDFIRE_DEVILS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Random Exile Devils',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Devil'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 3,
    toughness: 3,
    oracleText:
      'When this creature enters, choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy without paying its mana cost.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'choosePlayer', among: 'player', random: true },
            {
              kind: 'exileOwnGraveyardCard',
              players: { kind: 'chosenPlayer' },
              filter: {
                zone: 'graveyard',
                anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
              },
            },
            { kind: 'copyCardAndCast', objects: { kind: 'moved' } },
          ],
        },
      },
    ],
  }),
];
