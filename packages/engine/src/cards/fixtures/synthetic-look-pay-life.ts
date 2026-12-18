/**
 * SYNTHETIC CARDS FOR "LOOK AT THE TOP N CARDS OF YOUR LIBRARY. FOR EACH CARD, PUT THAT CARD INTO YOUR GRAVEYARD UNLESS YOU PAY L LIFE. THEN PUT THE REST INTO YOUR HAND." (CR 701.20e,
 * 119.4, 608.2c). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `lookAtTop.take.payLife`: the sorcery is the spell as the engine runs it (the grammar's reading of the real text is compared with it), and the
 * creature has a trigger on "you lose life" to count the payments one by one. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not
 * Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_LOOK_PAY_LIFE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Life Bargain',
    manaCost: ['2', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand.',
    spell: {
      effect: {
        kind: 'lookAtTop',
        count: 5,
        take: { filter: {}, max: 5, to: 'hand', hidden: true, payLife: 2 },
        rest: 'graveyard',
      },
    },
  }),
  // "Whenever you lose life, put a +1/+1 counter on this creature." (CR 119.3, 603.2): one trigger for each payment of life.
  singleFace({
    name: 'SYNTHETIC Life Watcher',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'Whenever you lose life, put a +1/+1 counter on this creature.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'lifeLost', who: 'you' },
        effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
      },
    ],
  }),
];
