// "Exile target creature an opponent controls until target enchantment you control leaves the battlefield" (Calix, Destiny's Hand's second ability).
// Pins: CR 610.3 (the exile lasts until a permanent that is another target leaves), CR 610.3a and 610.3b (when that permanent has left already,
// nothing is exiled), CR 608.2b (an illegal target is not acted on), CR 610.3c (the card returns under its owner's control).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-until-leaves.ts). The opponent text is "an opponent controls": it goes through the same
// filter for any number of seats, and this test would hold with more.
import { describe, expect, test } from 'vitest';
import { type Effect, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BOUND = 'SYNTHETIC Bound by Law';
const GRASP = 'SYNTHETIC Grasp of Law';
const DISPEL = 'SYNTHETIC Dispel Enchantment';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(BOUND))).toEqual([]);
});

const game = () =>
  scenario()
    .seat(0)
    .library(...LIBRARY)
    .hand(BOUND, DISPEL)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', GRASP)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .build();

describe('"until target enchantment you control leaves the battlefield"', () => {
  test('the creature is exiled, and returns when the other target leaves, not the spell', () => {
    const g = game();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(GRASP, 'battlefield', { seat: 0 });
    g.act(0).cast(DISPEL, { targets: [GRASP], pay: true });
    g.passAll();
    g.expect.zone(GRASP, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('the creature stays exiled while the enchantment stays', () => {
    const g = game();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(BOUND, 'graveyard', { seat: 0 });
  });

  test('if the enchantment leaves in response, nothing is exiled (CR 610.3b, 608.2b)', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(BOUND, DISPEL)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', GRASP)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.act(0).cast(DISPEL, { targets: [GRASP], pay: true });
    g.passAll();
    g.expect.zone(GRASP, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });
});

describe('validateCard on "until" targetLeaves', () => {
  const T1 = { kind: 'target', id: 't1' } as const;
  const withEffect = (effect: Effect) =>
    singleFaceCard({
      name: 'SYNTHETIC Bound Check',
      manaCost: ['1', 'W'],
      types: ['sorcery'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'SYNTHETIC',
      spell: {
        targets: [
          { id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } },
          { id: 't2', what: { kind: 'object', filter: { types: ['enchantment'] } } },
        ],
        effect,
      },
    });
  const exile = {
    kind: 'exile',
    objects: T1,
    until: 'targetLeaves',
    untilTarget: { kind: 'target', id: 't2' },
  } as const;

  test('a target of the spell is the permanent it waits for', () => {
    expect(validateCard(withEffect(exile))).toEqual([]);
  });

  test('it needs one, and it must be a target the spell has', () => {
    const { untilTarget: _gone, ...without } = exile;
    expect(validateCard(withEffect(without)).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect({ ...exile, untilTarget: { kind: 'target', id: 't9' } })).length,
    ).toBeGreaterThan(0);
  });

  test('untilTarget belongs only to targetLeaves', () => {
    expect(validateCard(withEffect({ ...exile, until: 'sourceLeaves' })).length).toBeGreaterThan(0);
  });
});
