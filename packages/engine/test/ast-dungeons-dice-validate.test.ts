// Validation of the die rolled as a cost of an activated ability (CR 602.2b, 706.1, 706.2) and of a
// card put onto the battlefield with a number of counters given by an amount (CR 122.6). SYNTHETIC
// shapes only: the real cards that use them are tested in packages/cards.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const card = (abilities: Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Dice Subject',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
  });
const gainResult: Effect = {
  kind: 'gainLife',
  player: { kind: 'you' },
  amount: { kind: 'dieResult' },
};
const activated = (
  cost: Extract<Ability, { kind: 'activated' }>['cost'],
  effect: Effect = gainResult,
): Ability => ({ kind: 'activated', cost, effect });
const gate = (a: Ability) => validateCard(card([a])).map((i) => i.message);

describe('a die rolled as a cost', () => {
  test('the effect reads the result of the die rolled as a cost', () => {
    expect(
      gate(
        activated([
          { kind: 'mana', symbols: ['1'] },
          { kind: 'rollDie', sides: 8 },
        ]),
      ),
    ).toEqual([]);
  });

  test('without the roll the result has nothing to read', () => {
    expect(gate(activated([{ kind: 'mana', symbols: ['1'] }])).join('\n')).toMatch(/dieResult/u);
  });

  test('a die has at least two sides and a whole number of them', () => {
    expect(gate(activated([{ kind: 'rollDie', sides: 1 }])).length).toBeGreaterThan(0);
    expect(gate(activated([{ kind: 'rollDie', sides: 2.5 }])).length).toBeGreaterThan(0);
  });
});

describe('onto the battlefield with a number of counters', () => {
  const move = (to: 'battlefield' | 'hand'): Effect => ({
    kind: 'moveToZone',
    objects: { kind: 'this' },
    to,
    withCountersAmount: { counter: '+1/+1', amount: 2 },
  });

  test('to the battlefield it is accepted', () => {
    expect(gate(activated([{ kind: 'tap' }], move('battlefield')))).toEqual([]);
  });

  test('to another zone it is refused', () => {
    expect(gate(activated([{ kind: 'tap' }], move('hand'))).join('\n')).toMatch(
      /withCountersAmount/u,
    );
  });
});
