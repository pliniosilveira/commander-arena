/**
 * SYNTHETIC CARD FOR "WHEN YOU LOSE CONTROL OF THIS" AND "PREVENT THAT DAMAGE AND AN OPPONENT OF YOUR CHOICE GAINS CONTROL OF IT". NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of the trigger `losesControlOfThis` and of the prevention rider `giveControlToOpponent` (CR 613.1b, 615.5, 603.2). The wording describes what the AST does; it is not
 * Oracle text and the card is not the definition of any real card. The name starts with "SYNTHETIC "; oracleId is null.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_BETRAYER_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Betrayer',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 5,
    toughness: 1,
    oracleText:
      'When you lose control of this creature, draw two cards. If damage would be dealt to this creature, prevent that damage and an opponent of your choice gains control of it.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'losesControlOfThis' },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      },
      {
        kind: 'static',
        static: {
          kind: 'preventDamageToThis',
          subject: { kind: 'this' },
          scope: 'all',
          giveControlToOpponent: true,
        },
      },
    ],
  }),
];
