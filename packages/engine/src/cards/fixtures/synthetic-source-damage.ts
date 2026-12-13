/**
 * SYNTHETIC CARDS FOR THE TRIGGER `sourceDealsDamage` (Ghyrson Starn, Kelermorph; The Red Terror). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "Whenever another source you control deals exactly 1 damage to a permanent or player, this creature deals 2 damage to that permanent or player"
 * and "Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on this creature". Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SOURCE_DAMAGE_LIST: readonly CardDefinition[] = [
  // "Whenever another source you control deals exactly 1 damage to a permanent or player, this creature deals 2 damage to that permanent or player."
  singleFace({
    name: 'SYNTHETIC Echo Gunner',
    manaCost: ['1', 'U', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['U', 'R'],
    colorIdentity: ['U', 'R'],
    power: 3,
    toughness: 2,
    oracleText:
      'Whenever another source you control deals exactly 1 damage to a permanent or player, this creature deals 2 damage to that permanent or player.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'sourceDealsDamage', by: 'you', another: true, exactly: 1 },
        effect: { kind: 'dealDamage', amount: 2, to: { kind: 'triggerDamagedRecipient' } },
      },
    ],
  }),
  // "Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on this creature."
  singleFace({
    name: 'SYNTHETIC Crimson Grower',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Tyranid'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 4,
    toughness: 3,
    oracleText:
      'Whenever a red source you control deals damage to one or more permanents and/or players, put a +1/+1 counter on this creature.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'sourceDealsDamage', by: 'you', colors: ['R'], batch: true },
        effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
      },
    ],
  }),
  // "{T}: This creature deals 1 damage to any target." (a red source)
  singleFace({
    name: 'SYNTHETIC Red Ticker',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: '{T}: This creature deals 1 damage to any target.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "{T}: This creature deals 1 damage to any target." (a white source)
  singleFace({
    name: 'SYNTHETIC White Ticker',
    manaCost: ['W'],
    types: ['creature'],
    subtypes: ['Cleric'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText: '{T}: This creature deals 1 damage to any target.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "This spell deals 1 damage to each creature." (a red source, several recipients at once)
  singleFace({
    name: 'SYNTHETIC Sweeping Spark',
    manaCost: ['1', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'This spell deals 1 damage to each creature.',
    spell: {
      effect: {
        kind: 'dealDamage',
        amount: 1,
        to: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    },
  }),
];
