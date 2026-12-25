/**
 * SYNTHETIC CARDS FOR THE ARCANE WIZARDRY DECK, GROUP D. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of: a target chosen by the player whose upkeep it is (`chosenBy` 'triggerPlayer' on an upkeep trigger), an exile-and-play-free ability that counts every
 * player's spells (`spellsCastThisTurn` with `everySeat`), and "Exile X cards from your graveyard" as the only X of a cost. Names start with "SYNTHETIC "; oracleId is null.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_ARCANE_WIZARDRY_D_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Upkeep Maw',
    manaCost: ['3', 'B'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 4,
    toughness: 3,
    oracleText:
      "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of their choice. It can't be regenerated.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'each' },
        targets: [
          {
            id: 't1',
            chosenBy: 'triggerPlayer',
            what: {
              kind: 'object',
              filter: {
                zone: 'battlefield',
                types: ['creature'],
                notTypes: ['artifact'],
                controller: 'triggerPlayer',
              },
            },
          },
        ],
        effect: {
          kind: 'destroy',
          objects: { kind: 'target', id: 't1' },
          cantBeRegenerated: true,
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Mind Spiller',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText:
      '{U}, {T}, Sacrifice this creature: Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn. Until end of turn, you may play lands and cast spells from among cards exiled this way without paying their mana costs.',
    abilities: [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['U'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { kind: 'this' } },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'shuffle', player: { kind: 'you' } },
            {
              kind: 'exileTop',
              count: { kind: 'sum', of: [1, { kind: 'spellsCastThisTurn', everySeat: true }] },
            },
            {
              kind: 'mayPlay',
              objects: { kind: 'moved' },
              lasts: 'endOfTurn',
              free: true,
            },
          ],
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Grave Shrinker',
    manaCost: ['U', 'B'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U', 'B'],
    colorIdentity: ['U', 'B'],
    power: 2,
    toughness: 2,
    oracleText:
      '{B}, {T}, Exile X cards from your graveyard: Target creature gets -X/-X until end of turn.',
    abilities: [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['B'] },
          { kind: 'tap' },
          { kind: 'exileFromGraveyard', filter: {}, count: 1, countX: true },
        ],
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'modifyPt',
          objects: { kind: 'target', id: 't1' },
          power: { kind: 'times', factor: -1, of: { kind: 'x' } },
          toughness: { kind: 'times', factor: -1, of: { kind: 'x' } },
          duration: 'untilEndOfTurn',
        },
      },
    ],
  }),
];
