/**
 * SYNTHETIC CARD FOR THE TESTS OF "CAST AS THOUGH IT HAD FLASH IF YOU PAY MORE". NOT A REAL MAGIC CARD.
 *
 * Written out by hand (the cards package checks that the grammar lowers the real Oracle text of Rout to this same shape): a sorcery that may be cast at instant speed
 * if {2} more is paid, and destroys all creatures without regeneration. The name starts with "SYNTHETIC "; oracleId is null; the text describes what the AST does.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_ROUT_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Rout Like',
    manaCost: ['3', 'W', 'W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'You may cast this spell as though it had flash if you pay {2} more to cast it.\nDestroy all creatures. They can’t be regenerated.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: { kind: 'this' },
          instantSpeedMana: [{ kind: 'mana', symbols: ['2'] }],
        },
      },
    ],
    spell: {
      effect: {
        kind: 'destroy',
        objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
        cantBeRegenerated: true,
      },
    },
  }),
];
