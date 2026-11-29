/**
 * SYNTHETIC CARDS FOR LEVELER CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Level up (CR 702.87) and the level symbols of a leveler card (CR 711): the keyword, the abilities and the base power and toughness a level symbol gates behind
 * level counters, and the power and toughness of the uppermost box. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { TokenDefinition } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "A 3/3 green Elephant creature token". */
const ELEPHANT: TokenDefinition = {
  name: 'Elephant',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Elephant'],
  colors: ['G'],
  power: 3,
  toughness: 3,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

const pt = (power: number, toughness: number) =>
  ({
    kind: 'static',
    static: { kind: 'setPt', subject: { kind: 'this' }, power, toughness },
  }) as const;

export const SYNTHETIC_LEVELER_LIST: readonly CardDefinition[] = [
  // "Level up {1}{G}. LEVEL 2-4: Flying, 3/3. LEVEL 5+: Flying, {T}: Create a 3/3 green Elephant creature token, 4/4." The printed power and toughness are 1/1.
  {
    ...singleFace({
      name: 'SYNTHETIC Leveler',
      manaCost: ['1', 'G'],
      types: ['creature'],
      subtypes: ['Human', 'Shaman'],
      colors: ['G'],
      colorIdentity: ['G'],
      power: 1,
      toughness: 1,
      oracleText:
        'Level up {1}{G}\nLEVEL 2-4\n3/3\nFlying\nLEVEL 5+\n4/4\nFlying\n{T}: Create a 3/3 green Elephant creature token.',
      abilities: [
        {
          kind: 'keyword',
          keyword: { kind: 'levelUp', cost: [{ kind: 'mana', symbols: ['1', 'G'] }] },
        },
        {
          kind: 'levelBand',
          min: 2,
          max: 4,
          abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }, pt(3, 3)],
        },
        {
          kind: 'levelBand',
          min: 5,
          abilities: [
            { kind: 'keyword', keyword: { kind: 'flying' } },
            {
              kind: 'activated',
              cost: [{ kind: 'tap' }],
              effect: {
                kind: 'createToken',
                token: { kind: 'custom', definition: ELEPHANT },
                count: 1,
              },
            },
            pt(4, 4),
          ],
        },
      ],
    }),
    layout: 'leveler',
  },
];
