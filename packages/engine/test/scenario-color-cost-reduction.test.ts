// A reduction of colored mana only (`colorCostReduction`, issue 115, Morophon, the Boundless): "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect
// reduces only the amount of colored mana you pay." Pins: CR 601.2f (the total cost, every reduction applied), CR 118.7e (a hybrid symbol: the half is chosen as the reduction
// applies), CR 118.7f (a Phyrexian symbol is reduced by one mana of its color), CR 604.2 (a static ability of a permanent), and the card's own sentence, which sets aside CR 118.7b
// and 118.7c (no generic mana is ever taken off). The cards here are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { ObjectFilter } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { reduceColored } from '../src/rules/color-reduction';
import { scenario } from '../src/testing/index';

const WUBRG = ['W', 'U', 'B', 'R', 'G'] as const;

const reducer = (
  name: string,
  spells: ObjectFilter,
  colors: readonly ('W' | 'U' | 'B' | 'R' | 'G')[],
) =>
  singleFace({
    name,
    manaCost: ['3'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC: spells cost colored mana less.',
    abilities: [{ kind: 'static', static: { kind: 'colorCostReduction', spells, colors } }],
  });

const CREATURES = reducer('SYNTHETIC Green Discount', { controller: 'you', types: ['creature'] }, [
  'G',
]);
const ALL = reducer('SYNTHETIC Prism Discount', { controller: 'you' }, WUBRG);
const WHITE = reducer('SYNTHETIC White Discount', { controller: 'you' }, ['W']);

describe('reduceColored (CR 118.7e, 118.7f)', () => {
  test('one mana of each color, the generic mana untouched', () => {
    expect(reduceColored(['4', 'R', 'W', 'W'], WUBRG)).toEqual(['4', 'W']);
  });

  test('the ruling: {2}{W/U}{W/U} may become {2}{W}{U} and then {2}', () => {
    expect(reduceColored(['2', 'W/U', 'W/U'], WUBRG)).toEqual(['2']);
  });

  test('the halves are chosen so that the most symbols go', () => {
    expect(reduceColored(['W/B', 'W/U'], ['W', 'U'])).toEqual([]);
    expect(reduceColored(['W/U', 'W/B'], ['W', 'U'])).toEqual([]);
  });

  test('a monocolored hybrid symbol and a Phyrexian symbol go for their color', () => {
    expect(reduceColored(['2/W', '1'], ['W'])).toEqual(['1']);
    expect(reduceColored(['G/P', '1'], ['G'])).toEqual(['1']);
  });

  test('a color the cost lacks takes nothing: no generic mana, no colorless mana, no X', () => {
    expect(reduceColored(['3', 'C', 'X'], WUBRG)).toEqual(['3', 'C', 'X']);
    expect(reduceColored(['R'], ['W'])).toEqual(['R']);
  });
});

describe('colorCostReduction in a game (CR 601.2f, 604.2)', () => {
  test('the definitions are valid', () => {
    for (const card of [CREATURES, ALL, WHITE]) expect(validateCard(card)).toEqual([]);
  });

  test('a creature spell of its controller costs {G} less: Grizzly Bears for one Mountain', () => {
    const g = scenario({ seats: 3 })
      .define(CREATURES)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield(CREATURES.name, 'Mountain')
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test("an opponent's spell is not reduced", () => {
    const g = scenario({ seats: 3 })
      .define(CREATURES)
      .seat(0)
      .battlefield(CREATURES.name)
      .seat(1)
      .hand('Grizzly Bears')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.expect.illegal(1, { cast: 'Grizzly Bears' });
  });

  test('a spell of the wrong kind is not reduced, and a color the cost lacks is not turned into generic mana (CR 118.7b set aside)', () => {
    const g = scenario({ seats: 3 })
      .define(CREATURES)
      .define(WHITE)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield(CREATURES.name, WHITE.name, 'Plains')
      .build();
    g.expect.illegal(0, { cast: 'Lightning Bolt' });
  });

  test('every instance applies: two reductions of {W}{U}{B}{R}{G} take a cost of {W}{W} to nothing', () => {
    const angel = 'Serra Angel'; // {3}{W}{W}
    const g = scenario({ seats: 4 })
      .define(ALL)
      .seat(0)
      .hand(angel)
      .battlefield(ALL.name, ALL.name, 'Mountain', 'Mountain', 'Mountain')
      .build();
    g.act(0).cast(angel, { pay: true });
    g.passAll();
    g.expect.zone(angel, 'battlefield', { seat: 0 });
  });

  test('one reduction of {W}{U}{B}{R}{G} leaves one {W} of {3}{W}{W}', () => {
    const angel = 'Serra Angel';
    const without = scenario({ seats: 4 })
      .define(ALL)
      .seat(0)
      .hand(angel)
      .battlefield(ALL.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .build();
    without.expect.illegal(0, { cast: angel });
    const g = scenario({ seats: 4 })
      .define(ALL)
      .seat(0)
      .hand(angel)
      .battlefield(ALL.name, 'Mountain', 'Mountain', 'Mountain', 'Plains')
      .build();
    g.act(0).cast(angel, { pay: true });
    g.passAll();
    g.expect.zone(angel, 'battlefield', { seat: 0 });
  });
});
