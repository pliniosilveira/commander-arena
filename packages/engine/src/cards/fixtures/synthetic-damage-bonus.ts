/**
 * SYNTHETIC CARDS FOR DAMAGE THAT IS INCREASED AS IT IS DEALT. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the replacement `damageBonus` (also its `noncombatOnly` and `opponentPlayersOnly`) (CR 614.1a: "If a red source you control would deal damage to an opponent or a permanent an
 * opponent controls, it deals that much damage plus 2 instead", and the same for a red or artifact source plus 1). The names, mana costs and types
 * follow no real card definition (the parser reads the real ones from their Oracle text, `packages/cards`); the power and toughness of the creatures are
 * INVENTED. Names start with "SYNTHETIC "; oracleId is null.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_DAMAGE_BONUS_LIST: readonly CardDefinition[] = [
  // "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead." (`multiplyDamageThisTurn`)
  singleFace({
    name: 'SYNTHETIC Triple Rite',
    manaCost: ['2', 'R', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "Damage can't be prevented this turn. If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead.",
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'damageCantBePreventedThisTurn' },
          {
            kind: 'multiplyDamageThisTurn',
            sources: { controller: 'you' },
            multiplier: 3,
            duration: 'untilEndOfTurn',
          },
        ],
      },
    },
  }),
  // "If a creature you control would deal damage to a permanent or player, it deals double that damage instead." (`damageDouble` of the creatures on the battlefield)
  singleFace({
    name: 'SYNTHETIC Brutal Rite',
    manaCost: ['2', 'R', 'R', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'If a creature you control would deal damage to a permanent or player, it deals double that damage instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageDouble',
          sources: { types: ['creature'], zone: 'battlefield', controller: 'you' },
        },
      },
    ],
  }),
  // "If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead."
  singleFace({
    name: 'SYNTHETIC Barbed Hall',
    manaCost: ['3', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { controller: 'you' },
          amount: 2,
          noncombatOnly: true,
          opponentPlayersOnly: true,
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Red Sovereign',
    manaCost: ['1', 'R', 'R', 'R'],
    types: ['creature'],
    subtypes: ['Dwarf'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 4,
    oracleText:
      'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { colors: ['R'], controller: 'you' },
          amount: 2,
        },
      },
    ],
  }),
  // "If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead." (`damageBonus` with `other`)
  singleFace({
    name: 'SYNTHETIC Asgard Lord',
    manaCost: ['2', 'R', 'R'],
    types: ['creature'],
    subtypes: ['God'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 4,
    toughness: 4,
    oracleText:
      'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { other: true, controller: 'you' },
          amount: 1,
        },
      },
    ],
  }),
  // "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is this creature's power."
  singleFace({
    name: 'SYNTHETIC Archer Marshal',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Human', 'Archer'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 4,
    oracleText:
      "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is this creature's power.",
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { controller: 'you' },
          amount: { kind: 'thisPower' },
          noncombatOnly: true,
        },
      },
    ],
  }),
  // "If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead." (`damageDouble` of the Wizards on the battlefield)
  singleFace({
    name: 'SYNTHETIC Star Mage',
    manaCost: ['2', 'B', 'R'],
    types: ['creature'],
    subtypes: ['Avatar', 'Wizard'],
    colors: ['B', 'R'],
    colorIdentity: ['B', 'R'],
    power: 4,
    toughness: 6,
    oracleText:
      'If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageDouble',
          sources: { subtypes: ['Wizard'], zone: 'battlefield', controller: 'you' },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Apprentice Wizard',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Human', 'Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Forge Banner',
    manaCost: ['1', 'R', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'If a red or artifact source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { anyOf: [{ colors: ['R'] }, { types: ['artifact'] }], controller: 'you' },
          amount: 1,
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Red Raider',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Goblin'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Bonus Artifact Golem',
    manaCost: ['3'],
    types: ['artifact', 'creature'],
    subtypes: ['Golem'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Green Zap',
    manaCost: ['G'],
    types: ['instant'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC Green Zap deals 2 damage to any target.',
    spell: {
      targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
      effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
    },
  }),
  // "If a source would deal damage to an opponent, it deals double that damage to that player instead." (`damageDouble` to the opponents, players only)
  singleFace({
    name: 'SYNTHETIC Twin Fiend',
    manaCost: ['4', 'R', 'R'],
    types: ['creature'],
    subtypes: ['Devil'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 5,
    toughness: 5,
    oracleText:
      'If a source would deal damage to an opponent, it deals double that damage to that player instead.',
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'damageDouble', sources: {}, recipients: 'opponentPlayers' },
      },
    ],
  }),
  // "If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead. If a source would
  // deal damage to you or a permanent you control, prevent half that damage, rounded up."
  singleFace({
    name: 'SYNTHETIC Blade Angel',
    manaCost: ['4', 'R', 'W', 'W'],
    types: ['creature'],
    subtypes: ['Angel'],
    colors: ['W', 'R'],
    colorIdentity: ['W', 'R'],
    power: 5,
    toughness: 5,
    oracleText:
      'If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead. If a source would deal damage to you or a permanent you control, prevent half that damage, rounded up.',
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'damageDouble', sources: {}, recipients: 'opponents' },
      },
      {
        kind: 'static',
        static: {
          kind: 'preventDamageAround',
          scope: 'all',
          events: 'dealtToYouAndYourPermanents',
          half: true,
        },
      },
    ],
  }),
  // CR 614.12a, 607.2d, 614.1a (Bitter Feud): two players chosen as it enters; damage a source of one of them deals to the other or their permanents is doubled.
  singleFace({
    name: 'SYNTHETIC Feud Sigil',
    manaCost: ['4', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'As this enchantment enters, choose two players.\nIf a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls, that source deals double that damage to that player or permanent instead.',
    abilities: [
      { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'twoPlayers' } },
      {
        kind: 'replacement',
        replacement: { kind: 'damageDouble', sources: {}, recipients: 'betweenChosenPlayers' },
      },
    ],
  }),
];
