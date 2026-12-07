/**
 * SYNTHETIC CARDS FOR THE RECORD OF SPELLS CAST BY NAME (DECK 20 WAYS TO WIN, GROUP 8). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what group 8 added to the engine: `GameState.spellsCastThisGame` and the condition `castAnotherSameNameThisGame` ("if you've cast another spell named ~ this
 * game", CR 601.2i), and a resolving spell that puts itself into its owner's library seventh from the top (CR 401.7, 608.2n). Names start with "SYNTHETIC "; oracleId is null.
 * The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SECOND_SUN_LIST: readonly CardDefinition[] = [
  // "If this spell was cast from your hand and you've cast another spell named ~ this game, you win the game. Otherwise, put ~ into its owner's library seventh from the top and you gain 7 life."
  singleFace({
    name: 'SYNTHETIC Twin Sun',
    manaCost: ['7', 'W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      "If this spell was cast from your hand and you've cast another spell named SYNTHETIC Twin Sun this game, you win the game. Otherwise, put SYNTHETIC Twin Sun into its owner's library seventh from the top and you gain 7 life.",
    spell: {
      effect: {
        kind: 'conditional',
        condition: {
          kind: 'and',
          terms: [{ kind: 'castFromZone', zone: 'hand' }, { kind: 'castAnotherSameNameThisGame' }],
        },
        effect: { kind: 'winGame', player: { kind: 'you' } },
        else: {
          kind: 'sequence',
          effects: [
            { kind: 'moveToZone', objects: { kind: 'thisSpell' }, to: 'library', position: 7 },
            { kind: 'gainLife', player: { kind: 'you' }, amount: 7 },
          ],
        },
      },
    },
  }),
];
