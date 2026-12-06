// Validation of the dice nodes of the Draconic Rage deck, group 2: the condition `dieResultAbove` (Sword of Hours), the filter limit `dieResult` of `revealUntil` (Bag of Tricks) and the
// replacements `asEntersRollDice` and `entersWithCounters` of `diceTotalAsEntered` (Neverwinter Hydra). CR 706.2 (the result), CR 706.3b (the roll and what reads it are one ability),
// CR 107.3m (X as the permanent enters), CR 202.3 (mana value).
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  type Effect,
  SUPPORTED_FEATURES,
  validateCard,
} from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const roll: Effect = { kind: 'rollDie', sides: 12 };
const draw: Effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };
const seq = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });
const above: Effect = {
  kind: 'conditional',
  condition: { kind: 'dieResultAbove', than: { kind: 'triggerDamage' } },
  effect: draw,
};

function creature(manaCost: string[], abilities: Ability[]): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Dice Probe',
    manaCost,
    types: ['creature'],
    subtypes: ['Hydra'],
    colors: [],
    colorIdentity: [],
    power: 0,
    toughness: 0,
    oracleText: '',
    abilities,
  });
}

const trigger = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'any' },
  effect,
});

const messages = (c: CardDefinition) => validateCard(c).map((i) => `${i.path}: ${i.message}`);

describe('the nodes are supported', () => {
  test('they are in SUPPORTED_FEATURES', () => {
    expect(SUPPORTED_FEATURES.conditionKinds).toContain('dieResultAbove');
    expect(SUPPORTED_FEATURES.replacementKinds).toContain('asEntersRollDice');
  });
});

describe('dieResultAbove', () => {
  test('after a roll, in a trigger about damage, it is valid', () => {
    expect(messages(creature(['1'], [trigger(seq(roll, above))]))).toEqual([]);
  });

  test('without a roll before it it is refused', () => {
    expect(messages(creature(['1'], [trigger(seq(above))])).join('\n')).toMatch(
      /dieResultAbove needs a rollDie before it/,
    );
  });

  test('"the damage dealt" needs a trigger about damage', () => {
    const ability: Ability = {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: seq(roll, above),
    };
    expect(messages(creature(['1'], [ability])).join('\n')).toMatch(/triggerDamage/);
  });
});

describe('revealUntil with a mana value equal to the result', () => {
  const reveal = (limit: Effect = roll): Effect =>
    seq(limit, {
      kind: 'revealUntil',
      filter: {
        types: ['creature'],
        manaValueAtMost: { kind: 'dieResult' },
        manaValueExact: true,
      },
      put: 'battlefield',
    });

  test('after a roll it is valid', () => {
    expect(messages(creature(['1'], [trigger(reveal())]))).toEqual([]);
  });

  test('without a roll before it the result is refused', () => {
    const effect: Effect = {
      kind: 'revealUntil',
      filter: {
        types: ['creature'],
        manaValueAtMost: { kind: 'dieResult' },
        manaValueExact: true,
      },
      put: 'battlefield',
    };
    expect(messages(creature(['1'], [trigger(effect)])).join('\n')).toMatch(
      /dieResult needs a rollDie before it/,
    );
  });
});

describe('As this enters, roll X dice', () => {
  const rolls: Ability = {
    kind: 'replacement',
    replacement: { kind: 'asEntersRollDice', sides: 6 },
  };
  const counters: Ability = {
    kind: 'replacement',
    replacement: {
      kind: 'entersWithCounters',
      counter: '+1/+1',
      count: { kind: 'diceTotalAsEntered' },
    },
  };

  test('a face with an {X} that rolls the dice and counts them is valid', () => {
    expect(messages(creature(['X', 'X', 'G', 'G'], [rolls, counters]))).toEqual([]);
  });

  test('a face with no {X} is refused', () => {
    expect(messages(creature(['G', 'G'], [rolls, counters])).join('\n')).toMatch(
      /rolls X dice as it enters, but the mana cost has no \{X\}/,
    );
  });

  test('counting the dice without rolling any is refused', () => {
    expect(messages(creature(['X', 'G'], [counters])).join('\n')).toMatch(
      /counts the dice rolled as it enters, but the face rolls none/,
    );
  });

  test('a die has two sides or more', () => {
    const bad: Ability = {
      kind: 'replacement',
      replacement: { kind: 'asEntersRollDice', sides: 1 },
    };
    expect(messages(creature(['X', 'G'], [bad, counters])).join('\n')).toMatch(/two or more/);
  });
});
