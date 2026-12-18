// "Activate only if an opponent controls at least two more lands than you." (Isolated Watchtower): the restriction of an activated ability (CR 602.5b) on the amount
// `opponentsWithMore` with `by`: the opponents whose lands exceed the controller's by at least that much (CR 102.2: an opponent is any other player still in the game). Ruling of the
// card: it may be activated while the controller has more lands than one opponent, as long as another opponent has two or more lands more. The land is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TOWER = 'SYNTHETIC Watchtower';

const tower = singleFaceCard({
  name: TOWER,
  manaCost: null,
  types: ['land'],
  colors: [],
  colorIdentity: [],
  oracleText:
    '{T}: Draw a card. Activate only if an opponent controls at least two more lands than you.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      activateOnlyIf: {
        kind: 'amountIs',
        amount: { kind: 'opponentsWithMore', stat: 'lands', by: 2 },
        compare: { cmp: 'atLeast', value: 1 },
      },
    },
  ],
});

/** Seat 0 controls the land and `mine` more; seats 1 and 2 control `first` and `second` Islands. */
const game = (mine: number, first: number, second: number): ScenarioGame => {
  let b = scenario({ seats: 3 }).define(tower).seat(0).library('Plains', 'Plains');
  b = b.battlefield(TOWER);
  if (mine > 0) b = b.battlefield('Forest', { count: mine });
  b = b.seat(1);
  if (first > 0) b = b.battlefield('Island', { count: first });
  b = b.seat(2);
  if (second > 0) b = b.battlefield('Island', { count: second });
  return b.at('precombatMain', { active: 0 }).build();
};

const offered = (g: ScenarioGame): boolean => {
  const id = g.id(TOWER);
  return g.legalActions(0).some((a) => a.kind === 'activate' && a.object === id);
};

describe('"an opponent controls at least two more lands than you" (CR 602.5b, 102.2)', () => {
  test('the card is valid, and "by" is a whole number from 2', () => {
    expect(validateCard(tower)).toEqual([]);
    const face = tower.faces[0];
    const ability = face?.abilities[0];
    if (face === undefined || ability?.kind !== 'activated') throw new Error('unexpected card');
    const withBy = (by: number) =>
      ({
        ...tower,
        faces: [
          {
            ...face,
            abilities: [
              {
                ...ability,
                activateOnlyIf: {
                  kind: 'amountIs',
                  amount: { kind: 'opponentsWithMore', stat: 'lands', by },
                  compare: { cmp: 'atLeast', value: 1 },
                },
              },
            ],
          },
        ],
      }) as typeof tower;
    expect(validateCard(withBy(1)).length).toBeGreaterThan(0);
    expect(validateCard(withBy(2.5)).length).toBeGreaterThan(0);
  });

  test('one land more is not enough', () => {
    const g = game(1, 3, 0);
    expect(offered(g)).toBe(false);
  });

  test('exactly two lands more is enough, and the ability resolves', () => {
    const g = game(1, 4, 0);
    expect(offered(g)).toBe(true);
    g.act(0).activate(TOWER);
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });

  test('any one opponent with two more lands is enough, even when another has fewer than you (ruling)', () => {
    const g = game(2, 0, 5);
    expect(offered(g)).toBe(true);
  });

  test('two opponents with one land more each do not add up', () => {
    const g = game(1, 3, 3);
    expect(offered(g)).toBe(false);
  });
});
