// Evasive Maneuvers deck (issue 218), group C: the checks of the two new shapes, "at least N more lands than you" (CR 102.1) and a prevention of damage that holds only while its permanent is
// in a state (CR 611.3a, 615.1). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, Condition, PlayerSelector } from '../src/index';
import { validateCard } from '../src/index';

const card = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Evasive C',
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: [],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC',
    abilities: [...abilities],
  });

const counting = (of: PlayerSelector): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'endStep', whose: 'you' },
  effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'playerCount', of } },
});

const preventing = (condition: Condition): Ability => ({
  kind: 'static',
  static: {
    kind: 'preventDamageAround',
    scope: 'combat',
    events: 'dealtToYouOnly',
    prevent: 1,
    sources: { types: ['creature'] },
  },
  condition,
});

describe('players with at least N more lands', () => {
  const issues = (atLeast: number) =>
    validateCard(
      card([counting({ kind: 'eachPlayerControllingMore', filter: { types: ['land'] }, atLeast })]),
    );

  test('two is valid; one, zero and a fraction are refused', () => {
    expect(issues(2)).toEqual([]);
    for (const bad of [1, 0, 2.5]) expect(issues(bad)).not.toEqual([]);
  });
});

describe('a prevention of damage with a condition', () => {
  test('a condition on its own permanent is valid', () => {
    const untapped: Condition = { kind: 'thisMatches', filter: { tapped: false } };
    expect(validateCard(card([preventing(untapped)]))).toEqual([]);
  });

  test('a condition about anything else is refused', () => {
    expect(validateCard(card([preventing({ kind: 'yourTurn' })]))).not.toEqual([]);
  });
});
