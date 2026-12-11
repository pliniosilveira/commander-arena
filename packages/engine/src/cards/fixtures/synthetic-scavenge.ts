/**
 * SYNTHETIC CARDS FOR SCAVENGE (CR 702.97a). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Scavenge keyword ("[Cost], Exile this card from your graveyard: Put a number of +1/+1 counters equal to the power of the card you exiled on target
 * creature. Activate only as a sorcery"): a card with a fixed power and a Vehicle whose power is a characteristic-defining ability (the shape of Dodgy Jalopy).
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const scavenge = (...symbols: string[]): Ability => ({
  kind: 'keyword',
  keyword: { kind: 'scavenge', cost: [{ kind: 'mana', symbols }] },
});

export const SYNTHETIC_SCAVENGE_LIST: readonly CardDefinition[] = [
  // A green 3/2 with Scavenge {1}{G}: a fixed power of 3.
  singleFace({
    name: 'SYNTHETIC Scavenge Brute',
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Beast'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 3,
    toughness: 2,
    oracleText: 'Scavenge {1}{G}',
    abilities: [scavenge('1', 'G')],
  }),
  // The shape of Dodgy Jalopy: a Vehicle whose power is the greatest mana value among creatures you control, with Scavenge {2}{G}.
  singleFace({
    name: 'SYNTHETIC Scavenge Jalopy',
    manaCost: ['2', 'G'],
    types: ['artifact'],
    subtypes: ['Vehicle'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: '*',
    toughness: 5,
    oracleText:
      "~'s power is equal to the greatest mana value among creatures you control.\nScavenge {2}{G}",
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'characteristicPt',
          power: {
            kind: 'greatestManaValueAmong',
            filter: { types: ['creature'], controller: 'you' },
          },
        },
      },
      scavenge('2', 'G'),
    ],
  }),
  // A creature with no printed power in the graveyard for the "no creatures" case is the Jalopy itself; these two give mana values 1 and 4 on the battlefield.
  singleFace({
    name: 'SYNTHETIC Scavenge Cheap Elf',
    manaCost: ['G'],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Scavenge Big Elk',
    manaCost: ['3', 'G'],
    types: ['creature'],
    subtypes: ['Elk'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 4,
    toughness: 4,
    oracleText: '',
    abilities: [],
  }),
];
