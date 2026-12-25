/**
 * SYNTHETIC HEAVENLY INFERNO (GROUP B) CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `abilityActivatedTimes` with a delayed sacrifice of the source. Names start with "SYNTHETIC "; oracleId is null. The text describes what the
 * AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_HEAVENLY_B_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Overheating Whelp',
    manaCost: ['2', 'R', 'R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 3,
    oracleText:
      '{R}: +1/+0 until end of turn. Fourth activation this turn or later: sacrifice it at the next end step.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['R'] }],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'modifyPt',
              objects: { kind: 'this' },
              power: 1,
              toughness: 0,
              duration: 'untilEndOfTurn',
            },
            {
              kind: 'conditional',
              condition: { kind: 'abilityActivatedTimes', atLeast: 4 },
              effect: {
                kind: 'delayedTrigger',
                at: { step: 'endStep', whose: 'each' },
                effect: { kind: 'sacrifice', objects: { kind: 'this' } },
              },
            },
          ],
        },
      },
    ],
  }),
];
