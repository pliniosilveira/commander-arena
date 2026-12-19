/**
 * SYNTHETIC CARDS FOR "AS THIS CREATURE ENTERS, IT BECOMES YOUR CHOICE OF ...". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of an `asEntersChoose` of `option` with `becomes` (CR 614.12a, 613.2a, 707.2, 208.2b): the chosen form is a copiable effect of layer 1a. Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_ENTERS_BECOME_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Shifting Ooze',
    manaCost: ['2', 'U'],
    types: ['creature'],
    subtypes: ['Ooze'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: '*',
    toughness: '*',
    oracleText:
      'As this creature enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'asEntersChoose',
          what: 'option',
          options: [
            '3/3 creature with flying',
            '2/5 creature with vigilance',
            '0/12 creature with defender',
          ],
          becomes: [
            { power: 3, toughness: 3, keywords: [{ kind: 'flying' }] },
            { power: 2, toughness: 5, keywords: [{ kind: 'vigilance' }] },
            { power: 0, toughness: 12, keywords: [{ kind: 'defender' }] },
          ],
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Mirror Ooze',
    manaCost: ['3', 'U'],
    types: ['creature'],
    subtypes: ['Ooze'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 0,
    toughness: 0,
    oracleText: 'You may have this creature enter as a copy of any creature on the battlefield.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersAsCopy',
          what: { types: ['creature'] },
          optional: true,
          duration: 'permanent',
        },
      },
    ],
  }),
];
