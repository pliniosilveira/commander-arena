/**
 * SYNTHETIC CARDS FOR THE SORCERIES OF THE UPGRADES UNLEASHED NEON DYNASTY COMMANDER DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "each player shuffles all creatures they own into their library, each player who shuffled a nontoken creature reveals until a creature card and puts it onto
 * the battlefield" (`shuffleOwnedRevealUntil`) and "for each of up to X target creatures, create an Aura token attached to that creature" (`createToken.attachToEach`). Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Effect, TokenSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const COLLISION: Effect = {
  kind: 'shuffleOwnedRevealUntil',
  players: { kind: 'eachPlayer' },
  what: { types: ['creature'] },
  ifShuffled: { types: ['creature'], token: false },
  reveal: { types: ['creature'] },
};

// "Those tokens have enchant creature and "When enchanted creature dies, it deals 1 damage to its controller and you create a Treasure token.""
const BLESSING_ABILITIES: readonly Ability[] = [
  { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
  {
    kind: 'triggered',
    trigger: { kind: 'dies', what: { kind: 'attached' } },
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'dealDamage',
          amount: 1,
          to: { kind: 'controllerOf', of: { kind: 'attached' } },
          from: { kind: 'triggerSubject' },
        },
        { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
      ],
    },
  },
];

const SMOKE_BLESSING: TokenSpec = {
  kind: 'custom',
  definition: {
    name: 'Smoke Blessing',
    manaCost: null,
    supertypes: [],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['R'],
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    oracleText:
      'Enchant creature\nWhen enchanted creature dies, it deals 1 damage to its controller and you create a Treasure token.',
    abilities: BLESSING_ABILITIES,
  },
};

export const SYNTHETIC_UPGRADES_SORCERIES_LIST: readonly CardDefinition[] = [
  // A sorcery that makes a creature token, for the tokens a shuffle of creatures meets.
  singleFace({
    name: 'SYNTHETIC Token Sorcery',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Create a 1/1 colorless Citizen creature token.',
    spell: {
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Citizen',
            manaCost: null,
            supertypes: [],
            types: ['creature'],
            subtypes: ['Citizen'],
            colors: [],
            power: 1,
            toughness: 1,
            loyalty: null,
            defense: null,
            oracleText: '',
            abilities: [],
          },
        },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Collision Round',
    manaCost: ['3', 'R', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order.',
    spell: { effect: COLLISION },
  }),
  // "For each of up to X target creatures, create a red Aura enchantment token attached to that creature."
  singleFace({
    name: 'SYNTHETIC Blessing Round',
    manaCost: ['X', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'For each of up to X target creatures, create a red Aura enchantment token named Smoke Blessing attached to that creature. Those tokens have enchant creature and "When enchanted creature dies, it deals 1 damage to its controller and you create a Treasure token."',
    spell: {
      x: true,
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          countX: true,
          min: 0,
        },
      ],
      effect: {
        kind: 'createToken',
        token: SMOKE_BLESSING,
        count: 1,
        attachTo: { kind: 'target', id: 't1' },
        attachToEachTarget: true,
      },
    },
  }),
];
