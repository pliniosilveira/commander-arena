/**
 * SYNTHETIC UNLEASH CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Unleash (CR 702.98a): a creature with unleash, a Dog that gives unleash to the other Dogs its controller has, and plain creatures to enter under
 * it. Names start with "SYNTHETIC "; oracleId is null; the text has the wording of the keyword, the numbers are invented.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const UNLEASH: Ability = { kind: 'keyword', keyword: { kind: 'unleash' } };

/** "Other Dogs you control have unleash." */
const DOGS_HAVE_UNLEASH: Ability = {
  kind: 'static',
  static: {
    kind: 'grantKeyword',
    subject: {
      kind: 'filter',
      filter: { types: ['creature'], subtypes: ['Dog'], controller: 'you' },
      other: true,
    },
    keyword: { kind: 'unleash' },
  },
};

const UNLEASH_TEXT =
  'Unleash (You may have this creature enter with a +1/+1 counter on it. It can’t block as long as it has a +1/+1 counter on it.)';

export const SYNTHETIC_UNLEASH_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Unleash Raider',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Goblin'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: UNLEASH_TEXT,
    abilities: [UNLEASH],
  }),
  singleFace({
    name: 'SYNTHETIC Unleash Pack Leader',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Dog'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 3,
    toughness: 3,
    oracleText: `${UNLEASH_TEXT}\nOther Dogs you control have unleash.`,
    abilities: [UNLEASH, DOGS_HAVE_UNLEASH],
  }),
  singleFace({
    name: 'SYNTHETIC Plain Dog',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Dog'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
  // "Whenever this creature attacks, add {R} for each attacking creature." (CR 508.1k, 106.1): every attacking creature counts, the source included.
  singleFace({
    name: 'SYNTHETIC Attack Mana Hound',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Dog'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: 'Whenever this creature attacks, add {R} for each attacking creature.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'addMana',
          mana: {
            kind: 'fixed',
            mana: ['R'],
            times: { kind: 'countOf', filter: { types: ['creature'], attacking: true } },
          },
        },
      },
    ],
  }),
];
