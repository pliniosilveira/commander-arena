/**
 * SYNTHETIC CARDS FOR COPYING AN ACTIVATED OR TRIGGERED ABILITY ON THE STACK (CR 707.10, 707.10c, 113.7a). NOT REAL MAGIC CARDS.
 *
 * Written out by hand for the engine tests (the cards package checks that the grammar lowers the real Oracle text of the cards these stand for to these same nodes). Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { Effect, ObjectFilter, TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const COPY_THAT: Effect = {
  kind: 'copySpell',
  spell: { kind: 'triggerSubject' },
  newTargets: 'may',
};

/** "target activated or triggered ability you control" / "target triggered ability you control" / "target permanent spell you control". */
const stackTarget = (filter: ObjectFilter): TargetSpec => ({
  id: 't1',
  what: { kind: 'object', filter: { zone: 'stack', controller: 'you', ...filter } },
});

const copyTarget = (newTargets: 'may' | 'no'): Effect => ({
  kind: 'copySpell',
  spell: { kind: 'target', id: 't1' },
  newTargets,
});

const PLAYER_TARGET: TargetSpec = { id: 't1', what: { kind: 'player', filter: 'any' } };

const ARTIFACT_OR_CREATURE: ObjectFilter = {
  anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
};

export const SYNTHETIC_COPY_ABILITY_LIST: readonly CardDefinition[] = [
  // "Whenever you activate an ability of an artifact or creature that isn't a mana ability, if one or more permanents were sacrificed to activate it, you may copy that ability.
  // You may choose new targets for the copy."
  singleFace({
    name: 'SYNTHETIC Sacrifice Echo',
    manaCost: ['1', 'B', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['B', 'R'],
    colorIdentity: ['B', 'R'],
    power: 2,
    toughness: 2,
    oracleText:
      "Whenever you activate an ability of an artifact or creature that isn't a mana ability, if one or more permanents were sacrificed to activate it, you may copy that ability. You may choose new targets for the copy.",
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'activatesAbility',
          who: 'you',
          ofSource: ARTIFACT_OR_CREATURE,
          sacrificedAsCost: true,
        },
        effect: COPY_THAT,
        optional: true,
      },
    ],
  }),
  // "{2}, {T}: Copy target activated or triggered ability you control. You may choose new targets for the copy."
  // "{4}, {T}: Copy target permanent spell you control."
  singleFace({
    name: 'SYNTHETIC Echo Engine',
    manaCost: ['4'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{2}, {T}: Copy target activated or triggered ability you control. You may choose new targets for the copy.\n{4}, {T}: Copy target permanent spell you control.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
        targets: [stackTarget({ stackKind: 'ability' })],
        effect: copyTarget('may'),
      },
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['4'] }, { kind: 'tap' }],
        targets: [stackTarget({ stackKind: 'spell', notTypes: ['instant', 'sorcery'] })],
        effect: copyTarget('no'),
      },
    ],
  }),
  // "{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy."
  singleFace({
    name: 'SYNTHETIC Echo Rod',
    manaCost: ['4'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
        targets: [stackTarget({ stackKind: 'triggeredAbility' })],
        effect: copyTarget('may'),
      },
    ],
  }),
  // "{1}, Sacrifice a creature: ~ deals 2 damage to target player." (a sacrifice in the cost of an ability that targets)
  singleFace({
    name: 'SYNTHETIC Copy-Ability Altar',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{1}, Sacrifice a creature: ~ deals 2 damage to target player.',
    abilities: [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'sacrifice', what: { types: ['creature'] } },
        ],
        targets: [PLAYER_TARGET],
        effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "{1}, {T}: ~ deals 1 damage to target player." (nothing is sacrificed to activate it)
  singleFace({
    name: 'SYNTHETIC Prick Rod',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{1}, {T}: ~ deals 1 damage to target player.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
        targets: [PLAYER_TARGET],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "{T}, Sacrifice ~: Add {C}{C}." (a mana ability whose cost sacrifices a permanent, like a Treasure: it is no cost of the ability the mana pays for, CR 605.3a)
  singleFace({
    name: 'SYNTHETIC Spent Idol',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{T}, Sacrifice ~: Add {C}{C}.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
        production: { kind: 'fixed', mana: ['C', 'C'] },
      },
    ],
  }),
  // "When ~ enters, ~ deals 1 damage to target player." (a triggered ability that targets, for the copy of a triggered ability)
  singleFace({
    name: 'SYNTHETIC Needling Scout',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Human', 'Scout'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: 'When ~ enters, ~ deals 1 damage to target player.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        targets: [PLAYER_TARGET],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
];
