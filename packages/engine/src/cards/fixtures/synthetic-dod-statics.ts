/**
 * SYNTHETIC CARDS FOR THE STATICS AND EQUIPMENT GROUP OF THE DUNGEONS OF DEATH DECK (issue 184). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what the real cards of the group need from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to
 * these same nodes): a creature that makes each player keep one nonland permanent of four types, a creature that returns from its owner's graveyard only during their upkeep, an
 * Aura that makes a permanent a Treasure artifact with a mana ability and nothing else, an artifact whose ability holds a permanent for as long as it stays tapped, and a creature
 * whose creatures can be blocked only by legendary creatures. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "{3}{W}{W}: Return this card from your graveyard to your hand. Activate only during your upkeep." */
const UPKEEP_RETURN: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['3', 'W', 'W'] }],
  effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
  functionsIn: 'graveyard',
  activateOnlyIf: { kind: 'yourUpkeep' },
};

/** "{3}{W}, {T}: For as long as this artifact remains tapped, another target permanent loses all abilities and can't attack or block." */
const HOLD_WHILE_TAPPED: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['3', 'W'] }, { kind: 'tap' }],
  targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', other: true } } }],
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'loseAllAbilities',
        objects: { kind: 'target', id: 't1' },
        duration: 'forAsLongAsThisRemainsTapped',
      },
      {
        kind: 'restrict',
        objects: { kind: 'target', id: 't1' },
        restriction: 'cantAttack',
        duration: 'forAsLongAsThisRemainsTapped',
      },
      {
        kind: 'restrict',
        objects: { kind: 'target', id: 't1' },
        restriction: 'cantBlock',
        duration: 'forAsLongAsThisRemainsTapped',
      },
    ],
  },
};

export const SYNTHETIC_DOD_STATICS_LIST: readonly CardDefinition[] = [
  // "When this creature enters, each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest."
  singleFace({
    name: 'SYNTHETIC Culling Hulk',
    manaCost: ['3', 'W', 'W'],
    types: ['artifact', 'creature'],
    subtypes: ['Construct'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 4,
    toughness: 5,
    oracleText:
      'When this creature enters, each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sparePermanents',
          types: ['artifact', 'creature', 'enchantment', 'planeswalker'],
          own: { players: { kind: 'eachPlayer' }, nonland: true },
        },
      },
    ],
  }),
  // A land that is also an artifact: never chosen as the artifact, never sacrificed.
  singleFace({
    name: 'SYNTHETIC Relic Land',
    manaCost: null,
    types: ['artifact', 'land'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Upkeep Dragon',
    manaCost: ['5', 'W', 'W'],
    types: ['creature'],
    subtypes: ['Dragon'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 5,
    toughness: 5,
    oracleText:
      '{3}{W}{W}: Return this card from your graveyard to your hand. Activate only during your upkeep.',
    abilities: [UPKEEP_RETURN],
  }),
  // "Enchant nonland permanent. Enchanted permanent is a Treasure artifact with "{T}, Sacrifice this artifact: Add one mana of any color," and it loses all other abilities."
  singleFace({
    name: 'SYNTHETIC Treasure Prison',
    manaCost: ['2', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'Enchant nonland permanent. Enchanted permanent is a Treasure artifact with "{T}, Sacrifice this artifact: Add one mana of any color," and it loses all other abilities.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { notTypes: ['land'] } } },
      {
        kind: 'static',
        static: {
          kind: 'setTypes',
          subject: { kind: 'attached' },
          types: ['artifact'],
          subtypes: ['Treasure'],
        },
      },
      { kind: 'static', static: { kind: 'loseAllAbilities', subject: { kind: 'attached' } } },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: 'attached' },
          ability: {
            kind: 'mana',
            cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
            production: { kind: 'anyColor' },
          },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Holding Rod',
    manaCost: ['3', 'W'],
    types: ['artifact'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      "You may choose not to untap this artifact during your untap step. {3}{W}, {T}: For as long as this artifact remains tapped, another target permanent loses all abilities and can't attack or block.",
    abilities: [{ kind: 'static', static: { kind: 'optionalUntap' } }, HOLD_WHILE_TAPPED],
  }),
  // "Creatures you control can't be blocked except by legendary creatures."
  singleFace({
    name: 'SYNTHETIC Pathlighter',
    manaCost: ['2', 'W', 'U'],
    types: ['creature'],
    subtypes: ['Human', 'Wizard'],
    colors: ['W', 'U'],
    colorIdentity: ['W', 'U'],
    power: 2,
    toughness: 2,
    oracleText: "Creatures you control can't be blocked except by legendary creatures.",
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'cantBeBlockedBy',
          subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
          blockers: { types: ['creature'], notSupertypes: ['legendary'] },
        },
      },
    ],
  }),
];
