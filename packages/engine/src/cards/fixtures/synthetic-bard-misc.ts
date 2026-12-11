/**
 * SYNTHETIC CARDS FOR THE BARD DECK SUPPORT ISSUE (MISCELLANEOUS CARDS). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what was added to the engine: the cards a player exiles from the top of their library until their total mana value reaches a number
 * (`exileUntilFound` with `totalManaValue`, CR 701.13, 202.3). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of
 * these is the definition of a real card (the real ones are read from the golden corpus by the grammar, and have the same abilities).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_BARD_MISC_LIST: readonly CardDefinition[] = [
  // "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater."
  singleFace({
    name: 'SYNTHETIC Total Value Laughter',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater.',
    spell: {
      effect: {
        kind: 'exileUntilFound',
        players: { kind: 'eachOpponent' },
        filter: {},
        totalManaValue: 6,
      },
    },
  }),
  // "When this enchantment enters, you become the monarch. At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills
  //  ten cards instead."
  singleFace({
    name: 'SYNTHETIC Court of Mills',
    manaCost: ['1', 'U', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "When this enchantment enters, you become the monarch. At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills ten cards instead.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'becomeMonarch', player: { kind: 'you' } },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' }, anyNumber: true }],
        effect: {
          kind: 'conditional',
          condition: {
            kind: 'playerHasDesignation',
            player: { kind: 'you' },
            designation: 'monarch',
          },
          effect: { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 10 },
          else: { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 2 },
        },
      },
    ],
  }),
  // "Vigilance
  //  {1}, {T}: Copy target activated or triggered ability you control from a creature source. You may choose new targets for the copy."
  singleFace({
    name: 'SYNTHETIC Creature Echo',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Human', 'Hero'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText:
      '{1}, {T}: Copy target activated or triggered ability you control from a creature source. You may choose new targets for the copy.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'vigilance' } },
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: {
                zone: 'stack',
                controller: 'you',
                stackKind: 'ability',
                abilitySource: { types: ['creature'] },
              },
            },
          },
        ],
        effect: { kind: 'copySpell', spell: { kind: 'target', id: 't1' }, newTargets: 'may' },
      },
    ],
  }),
  // "{T}: ~ deals 1 damage to target player." (an activated ability of a creature, for the copy of an ability from a creature source)
  singleFace({
    name: 'SYNTHETIC Pricking Goblin',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Goblin'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: '{T}: ~ deals 1 damage to target player.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "Enchant creature
  //  When this Aura enters, draw two cards.
  //  Enchanted creature has \"You have no maximum hand size\" and \"Whenever this creature attacks, if you have ten or more cards in hand, it gets +10/+10 until end of turn.\""
  singleFace({
    name: 'SYNTHETIC Rage Aura',
    manaCost: ['2', 'U'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Enchant creature\nWhen this Aura enters, draw two cards.\nEnchanted creature has "You have no maximum hand size" and "Whenever this creature attacks, if you have ten or more cards in hand, it gets +10/+10 until end of turn."',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: 'attached', types: ['creature'] },
          ability: { kind: 'static', static: { kind: 'noMaximumHandSize' } },
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: 'attached', types: ['creature'] },
          ability: {
            kind: 'triggered',
            trigger: { kind: 'attacks', what: { kind: 'this' } },
            effect: {
              kind: 'modifyPt',
              objects: { kind: 'this' },
              power: 10,
              toughness: 10,
              duration: 'untilEndOfTurn',
            },
            interveningIf: {
              kind: 'amountIs',
              amount: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
              compare: { cmp: 'atLeast', value: 10 },
            },
          },
        },
      },
    ],
  }),
];
